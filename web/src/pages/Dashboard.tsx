import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtDate } from '../lib/employees'
import { loadKpis, pct, Stat, MonthlyChart, type Kpis } from '../lib/kpis'
import { daysUntil } from '../lib/epi'

// RF-42: início por perfil — executivo (TI/Diretoria), operação (RH), equipe (Gestor), meus pendentes (todos)
export default function Dashboard() {
  const { profile, hasRole } = useAuth()
  const view = hasRole('ti', 'diretoria') ? 'exec' : hasRole('rh') ? 'ops' : hasRole('gestor') ? 'team' : 'me'
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Olá, {profile?.full_name?.split(' ')[0] ?? 'bem-vindo'}</h1>
      {view !== 'me' && <ManagementPanel view={view} />}
      {profile?.employee_id && <MyPending employeeId={profile.employee_id} />}
    </div>
  )
}

function ManagementPanel({ view }: { view: 'exec' | 'ops' | 'team' }) {
  const [k, setK] = useState<Kpis | null>(null)
  const [ops, setOps] = useState<{ pendingSetup: number; lowStock: number; toScreen: number } | null>(null)
  useEffect(() => {
    loadKpis().then(setK).catch(() => setK(null))
    if (view === 'ops') {
      Promise.all([
        supabase.from('employees').select('id', { count: 'exact', head: true }).eq('status', 'pending_setup'),
        supabase.from('epi_items').select('min_stock, epi_stock(quantity)').eq('is_active', true),
        supabase.from('candidate_applications').select('id', { count: 'exact', head: true }).in('stage', ['received', 'screened']),
      ]).then(([p, s, c]) => setOps({
        pendingSetup: p.count ?? 0,
        lowStock: ((s.data ?? []) as unknown as { min_stock: number; epi_stock: { quantity: number } | null }[]).filter((i) => (i.epi_stock?.quantity ?? 0) <= i.min_stock).length,
        toScreen: c.count ?? 0,
      }))
    }
  }, [view])

  if (!k) return <p className="text-slate-500">Carregando indicadores…</p>
  const tr = k.trainings, risk = k.turnover_risk
  const title = view === 'exec' ? 'Visão executiva' : view === 'ops' ? 'Operação de RH' : 'Minha equipe'

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-medium">{title}</h2>
        {view !== 'team' && <Link to="/reports/executive" className="text-sm text-blue-700">Painel completo →</Link>}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label={view === 'team' ? 'Pessoas na equipe' : 'Headcount'} value={k.headcount} hint={k.on_leave ? `${k.on_leave} afastado(s)` : undefined} to="/employees" />
        <Stat label="Turnover (12 meses)" value={k.turnover_rate != null ? `${k.turnover_rate}%` : null} hint={`${k.hires} admissões · ${k.terminations} saídas`} />
        <Stat label="Treinamentos concluídos" value={tr.assigned ? `${pct(tr.completed, tr.assigned)}%` : null} hint={tr.overdue ? `${tr.overdue} atrasado(s)` : 'nenhum atrasado'}
          tone={tr.overdue ? 'red' : undefined} to={view === 'team' ? '/trainings/team' : '/trainings/assignments'} />
        <Stat label="EPIs vencidos / vencendo" value={`${k.epi.expired} / ${k.epi.expiring_30d}`} hint="vencidos / próximos 30 dias"
          tone={k.epi.expired ? 'red' : k.epi.expiring_30d ? 'amber' : undefined} to="/epi/expirations" />
        {view === 'ops' && ops && <>
          <Stat label="Admissões a completar" value={ops.pendingSetup} hint="cadastro pendente" to="/employees" tone={ops.pendingSetup ? 'amber' : undefined} />
          <Stat label="Candidaturas para avaliar" value={ops.toScreen} hint="recebidas ou triadas" to="/recruitment/job-openings" />
          <Stat label="EPIs abaixo do mínimo" value={ops.lowStock} to="/epi/stock" tone={ops.lowStock ? 'red' : undefined} />
        </>}
        {view !== 'ops' && <Stat label="Vagas abertas" value={k.recruitment.open_jobs} hint={`${k.recruitment.in_progress} candidatura(s)`} />}
        {(risk.high || risk.medium) ? <Stat label="Risco de turnover alto / médio" value={`${risk.high ?? 0} / ${risk.medium ?? 0}`} to="/turnover" tone={risk.high ? 'red' : 'amber'} /> : null}
      </div>
      {view === 'exec' && <div className="card"><h3 className="mb-2 text-sm font-medium">Movimentação mensal</h3><MonthlyChart series={k.series} /></div>}
    </section>
  )
}

type T = { id: string; status: string; due_date: string | null; courses: { title: string } | null }
type E = { id: string; expires_at: string; epi_items: { name: string } | null }

function MyPending({ employeeId }: { employeeId: string }) {
  const [tr, setTr] = useState<T[]>([])
  const [epis, setEpis] = useState<E[]>([])
  useEffect(() => {
    supabase.from('training_assignments').select('id, status, due_date, courses(title)').eq('employee_id', employeeId).neq('status', 'completed')
      .order('due_date', { nullsFirst: false }).then(({ data }) => setTr((data ?? []) as unknown as T[]))
    supabase.from('epi_deliveries').select('id, expires_at, epi_items(name)').eq('employee_id', employeeId).eq('status', 'active')
      .order('expires_at').then(({ data }) => setEpis(((data ?? []) as unknown as E[]).filter((d) => daysUntil(d.expires_at) <= 30)))
  }, [employeeId])

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-medium">Meus pendentes</h2>
      {tr.length === 0 && epis.length === 0 && <p className="card text-sm text-slate-600">Nada pendente. 👍</p>}
      {tr.map((t) => (
        <Link key={t.id} to={`/my-trainings/${t.id}`} className="card flex items-center justify-between hover:ring-2 hover:ring-blue-300">
          <span>Treinamento: <b>{t.courses?.title}</b></span>
          <span className={`text-sm ${t.status === 'overdue' ? 'text-red-700' : 'text-slate-500'}`}>{t.status === 'overdue' ? 'atrasado' : t.due_date ? `até ${fmtDate(t.due_date)}` : 'sem prazo'}</span>
        </Link>
      ))}
      {epis.map((e) => (
        <Link key={e.id} to="/my-epis" className="card flex items-center justify-between hover:ring-2 hover:ring-blue-300">
          <span>Troca de EPI: <b>{e.epi_items?.name}</b></span>
          <span className={`text-sm ${daysUntil(e.expires_at) < 0 ? 'text-red-700' : 'text-amber-700'}`}>{daysUntil(e.expires_at) < 0 ? 'vencido' : 'vence'} em {fmtDate(e.expires_at)}</span>
        </Link>
      ))}
    </section>
  )
}
