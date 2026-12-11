// screen-resumes (RS-13, RS-15)
// Body: { application_ids: string[] } (até 5 por chamada). Envia requisitos da vaga + resume_text ao Claude,
// valida a saída JSON e grava ai_* e stage = 'screened'. Resposta inválida mantém stage = 'received' e registra o erro.
// A IA só recomenda: nunca aprova, reprova ou contrata. Só RH e TI podem chamar.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk'
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk/helpers/zod'
import { z } from 'npm:zod@3'

const MAX_PER_CALL = 5
const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-4-6'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const Screening = z.object({
  score: z.number().describe('Aderência do currículo à vaga, de 0 a 100'),
  summary: z.string().describe('Resumo em português, 2 a 4 frases, justificando a nota'),
  strengths: z.array(z.string()).describe('Pontos fortes frente aos requisitos'),
  gaps: z.array(z.string()).describe('Requisitos não atendidos ou não evidenciados no currículo'),
  candidate_name: z.string().describe('Nome completo do candidato como aparece no currículo, ou vazio'),
  candidate_email: z.string().describe('E-mail do candidato, ou vazio'),
  candidate_phone: z.string().describe('Telefone do candidato, ou vazio'),
})

const SYSTEM = `Você faz a triagem inicial de currículos para o RH de uma empresa brasileira.
Compare o currículo com os requisitos e o perfil desejado da vaga e dê uma nota de 0 a 100 de aderência.
Critérios: 90-100 atende tudo e mais; 70-89 atende os requisitos principais; 50-69 atende parte; abaixo de 50 pouca aderência.
Avalie apenas experiência, formação, competências e requisitos da vaga. Não considere idade, gênero, estado civil, etnia,
religião, foto, deficiência ou endereço, e não penalize lacunas de carreira sem relação com os requisitos.
Se algo não aparece no currículo, trate como "não evidenciado", não como ausente.
Sua avaliação é uma recomendação: a decisão é sempre do RH. Escreva tudo em português.`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data: caller } = await db.auth.getUser(token)
  if (!caller?.user) return json({ error: 'Não autenticado' }, 401)
  const uid = caller.user.id
  const [{ data: ti }, { data: rh }] = await Promise.all([
    db.rpc('has_role', { _user: uid, _role: 'ti' }), db.rpc('has_role', { _user: uid, _role: 'rh' }),
  ])
  if (!ti && !rh) return json({ error: 'Apenas RH ou TI' }, 403)

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json({ error: 'ANTHROPIC_API_KEY não configurada nos Secrets do Supabase' }, 500)

  let ids: string[] = []
  try { ids = ((await req.json()).application_ids ?? []).map(String) } catch { /* corpo inválido */ }
  if (ids.length === 0) return json({ error: 'application_ids obrigatório' }, 400)
  if (ids.length > MAX_PER_CALL) return json({ error: `Máximo de ${MAX_PER_CALL} currículos por chamada` }, 400)

  const { data: apps, error } = await db.from('candidate_applications')
    .select('id, stage, resume_text, resume_path, candidate_id, candidates(full_name, email, phone), job_openings(title, requirements, desired_profile)')
    .in('id', ids)
  if (error) return json({ error: error.message }, 400)

  const client = new Anthropic({ apiKey, maxRetries: 3 })
  await db.from('candidate_applications').update({ ai_status: 'processing', ai_error: null }).in('id', ids)

  const results = await Promise.all((apps ?? []).map(async (a: any) => {
    const fail = async (msg: string) => {
      await db.from('candidate_applications').update({ ai_status: 'error', ai_error: msg }).eq('id', a.id)
      return { id: a.id, ok: false, error: msg }
    }
    if (!a.resume_text) return fail('Currículo ainda sem texto extraído')
    if (['approved', 'rejected', 'hired'].includes(a.stage)) return fail('Candidatura já decidida pelo RH')
    const job = a.job_openings
    try {
      const res = await client.messages.parse({
        model: MODEL,
        max_tokens: 4000,
        system: SYSTEM,
        messages: [{
          role: 'user',
          content: `<vaga>\nTítulo: ${job.title}\nRequisitos:\n${job.requirements}\nPerfil desejado:\n${job.desired_profile ?? '(não informado)'}\n</vaga>\n\n<curriculo>\n${a.resume_text}\n</curriculo>`,
        }],
        output_config: { format: zodOutputFormat(Screening) },
      })
      const out = res.parsed_output
      if (res.stop_reason === 'refusal' || !out) return fail('A IA não retornou uma avaliação válida')
      if (!Number.isFinite(out.score) || out.score < 0 || out.score > 100) return fail(`Nota fora do intervalo: ${out.score}`)

      const upd = await db.from('candidate_applications').update({
        ai_score: Math.round(out.score * 100) / 100, ai_summary: out.summary, ai_strengths: out.strengths, ai_gaps: out.gaps,
        ai_model: MODEL, ai_screened_at: new Date().toISOString(), ai_status: 'done', ai_error: null,
        ...(a.stage === 'received' ? { stage: 'screened' } : {}),
      }).eq('id', a.id)
      if (upd.error) return fail(upd.error.message)

      // Completa dados do candidato que vieram só do nome do arquivo
      const cand = a.candidates ?? {}
      const fileBase = String(a.resume_path).split('/').pop()!.replace(/^\d+_/, '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
      const patch: Record<string, string> = {}
      if (out.candidate_name.trim() && cand.full_name === fileBase) patch.full_name = out.candidate_name.trim()
      if (out.candidate_email.trim() && !cand.email) patch.email = out.candidate_email.trim().toLowerCase()
      if (out.candidate_phone.trim() && !cand.phone) patch.phone = out.candidate_phone.trim()
      if (Object.keys(patch).length) await db.from('candidates').update(patch).eq('id', a.candidate_id)

      return { id: a.id, ok: true, score: out.score }
    } catch (e) {
      console.error(e)
      return fail(`Erro na IA: ${(e as Error).message}`)
    }
  }))
  return json({ results })
})
