import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'

type Company = { id: string; name: string; cnpj: string | null }
type Dept = { id: string; company_id: string; name: string }
type Team = { id: string; department_id: string; name: string; manager_employee_id: string | null }
type Emp = { id: string; full_name: string; status: string; team_id: string | null }

export default function OrgStructure() {
  const isTi = useAuth().hasRole('ti')
  const [companies, setCompanies] = useState<Company[]>([])
  const [depts, setDepts] = useState<Dept[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [emps, setEmps] = useState<Emp[]>([])
  const [err, setErr] = useState('')
  const [newCompany, setNewCompany] = useState({ name: '', cnpj: '' })
  const [newDept, setNewDept] = useState({ company_id: '', name: '' })
  const [newTeam, setNewTeam] = useState({ department_id: '', name: '', manager_employee_id: '' })

  async function load() {
    const [c, d, t, e] = await Promise.all([
      supabase.from('companies').select('id, name, cnpj').order('name'),
      supabase.from('departments').select('id, company_id, name').order('name'),
      supabase.from('teams').select('id, department_id, name, manager_employee_id').order('name'),
      supabase.from('employees').select('id, full_name, status, team_id').neq('status', 'terminated').order('full_name'),
    ])
    setCompanies(c.data ?? []); setDepts(d.data ?? []); setTeams(t.data ?? []); setEmps(e.data ?? [])
  }
  useEffect(() => { load() }, [])

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p
    if (error) setErr(error.message); else { setErr(''); load() }
  }
  const pending = emps.filter((e) => e.status === 'pending_setup')
  const empOptions = emps.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Estrutura organizacional</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}

      <section className="card space-y-3">
        <h2 className="font-medium">Empresas</h2>
        <ul className="text-sm">{companies.map((c) => <li key={c.id}>{c.name} {c.cnpj && <span className="text-slate-500">({c.cnpj})</span>}</li>)}</ul>
        <div className="flex flex-wrap gap-2">
          <input className="input max-w-xs" placeholder="Nome" value={newCompany.name} onChange={(e) => setNewCompany({ ...newCompany, name: e.target.value })} />
          <input className="input max-w-xs" placeholder="CNPJ" value={newCompany.cnpj} onChange={(e) => setNewCompany({ ...newCompany, cnpj: e.target.value })} />
          <button className="btn" disabled={!newCompany.name}
            onClick={() => { run(supabase.from('companies').insert({ name: newCompany.name, cnpj: newCompany.cnpj || null })); setNewCompany({ name: '', cnpj: '' }) }}>Adicionar</button>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-medium">Setores</h2>
        <ul className="text-sm">{depts.map((d) => (
          <li key={d.id} className="flex items-center justify-between border-b py-1">
            <span>{d.name} <span className="text-slate-500">· {companies.find((c) => c.id === d.company_id)?.name}</span></span>
            {isTi && <button className="text-xs text-red-600" onClick={() => confirm('Excluir setor?') && run(supabase.from('departments').delete().eq('id', d.id))}>excluir</button>}
          </li>))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <select className="input max-w-xs" value={newDept.company_id} onChange={(e) => setNewDept({ ...newDept, company_id: e.target.value })}>
            <option value="">Empresa…</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input className="input max-w-xs" placeholder="Nome do setor" value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} />
          <button className="btn" disabled={!newDept.company_id || !newDept.name}
            onClick={() => { run(supabase.from('departments').insert(newDept)); setNewDept({ ...newDept, name: '' }) }}>Adicionar</button>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-medium">Equipes e gestores</h2>
        <div className="overflow-x-auto"><table className="w-full">
          <thead><tr><th className="th">Equipe</th><th className="th">Setor</th><th className="th">Gestor</th><th className="th"></th></tr></thead>
          <tbody>{teams.map((t) => (
            <tr key={t.id}>
              <td className="td">{t.name}</td>
              <td className="td">{depts.find((d) => d.id === t.department_id)?.name}</td>
              <td className="td">
                <select className={`input ${!t.manager_employee_id ? 'border-amber-400' : ''}`} value={t.manager_employee_id ?? ''}
                  onChange={(e) => run(supabase.from('teams').update({ manager_employee_id: e.target.value || null }).eq('id', t.id))}>
                  <option value="">— sem gestor —</option>{empOptions}
                </select>
              </td>
              <td className="td">{isTi && <button className="text-xs text-red-600" onClick={() => confirm('Excluir equipe?') && run(supabase.from('teams').delete().eq('id', t.id))}>excluir</button>}</td>
            </tr>))}
          </tbody>
        </table></div>
        <div className="flex flex-wrap gap-2">
          <select className="input max-w-xs" value={newTeam.department_id} onChange={(e) => setNewTeam({ ...newTeam, department_id: e.target.value })}>
            <option value="">Setor…</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <input className="input max-w-xs" placeholder="Nome da equipe" value={newTeam.name} onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })} />
          <select className="input max-w-xs" value={newTeam.manager_employee_id} onChange={(e) => setNewTeam({ ...newTeam, manager_employee_id: e.target.value })}>
            <option value="">Gestor (opcional)</option>{empOptions}
          </select>
          <button className="btn" disabled={!newTeam.department_id || !newTeam.name}
            onClick={() => {
              run(supabase.from('teams').insert({ ...newTeam, manager_employee_id: newTeam.manager_employee_id || null }))
              setNewTeam({ department_id: newTeam.department_id, name: '', manager_employee_id: '' })
            }}>Adicionar</button>
        </div>
      </section>

      <section className="card space-y-2">
        <h2 className="font-medium">Cadastros pendentes ({pending.length})</h2>
        <p className="text-sm text-slate-500">Colaboradores sem equipe ou cuja equipe não tem gestor.</p>
        <ul className="text-sm">{pending.map((e) => (
          <li key={e.id}>{e.full_name} — {e.team_id ? `equipe sem gestor (${teams.find((t) => t.id === e.team_id)?.name ?? '?'})` : 'sem equipe'}</li>
        ))}</ul>
      </section>
    </div>
  )
}
