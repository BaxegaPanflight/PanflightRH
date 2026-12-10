import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { ROLE_LABELS, type AppRole } from '../../lib/auth'

const ALL_ROLES = Object.keys(ROLE_LABELS) as AppRole[]
type Row = { id: string; full_name: string; email: string; is_active: boolean; employee_id: string | null; user_roles: { role: AppRole }[] }
type Emp = { id: string; full_name: string }

async function callAdmin(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-create-user', { body })
  if (error) {
    let m = error.message
    try { m = (await (error as { context?: Response }).context?.json())?.error ?? m } catch { /* ignore */ }
    throw new Error(m)
  }
  return data
}

const emptyForm = { full_name: '', email: '', password: '', employee_id: '', roles: ['funcionario'] as AppRole[] }

export default function Users() {
  const [rows, setRows] = useState<Row[]>([])
  const [emps, setEmps] = useState<Emp[]>([])
  const [err, setErr] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)

  async function load() {
    const [p, e] = await Promise.all([
      supabase.from('profiles').select('id, full_name, email, is_active, employee_id, user_roles(role)').order('full_name'),
      supabase.from('employees').select('id, full_name').neq('status', 'terminated').order('full_name'),
    ])
    if (p.error) setErr(p.error.message)
    setRows((p.data as Row[]) ?? [])
    setEmps(e.data ?? [])
  }
  useEffect(() => { load() }, [])

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      await callAdmin({ action: 'create', ...form, employee_id: form.employee_id || null, password: form.password || null })
      setForm(emptyForm)
      await load()
    } catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }

  async function toggleRole(u: Row, role: AppRole) {
    const has = u.user_roles.some((r) => r.role === role)
    const { error } = has
      ? await supabase.from('user_roles').delete().eq('user_id', u.id).eq('role', role)
      : await supabase.from('user_roles').insert({ user_id: u.id, role })
    if (error) setErr(error.message); else load()
  }

  async function toggleActive(u: Row) {
    try { await callAdmin({ action: 'set_active', user_id: u.id, is_active: !u.is_active }); load() }
    catch (x) { setErr((x as Error).message) }
  }

  async function linkEmployee(u: Row, employee_id: string) {
    const { error } = await supabase.from('profiles').update({ employee_id: employee_id || null }).eq('id', u.id)
    if (error) setErr(error.message); else load()
  }

  const empOptions = <><option value="">— nenhum —</option>{emps.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</>

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Usuários</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}

      <form onSubmit={create} className="card grid gap-3 md:grid-cols-2">
        <h2 className="font-medium md:col-span-2">Criar usuário</h2>
        <div><label className="label">Nome</label><input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
        <div><label className="label">E-mail</label><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div><label className="label">Senha inicial (vazio = convite por e-mail)</label><input className="input" type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
        <div><label className="label">Colaborador vinculado</label>
          <select className="input" value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>{empOptions}</select></div>
        <div className="flex flex-wrap gap-3 md:col-span-2">
          {ALL_ROLES.map((r) => (
            <label key={r} className="flex items-center gap-1 text-sm">
              <input type="checkbox" checked={form.roles.includes(r)}
                onChange={(e) => setForm({ ...form, roles: e.target.checked ? [...form.roles, r] : form.roles.filter((x) => x !== r) })} />
              {ROLE_LABELS[r]}
            </label>
          ))}
        </div>
        <div className="md:col-span-2"><button className="btn" disabled={busy || form.roles.length === 0}>Criar usuário</button></div>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Nome</th><th className="th">Perfis</th><th className="th">Colaborador</th><th className="th">Acesso</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td className="td"><div className="font-medium">{u.full_name}</div><div className="text-xs text-slate-500">{u.email}</div></td>
                <td className="td"><div className="flex flex-wrap gap-1">
                  {ALL_ROLES.map((r) => {
                    const on = u.user_roles.some((x) => x.role === r)
                    return <button key={r} onClick={() => toggleRole(u, r)}
                      className={`rounded-full px-2 py-0.5 text-xs ${on ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'}`}>{ROLE_LABELS[r]}</button>
                  })}
                </div></td>
                <td className="td"><select className="input" value={u.employee_id ?? ''} onChange={(e) => linkEmployee(u, e.target.value)}>{empOptions}</select></td>
                <td className="td"><button className={u.is_active ? 'btn-secondary' : 'btn'} onClick={() => toggleActive(u)}>{u.is_active ? 'Desativar' : 'Ativar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
