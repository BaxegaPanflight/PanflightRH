import { useEffect, useState } from 'react'
import { Printer } from 'lucide-react'
import { loadRefs, type Refs } from '../../lib/employees'
import { loadKpis, pct, Stat, Bars, MonthlyChart, type Kpis } from '../../lib/kpis'

const monthsAgo = (n: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 10) }
const todayIso = () => new Date().toISOString().slice(0, 10)

// RF-40/41: headcount, admissões, desligamentos, turnover, treinamentos e EPIs por período, setor e equipe
export default function ExecutiveReport() {
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [f, setF] = useState({ from: monthsAgo(11), to: todayIso(), department: '', team: '' })
  const [k, setK] = useState<Kpis | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => { loadRefs().then(setRefs) }, [])
  useEffect(() => { setErr(''); loadKpis(f).then(setK).catch((e) => setErr(e.message)) }, [f])

  const teams = refs.teams.filter((t) => !f.department || t.department_id === f.department)
  const teamName = (id: string | null) => refs.teams.find((t) => t.id === id)?.name ?? 'Sem equipe'
  const tr = k?.trainings, epi = k?.epi, risk = k?.turnover_risk ?? {}

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Painel executivo</h1>
        <button className="btn-secondary print:hidden" onClick={() => window.print()}><Printer size={16} /> Imprimir</button>
      </div>

      <div className="card grid gap-2 md:grid-cols-4 print:hidden">
        <label className="text-sm">De <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label className="text-sm">Até <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        <label className="text-sm">Setor
          <select className="input" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value, team: '' })}>
            <option value="">Todos</option>{refs.depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label className="text-sm">Equipe
          <select className="input" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}>
            <option value="">Todas</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {!k && !err && <p className="text-slate-500">Carregando…</p>}

      {k && (
        <>
          <section className="grid grid-cols-2 gap-2 md:grid-cols-5">
            <Stat label="Headcount atual" value={k.headcount} hint={k.on_leave ? `${k.on_leave} afastado(s)` : undefined} to="/employees" />
            <Stat label="Admissões no período" value={k.hires} tone="green" />
            <Stat label="Desligamentos no período" value={k.terminations} tone={k.terminations ? 'red' : undefined} />
            <Stat label="Turnover do período" value={k.turnover_rate != null ? `${k.turnover_rate}%` : null} hint={`headcount médio ${k.avg_headcount ?? 0}`} />
            <Stat label="Vagas abertas" value={k.recruitment.open_jobs} hint={`${k.recruitment.in_progress} candidatura(s) em andamento`} to="/recruitment/job-openings" />
          </section>

          <section className="card">
            <h2 className="mb-2 font-medium">Movimentação mensal</h2>
            <MonthlyChart series={k.series} />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card">
              <h2 className="mb-2 font-medium">Motivos de desligamento</h2>
              <Bars rows={k.termination_reasons.map((r) => ({ label: r.reason, value: r.n }))} />
            </section>
            <section className="card">
              <h2 className="mb-2 font-medium">Por equipe</h2>
              <Bars rows={k.by_team.filter((t) => t.headcount || t.terminations).sort((a, b) => b.headcount - a.headcount)
                .map((t) => ({ label: teamName(t.team_id), value: t.headcount, sub: t.terminations ? `−${t.terminations}` : undefined }))} />
              <p className="mt-2 text-xs text-slate-500">Pessoas ativas; −N = desligamentos no período.</p>
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <section className="card space-y-2">
              <h2 className="font-medium">Treinamentos</h2>
              <div className="text-3xl font-semibold">{tr && tr.assigned ? `${pct(tr.completed, tr.assigned)}%` : '—'}</div>
              <p className="text-sm text-slate-600">de conclusão · {tr?.completed ?? 0} de {tr?.assigned ?? 0}</p>
              <p className="text-sm"><span className="text-red-700">{tr?.overdue ?? 0} atrasado(s)</span> · {tr?.open ?? 0} em aberto</p>
            </section>
            <section className="card space-y-2">
              <h2 className="font-medium">EPIs</h2>
              <p className="text-sm">{epi?.active ?? 0} em uso · {epi?.delivered_period ?? 0} entregues no período</p>
              <p className="text-sm"><span className="text-red-700">{epi?.expired ?? 0} vencido(s)</span> · <span className="text-amber-700">{epi?.expiring_30d ?? 0} vencem em 30 dias</span></p>
            </section>
            <section className="card space-y-2">
              <h2 className="font-medium">Risco de turnover (IA)</h2>
              {Object.keys(risk).length === 0 ? <p className="text-sm text-slate-500">Sem análise ainda.</p> : (
                <p className="text-sm"><span className="text-red-700">{risk.high ?? 0} alto</span> · <span className="text-amber-700">{risk.medium ?? 0} médio</span> · <span className="text-green-700">{risk.low ?? 0} baixo</span></p>
              )}
            </section>
          </div>
          <p className="text-xs text-slate-500">Turnover do período = desligamentos ÷ headcount médio mensal. Treinamentos, EPIs e risco mostram a situação atual das pessoas do filtro.</p>
        </>
      )}
    </div>
  )
}
