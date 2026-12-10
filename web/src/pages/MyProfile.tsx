import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth, ROLE_LABELS } from '../lib/auth'

type Emp = { full_name: string; registration_number: string | null; email: string | null; phone: string | null; hire_date: string; status: string }

export default function MyProfile() {
  const { profile, roles } = useAuth()
  const [emp, setEmp] = useState<Emp | null>(null)
  const [name, setName] = useState(profile?.full_name ?? '')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!profile?.employee_id) return
    supabase.from('employees').select('full_name, registration_number, email, phone, hire_date, status')
      .eq('id', profile.employee_id).maybeSingle().then(({ data }) => setEmp(data))
  }, [profile?.employee_id])

  async function save() {
    const { error } = await supabase.from('profiles').update({ full_name: name }).eq('id', profile!.id)
    setMsg(error ? 'Erro ao salvar.' : 'Salvo.')
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Meu perfil</h1>
      <div className="card space-y-3">
        <div><label className="label">Nome</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="text-sm text-slate-600">E-mail: {profile?.email}</div>
        <div className="text-sm text-slate-600">Perfis: {roles.map((r) => ROLE_LABELS[r]).join(', ')}</div>
        <button className="btn" onClick={save}>Salvar</button> {msg && <span className="text-sm">{msg}</span>}
      </div>
      <div className="card text-sm">
        <h2 className="mb-2 font-medium">Dados do colaborador</h2>
        {emp ? (
          <dl className="grid grid-cols-2 gap-2">
            <dt className="text-slate-500">Matrícula</dt><dd>{emp.registration_number ?? '—'}</dd>
            <dt className="text-slate-500">Admissão</dt><dd>{new Date(emp.hire_date + 'T00:00').toLocaleDateString('pt-BR')}</dd>
            <dt className="text-slate-500">Telefone</dt><dd>{emp.phone ?? '—'}</dd>
            <dt className="text-slate-500">Situação</dt><dd>{emp.status}</dd>
          </dl>
        ) : <p className="text-slate-500">Seu usuário ainda não está vinculado a um colaborador.</p>}
      </div>
    </div>
  )
}
