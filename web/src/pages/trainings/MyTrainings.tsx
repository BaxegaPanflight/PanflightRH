import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/employees'
import { TStatusBadge, Progress } from '../../lib/trainings'

type A = { id: string; status: string; progress_pct: number; due_date: string | null; completed_at: string | null; courses: { title: string; workload_hours: number | null } | null; learning_paths: { title: string } | null }
type L = { id: string; course_name: string; completed_at: string | null; workload_hours: number | null }

export default function MyTrainings() {
  const { profile } = useAuth()
  const [list, setList] = useState<A[]>([])
  const [legacy, setLegacy] = useState<L[]>([])
  const [loading, setLoading] = useState(true)
  const empId = profile?.employee_id

  useEffect(() => {
    if (!empId) { setLoading(false); return }
    Promise.all([
      supabase.from('training_assignments').select('id, status, progress_pct, due_date, completed_at, courses(title, workload_hours), learning_paths(title)').eq('employee_id', empId),
      supabase.from('training_history_legacy').select('id, course_name, completed_at, workload_hours').eq('employee_id', empId).order('completed_at', { ascending: false }),
    ]).then(([a, l]) => { setList((a.data ?? []) as unknown as A[]); setLegacy(l.data ?? []); setLoading(false) })
  }, [empId])

  if (!loading && !empId) return <p className="text-slate-600">Seu acesso não está vinculado a um cadastro de colaborador. Fale com a TI.</p>
  const order: Record<string, number> = { overdue: 0, in_progress: 1, pending: 2, completed: 3 }
  const sorted = [...list].sort((a, b) => order[a.status] - order[b.status] || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
  const open = sorted.filter((a) => a.status !== 'completed'), done = sorted.filter((a) => a.status === 'completed')
  const today = new Date().toISOString().slice(0, 10)

  const card = (a: A) => (
    <Link key={a.id} to={`/my-trainings/${a.id}`} className="card block hover:ring-2 hover:ring-blue-300">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-medium">{a.courses?.title}</div>
          {a.learning_paths && <div className="text-xs text-slate-500">Trilha: {a.learning_paths.title}</div>}
        </div>
        <TStatusBadge status={a.status} />
      </div>
      <div className="mt-2 flex items-center justify-between text-sm text-slate-600">
        <Progress pct={Number(a.progress_pct)} />
        <span className={a.status !== 'completed' && a.due_date && a.due_date < today ? 'text-red-700' : ''}>
          {a.status === 'completed' ? `Concluído em ${fmtDate(a.completed_at)}` : a.due_date ? `Prazo ${fmtDate(a.due_date)}` : 'Sem prazo'}
        </span>
      </div>
    </Link>
  )

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Meus treinamentos</h1><Link to="/my-certificates" className="text-sm text-blue-700">Meus certificados →</Link></div>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase text-slate-500">A fazer ({open.length})</h2>
        {open.map(card)}
        {!loading && open.length === 0 && <p className="text-sm text-slate-500">Nenhum treinamento pendente.</p>}
      </section>
      {done.length > 0 && <section className="space-y-2"><h2 className="text-sm font-semibold uppercase text-slate-500">Concluídos</h2>{done.map(card)}</section>}
      {legacy.length > 0 && (
        <section className="card">
          <h2 className="mb-2 text-sm font-semibold uppercase text-slate-500">Histórico anterior</h2>
          <ul className="divide-y text-sm">{legacy.map((l) => <li key={l.id} className="flex justify-between py-1"><span>{l.course_name}</span><span className="text-slate-500">{fmtDate(l.completed_at)}</span></li>)}</ul>
        </section>
      )}
    </div>
  )
}
