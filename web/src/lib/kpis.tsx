import { Link } from 'react-router-dom'
import { supabase } from './supabase'

export type Kpis = {
  period: { from: string; to: string }
  headcount: number; on_leave: number; hires: number; terminations: number; avg_headcount: number | null; turnover_rate: number | null
  series: { month: string; headcount: number; hires: number; terminations: number; turnover_rate: number | null }[]
  termination_reasons: { reason: string; n: number }[]
  by_team: { team_id: string | null; headcount: number; hires: number; terminations: number }[]
  trainings: { assigned: number; completed: number; overdue: number; open: number }
  epi: { active: number; expired: number; expiring_30d: number; delivered_period: number }
  turnover_risk: Partial<Record<'low' | 'medium' | 'high', number>>
  recruitment: { open_jobs: number; in_progress: number }
}

export async function loadKpis(p: { from?: string; to?: string; department?: string; team?: string } = {}) {
  const { data, error } = await supabase.rpc('get_dashboard_kpis', {
    ...(p.from ? { _from: p.from } : {}), ...(p.to ? { _to: p.to } : {}),
    _department_id: p.department || null, _team_id: p.team || null,
  })
  if (error) throw error
  return data as Kpis
}

export const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : null)

export function Stat({ label, value, hint, to, tone }: { label: string; value: string | number | null; hint?: string; to?: string; tone?: 'red' | 'amber' | 'green' }) {
  const color = tone === 'red' ? 'text-red-700' : tone === 'amber' ? 'text-amber-700' : tone === 'green' ? 'text-green-700' : ''
  const body = (
    <>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-2xl font-semibold ${color}`}>{value ?? '—'}</div>
      {hint && <div className="text-xs text-slate-500">{hint}</div>}
    </>
  )
  return to ? <Link to={to} className="card block hover:ring-2 hover:ring-blue-300">{body}</Link> : <div className="card">{body}</div>
}

// Barras horizontais simples (sem biblioteca de gráficos)
export function Bars({ rows, unit = '' }: { rows: { label: string; value: number; sub?: string }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-1 text-sm">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(5rem,10rem)_1fr_auto] items-center gap-2">
          <span className="truncate text-slate-600" title={r.label}>{r.label}</span>
          <span className="h-3 rounded bg-slate-100"><span className="block h-3 rounded bg-blue-500" style={{ width: `${(100 * r.value) / max}%` }} /></span>
          <span className="w-16 text-right tabular-nums">{r.value}{unit}{r.sub && <span className="text-xs text-slate-500"> {r.sub}</span>}</span>
        </li>
      ))}
      {rows.length === 0 && <li className="text-slate-500">Sem dados no período.</li>}
    </ul>
  )
}

// Colunas por mês: admissões (verde) e desligamentos (vermelho), com headcount no rótulo
export function MonthlyChart({ series }: { series: Kpis['series'] }) {
  const max = Math.max(1, ...series.flatMap((s) => [s.hires, s.terminations]))
  return (
    <div className="overflow-x-auto">
      <div className="flex min-w-[32rem] items-end gap-1" style={{ height: '10rem' }}>
        {series.map((s) => (
          <div key={s.month} className="flex flex-1 flex-col items-center justify-end gap-0.5" title={`${s.month.slice(5, 7)}/${s.month.slice(0, 4)}: ${s.headcount} pessoas, ${s.hires} admissões, ${s.terminations} desligamentos, turnover ${s.turnover_rate ?? 0}%`}>
            <div className="flex h-full w-full items-end justify-center gap-0.5">
              <div className="w-2 rounded-t bg-green-500" style={{ height: `${(100 * s.hires) / max}%` }} />
              <div className="w-2 rounded-t bg-red-500" style={{ height: `${(100 * s.terminations) / max}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex min-w-[32rem] gap-1 text-center text-[10px] text-slate-500">
        {series.map((s) => <div key={s.month} className="flex-1">{s.month.slice(5, 7)}/{s.month.slice(2, 4)}<br />{s.headcount}</div>)}
      </div>
      <div className="mt-1 flex gap-3 text-xs text-slate-500"><span><span className="inline-block h-2 w-2 bg-green-500" /> admissões</span><span><span className="inline-block h-2 w-2 bg-red-500" /> desligamentos</span><span>número abaixo = pessoas no fim do mês</span></div>
    </div>
  )
}
