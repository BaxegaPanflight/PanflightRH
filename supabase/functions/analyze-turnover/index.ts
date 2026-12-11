// analyze-turnover (RS-32)
// Chamada pelo pg_cron mensal (header x-cron-secret) ou manualmente por TI, Diretoria ou RH (JWT).
// Envia à IA só dados pseudonimizados (turnover_features: sem nome, CPF, e-mail ou salário nominal;
// ids trocados por códigos C1, E1…), grava turnover_risk_scores, o resumo em turnover_analysis_runs
// e atualiza team_turnover_snapshots. Roda em segundo plano; a tela acompanha pelo status da execução.
// A IA só recomenda ações preventivas: nenhuma decisão sobre pessoas é tomada automaticamente.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk'
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk/helpers/zod'
import { z } from 'npm:zod@3'

const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-4-6'
const BATCH = 40
const CONCURRENCY = 3

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const Scores = z.object({
  results: z.array(z.object({
    ref: z.string().describe('Código do colaborador, ex.: C12'),
    risk_score: z.number().describe('Risco de saída nos próximos 6 meses, 0 a 100'),
    risk_level: z.enum(['low', 'medium', 'high']).describe('low < 40, medium 40-69, high >= 70'),
    factors: z.array(z.object({
      factor: z.string().describe('Fator em português, curto'),
      direction: z.enum(['aumenta', 'reduz']),
      weight: z.enum(['alto', 'médio', 'baixo']),
      detail: z.string().describe('Evidência nos dados, 1 frase'),
    })).describe('2 a 5 fatores que mais pesaram'),
    recommendation: z.string().describe('Ação preventiva sugerida ao gestor/RH, 1 a 2 frases'),
  })),
})
const Summary = z.object({ summary: z.string().describe('Resumo executivo em português, 4 a 8 frases') })

const SYSTEM = `Você apoia o RH de uma empresa brasileira na prevenção de turnover.
Recebe dados pseudonimizados de colaboradores ativos (códigos no lugar de nomes) e o histórico agregado de saídas da empresa.
Para cada colaborador, estime o risco de pedido de demissão nos próximos 6 meses (0 a 100) e explique os fatores com base apenas nos dados.
Sinais típicos: pouco tempo de casa (faixas com mais saídas na empresa), muito tempo sem promoção ou reajuste, salário no quartil inferior do cargo,
equipe com muitas saídas recentes, transferências frequentes, afastamentos, treinamentos atrasados (pode indicar desengajamento).
Não use faixa etária como fator de risco por si só nem sugira ação que discrimine por idade, gênero, saúde ou afastamento legal;
afastamento é contexto, nunca motivo para ação contra a pessoa. Dados ausentes são "não informados", não sinal de risco.
Seja calibrado: a maioria das pessoas deve ficar em risco baixo; use "high" só com vários sinais convergentes.
As recomendações são preventivas e voltadas a reter (conversa de carreira, revisão salarial, plano de desenvolvimento), nunca punitivas.
O resultado é uma recomendação para revisão humana. Escreva em português.`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  let triggeredBy: string | null = null
  const cronSecret = req.headers.get('x-cron-secret')
  if (cronSecret) {
    const { data: ok } = await db.rpc('verify_cron_secret', { _secret: cronSecret })
    if (!ok) return json({ error: 'Não autorizado' }, 401)
  } else {
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: caller } = await db.auth.getUser(token)
    if (!caller?.user) return json({ error: 'Não autenticado' }, 401)
    const roles = await Promise.all(['ti', 'diretoria', 'rh'].map((r) => db.rpc('has_role', { _user: caller.user!.id, _role: r })))
    if (!roles.some((r) => r.data)) return json({ error: 'Apenas TI, Diretoria ou RH' }, 403)
    triggeredBy = caller.user.id
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json({ error: 'ANTHROPIC_API_KEY não configurada nos Secrets do Supabase' }, 500)

  const { data: running } = await db.from('turnover_analysis_runs').select('id').eq('status', 'running').gte('run_at', new Date(Date.now() - 30 * 60000).toISOString()).limit(1)
  if (running?.length) return json({ error: 'Já existe uma análise em andamento', run_id: running[0].id }, 409)

  const { data: run, error: runErr } = await db.from('turnover_analysis_runs')
    .insert({ ai_model: MODEL, scope: 'company', status: 'running', triggered_by: triggeredBy }).select('id').single()
  if (runErr) return json({ error: runErr.message }, 500)

  // @ts-ignore EdgeRuntime existe no runtime do Supabase
  EdgeRuntime.waitUntil(analyze(db, new Anthropic({ apiKey }), run.id).catch(async (e) => {
    await db.from('turnover_analysis_runs').update({ status: 'error', summary: `Erro: ${e?.message ?? e}` }).eq('id', run.id)
  }))
  return json({ run_id: run.id, status: 'running' }, 202)
})

// deno-lint-ignore no-explicit-any
async function analyze(db: any, client: Anthropic, runId: string) {
  const { data: feats, error } = await db.rpc('turnover_features')
  if (error) throw new Error(error.message)
  // deno-lint-ignore no-explicit-any
  const emps: any[] = feats.employees ?? []
  if (emps.length === 0) {
    await db.from('turnover_analysis_runs').update({ status: 'done', summary: 'Nenhum colaborador ativo para analisar.' }).eq('id', runId)
    return
  }

  // Pseudonimização: ids reais nunca saem do servidor
  const teamCode = new Map<string, string>()
  const byRef = new Map<string, { employee_id: string; team_id: string | null }>()
  const rows = emps.map((e, i) => {
    const ref = `C${i + 1}`
    byRef.set(ref, { employee_id: e.employee_id, team_id: e.team_id })
    if (e.team_id && !teamCode.has(e.team_id)) teamCode.set(e.team_id, `E${teamCode.size + 1}`)
    const { employee_id: _a, team_id, ...rest } = e
    return { ref, team: team_id ? teamCode.get(team_id) : null, ...rest }
  })
  const context = `<historico_empresa>\nMotivos de saída (24 meses): ${JSON.stringify(feats.company_exit_reasons_24m)}\nSaídas por tempo de casa (24 meses): ${JSON.stringify(feats.company_exits_by_tenure_24m)}\n</historico_empresa>`

  const batches: typeof rows[] = []
  for (let i = 0; i < rows.length; i += BATCH) batches.push(rows.slice(i, i + BATCH))
  const results: z.infer<typeof Scores>['results'] = []
  let failedBatches = 0
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    await Promise.all(batches.slice(i, i + CONCURRENCY).map(async (b) => {
      try {
        const res = await client.messages.parse({
          model: MODEL, max_tokens: 16000, system: SYSTEM,
          messages: [{ role: 'user', content: `${context}\n\n<colaboradores>\n${b.map((r) => JSON.stringify(r)).join('\n')}\n</colaboradores>\n\nAvalie todos os ${b.length} colaboradores.` }],
          output_config: { format: zodOutputFormat(Scores) },
        })
        if (res.stop_reason === 'refusal' || !res.parsed_output) throw new Error('resposta inválida')
        results.push(...res.parsed_output.results)
      } catch (_e) { failedBatches++ }
    }))
  }

  const inserts = results.filter((r) => byRef.has(r.ref)).map((r) => ({
    run_id: runId, employee_id: byRef.get(r.ref)!.employee_id, team_id: byRef.get(r.ref)!.team_id,
    risk_score: Math.max(0, Math.min(100, Math.round(r.risk_score))),
    risk_level: r.risk_level, factors: r.factors, recommendation: r.recommendation,
  }))
  const seen = new Set<string>()
  const unique = inserts.filter((r) => !seen.has(r.employee_id) && seen.add(r.employee_id))
  for (let i = 0; i < unique.length; i += 500) {
    const { error: e } = await db.from('turnover_risk_scores').insert(unique.slice(i, i + 500))
    if (e) throw new Error(e.message)
  }

  // Resumo executivo a partir dos agregados (sem dados individuais)
  const lvl = (l: string) => unique.filter((u) => u.risk_level === l).length
  const teamAgg = [...teamCode].map(([tid, code]) => {
    const s = unique.filter((u) => u.team_id === tid)
    return { team: code, n: s.length, avg: s.length ? Math.round(s.reduce((a, b) => a + b.risk_score, 0) / s.length) : null, high: s.filter((x) => x.risk_level === 'high').length }
  })
  const topFactors: Record<string, number> = {}
  results.forEach((r) => r.factors.filter((f) => f.direction === 'aumenta').forEach((f) => { topFactors[f.factor] = (topFactors[f.factor] ?? 0) + 1 }))
  let summary = `${unique.length} de ${emps.length} colaboradores analisados: ${lvl('high')} risco alto, ${lvl('medium')} médio, ${lvl('low')} baixo.`
  try {
    const res = await client.messages.parse({
      model: MODEL, max_tokens: 2000,
      system: 'Você escreve resumos executivos de risco de turnover para a diretoria de uma empresa brasileira. Seja objetivo, preventivo e não cite indivíduos.',
      messages: [{ role: 'user', content: `${context}\n\nTotais: ${summary}\nPor equipe (código, pessoas, risco médio, altos): ${JSON.stringify(teamAgg)}\nFatores de risco mais citados: ${JSON.stringify(Object.entries(topFactors).sort((a, b) => b[1] - a[1]).slice(0, 10))}\n\nEscreva o resumo e 2 a 3 ações prioritárias.` }],
      output_config: { format: zodOutputFormat(Summary) },
    })
    if (res.parsed_output) summary += '\n\n' + res.parsed_output.summary
  } catch (_e) { /* fica o resumo numérico */ }
  // Códigos de equipe voltam a nomes só depois da resposta da IA
  const { data: teams } = await db.from('teams').select('id, name').in('id', [...teamCode.keys()])
  const codeName = new Map([...teamCode].map(([tid, code]) => [code, teams?.find((t: { id: string }) => t.id === tid)?.name ?? code]))
  summary = summary.replace(/\bE(\d+)\b/g, (m) => codeName.get(m) ?? m)
  if (failedBatches) summary += `\n\nAtenção: ${failedBatches} lote(s) falharam na IA; rode a análise de novo para completar.`

  await db.rpc('refresh_turnover_snapshots', { _period_month: new Date().toISOString().slice(0, 10), _run_id: runId })
  await db.from('turnover_analysis_runs').update({ status: unique.length ? 'done' : 'error', summary }).eq('id', runId)
}
