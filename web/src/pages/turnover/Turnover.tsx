import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { loadRefs, type Refs } from '../../lib/employees'
import { RiskBadge, AI_NOTICE, type Factor } from '../../lib/turnover'

type Run = { id: string; run_at: string; status: string; summary: string | null; ai_model: string | null }
type Score = { id: string; employee_id: string; team_id: string | null; risk_score: number; risk_level: string; factors: Factor[]; employees: { full_name: string } | null }
type Snap = { team_id: string; period_month: string; headcount: number; hires: number; terminations: number; turnover_rate: number | null; avg_risk_score: number | null }

// RF-38/39: risco por colaborador e equipe. RLS: gestor vê só a equipe (e nunca a si mesmo); funcionário nada.
export default function Turnover() {
  const { hasRole } = useAuth()
  const canRun = hasRole('ti', 'diretoria', 'rh')
  const [runs, setRuns] = useState<Run[]>([])
  const [scores, setScores] = useState<Score[]>([])
  const [snaps, setSnaps] = useState<Snap[]>([])
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [f, setF] = useState({ level: '', team: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function load() {
    const { data: r } = await supabase.from('turnover_analysis_runs').select('id, run_at, status, summary, ai_model').order('run_at', { ascending: false }).limit(12)
    setRuns(r ?? [])
    const last = (r ?? []).find((x) => x.status === 'done')
    if (last) {
      const { data } = await supabase.from('turnover_risk_scores').select('id, employee_id, team_id, risk_score, risk_level, factors, employees(full_name)').eq('run_id', last.id).order('risk_score', { ascending: false })
      setScores((data ?? []) as unknown as Score[])
    }
    const { data: s } = await supabase.from('team_turnover_snapshots').select('team_id, period_month, headcount, hires, terminations, turnover_rate, avg_risk_score').order('period_month', { ascending: false }).limit(500)
    setSnaps(s ?? [])
  }
  useEffect(() => { load(); loadRefs().then(setRefs) }, [])

  // Acompanha a execução em andamento
  const running = runs.find((r) => r.status === 'running')
  useEffect(() => {
    if (!running) return
    const t = setInterval(load, 8000)
    return () => clearInterval(t)
  }, [running?.id])

  async function run() {
    if (!confirm('Rodar a análise de turnover agora? Usa a IA (custo de API) e leva alguns minutos.')) return
    setMsg(null)
    const { data, error } = await supabase.functions.invoke('analyze-turnover', { body: {} })
    if (error) {
      const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
      return setMsg({ ok: false, text: body?.error ?? error.message })
    }
    setMsg({ ok: true, text: 'Análise iniciada. A página atualiza sozinha quando terminar.' }); load()
    return data
  }

  const last = runs.find((r) => r.status === 'done')
  const shown = useMemo(() => scores.filter((s) => (!f.level || s.risk_level === f.level) && (!f.team || s.team_id === f.team)), [scores, f])
  const teamName = (id: string | null) => refs.teams.find((t) => t.id === id)?.name ?? 'Sem equipe'
  const latestMonth = snaps[0]?.period_month
  const teamRows = snaps.filter((s) => s.period_month === latestMonth)
  const count = (l: string) => scores.filter((s) => s.risk_level === l).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Risco de turnover</h1>
        {canRun && <button className="btn" disabled={!!running} onClick={run}>{running ? 'Análise em andamento…' : 'Rodar análise agora'}</button>}
      </div>
      <p className="rounded bg-slate-100 p-2 text-xs text-slate-600">{AI_NOTICE} A análise roda sozinha todo dia 1º.</p>
      {msg && <p className={`rounded p-2 text-sm ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}
      {runs[0]?.status === 'error' && <p className="rounded bg-red-50 p-2 text-sm text-red-700">A última execução falhou: {runs[0].summary}</p>}

      {!last && !running && <p className="text-slate-500">Nenhuma análise concluída ainda.</p>}
      {last && (
        <>
          <section className="card">
            <div className="mb-2 text-xs text-slate-500">Análise de {new Date(last.run_at).toLocaleString('pt-BR')} · {last.ai_model}</div>
            {canRun && <p className="whitespace-pre-wrap text-sm">{last.summary}</p>}
          </section>
          <div className="grid grid-cols-3 gap-2">
            {(['high', 'medium', 'low'] as const).map((l) => (
              <button key={l} onClick={() => setF({ ...f, level: f.level === l ? '' : l })} className={`card text-left ${f.level === l ? 'ring-2 ring-blue-500' : ''}`}>
                <div className="text-xs text-slate-500">Risco {l === 'high' ? 'alto' : l === 'medium' ? 'médio' : 'baixo'}</div><div className="text-2xl font-semibold">{count(l)}</div>
              </button>
            ))}
          </div>
        </>
      )}

      {teamRows.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-medium">Equipes · {latestMonth?.slice(5, 7)}/{latestMonth?.slice(0, 4)}</h2>
          <div className="card overflow-x-auto p-0">
            <table className="w-full">
              <thead><tr><th className="th">Equipe</th><th className="th">Pessoas</th><th className="th">Admissões</th><th className="th">Desligamentos</th><th className="th">Turnover do mês</th><th className="th">Risco médio</th></tr></thead>
              <tbody>
                {teamRows.sort((a, b) => (b.avg_risk_score ?? 0) - (a.avg_risk_score ?? 0)).map((s) => (
                  <tr key={s.team_id} className="cursor-pointer hover:bg-slate-50" onClick={() => setF({ ...f, team: f.team === s.team_id ? '' : s.team_id })}>
                    <td className={`td ${f.team === s.team_id ? 'font-semibold' : ''}`}>{teamName(s.team_id)}</td><td className="td">{s.headcount}</td><td className="td">{s.hires}</td>
                    <td className="td">{s.terminations}</td><td className="td">{s.turnover_rate != null ? `${Number(s.turnover_rate).toFixed(1)}%` : '—'}</td>
                    <td className="td">{s.avg_risk_score != null ? Math.round(Number(s.avg_risk_score)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {scores.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">Colaboradores</h2>
            <select className="input w-auto" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}>
              <option value="">Todas as equipes</option>{refs.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full">
              <thead><tr><th className="th">Colaborador</th><th className="th">Equipe</th><th className="th">Risco</th><th className="th">Principais fatores</th></tr></thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id}>
                    <td className="td"><Link to={`/turnover/${s.employee_id}`} className="text-blue-700 hover:underline">{s.employees?.full_name}</Link></td>
                    <td className="td">{teamName(s.team_id)}</td>
                    <td className="td"><RiskBadge level={s.risk_level} score={Number(s.risk_score)} /></td>
                    <td className="td text-xs text-slate-600">{s.factors.filter((x) => x.direction === 'aumenta').slice(0, 2).map((x) => x.factor).join(' · ') || '—'}</td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td className="td text-slate-500" colSpan={4}>Ninguém neste filtro.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
