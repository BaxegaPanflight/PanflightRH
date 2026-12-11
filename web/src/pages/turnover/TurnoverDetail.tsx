import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { RiskBadge, Factors, AI_NOTICE, type Factor } from '../../lib/turnover'

type S = { id: string; risk_score: number; risk_level: string; factors: Factor[]; recommendation: string | null; turnover_analysis_runs: { run_at: string } | null }

// Detalhe do risco de um colaborador; também usado como aba na ficha (embedded)
export function TurnoverPanel({ employeeId }: { employeeId: string }) {
  const [list, setList] = useState<S[] | null>(null)
  useEffect(() => {
    supabase.from('turnover_risk_scores').select('id, risk_score, risk_level, factors, recommendation, turnover_analysis_runs(run_at)')
      .eq('employee_id', employeeId).order('created_at', { ascending: false }).limit(12)
      .then(({ data }) => setList((data ?? []) as unknown as S[]))
  }, [employeeId])

  if (!list) return <p className="text-slate-500">Carregando…</p>
  if (list.length === 0) return <p className="text-sm text-slate-500">Sem análise de turnover para este colaborador (ou sem permissão de acesso).</p>
  const [cur, ...prev] = list
  return (
    <div className="space-y-3">
      <p className="rounded bg-slate-100 p-2 text-xs text-slate-600">{AI_NOTICE}</p>
      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <RiskBadge level={cur.risk_level} score={Number(cur.risk_score)} />
          <span className="text-xs text-slate-500">análise de {cur.turnover_analysis_runs && new Date(cur.turnover_analysis_runs.run_at).toLocaleDateString('pt-BR')}</span>
        </div>
        <Factors factors={cur.factors} />
        {cur.recommendation && <p className="rounded bg-blue-50 p-2 text-sm text-blue-900"><b>Sugestão:</b> {cur.recommendation}</p>}
      </section>
      {prev.length > 0 && (
        <section className="card">
          <h2 className="mb-2 text-sm font-semibold uppercase text-slate-500">Análises anteriores</h2>
          <ul className="flex flex-wrap gap-2 text-xs">
            {prev.map((p) => <li key={p.id}>{p.turnover_analysis_runs && new Date(p.turnover_analysis_runs.run_at).toLocaleDateString('pt-BR')}: <RiskBadge level={p.risk_level} score={Number(p.risk_score)} /></li>)}
          </ul>
        </section>
      )}
    </div>
  )
}

export default function TurnoverDetail() {
  const { employeeId } = useParams()
  const [name, setName] = useState('')
  useEffect(() => { supabase.from('employees').select('full_name').eq('id', employeeId!).maybeSingle().then(({ data }) => setName(data?.full_name ?? '')) }, [employeeId])
  return (
    <div className="max-w-3xl space-y-4">
      <Link to="/turnover" className="text-sm text-slate-500 hover:underline">← Risco de turnover</Link>
      <h1 className="text-2xl font-semibold">{name ? <Link to={`/employees/${employeeId}`} className="hover:underline">{name}</Link> : 'Colaborador'}</h1>
      <TurnoverPanel employeeId={employeeId!} />
    </div>
  )
}
