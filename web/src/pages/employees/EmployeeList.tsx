import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { loadRefs, teamLabel, tenure, fmtCpf, StatusBadge, STATUS_LABELS, type Refs } from '../../lib/employees'

type Emp = {
  id: string; full_name: string; cpf: string; registration_number: string | null; team_id: string | null
  job_position_id: string | null; hire_date: string; termination_date: string | null; status: string
}

export default function EmployeeList() {
  const { hasRole } = useAuth()
  const [emps, setEmps] = useState<Emp[]>([])
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [loading, setLoading] = useState(true)
  const [f, setF] = useState({ q: '', dept: '', team: '', status: 'not_terminated' })

  useEffect(() => {
    (async () => {
      const all: Emp[] = []
      for (let from = 0; ; from += 1000) {
        const { data } = await supabase.from('employees')
          .select('id, full_name, cpf, registration_number, team_id, job_position_id, hire_date, termination_date, status')
          .order('full_name').range(from, from + 999)
        all.push(...(data ?? []))
        if (!data || data.length < 1000) break
      }
      setEmps(all); setRefs(await loadRefs()); setLoading(false)
    })()
  }, [])

  const list = useMemo(() => {
    const q = f.q.trim().toLowerCase(), digits = q.replace(/\D/g, '')
    return emps.filter((e) => {
      if (f.status === 'not_terminated' ? e.status === 'terminated' : f.status && e.status !== f.status) return false
      if (f.team && e.team_id !== f.team) return false
      if (f.dept && refs.teams.find((t) => t.id === e.team_id)?.department_id !== f.dept) return false
      if (q && !e.full_name.toLowerCase().includes(q) && !(digits && e.cpf.includes(digits)) && !(e.registration_number ?? '').toLowerCase().includes(q)) return false
      return true
    })
  }, [emps, refs, f])

  const teams = refs.teams.filter((t) => !f.dept || t.department_id === f.dept)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Colaboradores</h1>
        {hasRole('ti', 'rh') && <Link to="/employees/new" className="btn"><Plus size={16} /> Admitir</Link>}
      </div>

      <div className="card grid gap-2 md:grid-cols-4">
        <input className="input" placeholder="Nome, CPF ou matrícula" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <select className="input" value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value, team: '' })}>
          <option value="">Todos os setores</option>{refs.depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}>
          <option value="">Todas as equipes</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="not_terminated">Ativos, afastados e pendentes</option>
          <option value="">Todas as situações</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Nome</th><th className="th">Cargo</th><th className="th">Setor / Equipe</th><th className="th">Tempo de casa</th><th className="th">Situação</th></tr></thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50">
                <td className="td"><Link to={`/employees/${e.id}`} className="font-medium text-blue-700 hover:underline">{e.full_name}</Link>
                  <div className="text-xs text-slate-500">{fmtCpf(e.cpf)}{e.registration_number && ` · mat. ${e.registration_number}`}</div></td>
                <td className="td">{refs.positions.find((p) => p.id === e.job_position_id)?.title ?? '—'}</td>
                <td className="td">{teamLabel(refs, e.team_id)}</td>
                <td className="td">{tenure(e.hire_date, e.termination_date)}</td>
                <td className="td"><StatusBadge status={e.status} /></td>
              </tr>
            ))}
            {!loading && list.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Nenhum colaborador encontrado.</td></tr>}
            {loading && <tr><td className="td text-slate-500" colSpan={5}>Carregando…</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">{list.length} de {emps.length} colaboradores</p>
    </div>
  )
}
