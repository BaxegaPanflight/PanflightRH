import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Course = {
  id: string; title: string; workload_hours: number | null; validity_months: number | null; is_mandatory: boolean
  is_published: boolean; is_onboarding: boolean; course_modules: { id: string }[]; training_assignments: { status: string }[]
}

export default function Courses() {
  const [list, setList] = useState<Course[]>([])
  const [q, setQ] = useState('')
  useEffect(() => {
    supabase.from('courses')
      .select('id, title, workload_hours, validity_months, is_mandatory, is_published, is_onboarding, course_modules(id), training_assignments(status)')
      .order('title').then(({ data }) => setList((data ?? []) as unknown as Course[]))
  }, [])
  const shown = list.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Cursos</h1>
        <Link to="/trainings/courses/new" className="btn"><Plus size={16} /> Novo curso</Link>
      </div>
      <input className="input max-w-sm" placeholder="Buscar curso" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Curso</th><th className="th">Módulos</th><th className="th">Carga</th><th className="th">Validade</th><th className="th">Atribuídos</th><th className="th">Situação</th></tr></thead>
          <tbody>
            {shown.map((c) => {
              const a = c.training_assignments ?? []
              return (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="td">
                    <Link to={`/trainings/courses/${c.id}/edit`} className="font-medium text-blue-700 hover:underline">{c.title}</Link>
                    <div className="flex gap-1 text-xs">
                      {c.is_mandatory && <span className="rounded bg-amber-100 px-1 text-amber-800">obrigatório</span>}
                      {c.is_onboarding && <span className="rounded bg-purple-100 px-1 text-purple-800">integração</span>}
                    </div>
                  </td>
                  <td className="td">{c.course_modules?.length ?? 0}</td>
                  <td className="td">{c.workload_hours ? `${c.workload_hours} h` : '—'}</td>
                  <td className="td">{c.validity_months ? `${c.validity_months} meses` : 'Sem reciclagem'}</td>
                  <td className="td">{a.length} <span className="text-xs text-slate-500">({a.filter((x) => x.status === 'completed').length} concluídos)</span></td>
                  <td className="td">{c.is_published ? <span className="text-green-700">Publicado</span> : <span className="text-slate-500">Rascunho</span>}</td>
                </tr>
              )
            })}
            {shown.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>Nenhum curso.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
