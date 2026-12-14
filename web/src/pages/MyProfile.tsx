import { useEffect, useState } from 'react'
import { Eye, EyeOff, KeyRound } from 'lucide-react'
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
      <ChangePassword email={profile?.email ?? ''} />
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

// Troca de senha: confere a senha atual antes de gravar a nova
function ChangePassword({ email }: { email: string }) {
  const [f, setF] = useState({ current: '', next: '', confirm: '' })
  const [show, setShow] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const rules = [
    { ok: f.next.length >= 8, text: 'pelo menos 8 caracteres' },
    { ok: /[A-Za-z]/.test(f.next) && /\d/.test(f.next), text: 'letras e números' },
    { ok: !!f.next && f.next !== f.current, text: 'diferente da senha atual' },
    { ok: !!f.next && f.next === f.confirm, text: 'confirmação igual' },
  ]

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    if (!f.current) return setMsg({ ok: false, text: 'Informe a senha atual' })
    if (rules.some((r) => !r.ok)) return setMsg({ ok: false, text: 'A nova senha não atende aos requisitos' })
    setBusy(true)
    const check = await supabase.auth.signInWithPassword({ email, password: f.current })
    if (check.error) { setBusy(false); return setMsg({ ok: false, text: 'Senha atual incorreta' }) }
    const { error } = await supabase.auth.updateUser({ password: f.next })
    setBusy(false)
    if (error) return setMsg({ ok: false, text: error.message.includes('weak') || error.message.includes('Password') ? `Senha recusada: ${error.message}` : error.message })
    setF({ current: '', next: '', confirm: '' })
    setMsg({ ok: true, text: 'Senha alterada. Use a nova senha no próximo acesso.' })
  }

  const type = show ? 'text' : 'password'
  return (
    <form className="card space-y-3" onSubmit={submit}>
      <h2 className="flex items-center gap-2 font-medium"><KeyRound size={16} /> Alterar senha</h2>
      <div><label className="label">Senha atual</label><input className="input" type={type} autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Nova senha</label><input className="input" type={type} autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></div>
        <div><label className="label">Confirmar nova senha</label><input className="input" type={type} autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></div>
      </div>
      <ul className="grid gap-0.5 text-xs sm:grid-cols-2">
        {rules.map((r) => <li key={r.text} className={r.ok ? 'text-green-700' : 'text-slate-500'}>{r.ok ? '✓' : '•'} {r.text}</li>)}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={busy}>{busy ? 'Alterando…' : 'Alterar senha'}</button>
        <button type="button" className="flex items-center gap-1 text-sm text-slate-600" onClick={() => setShow(!show)}>{show ? <EyeOff size={14} /> : <Eye size={14} />} {show ? 'ocultar' : 'mostrar'} senhas</button>
      </div>
      {msg && <p className={`rounded p-2 text-sm ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}
    </form>
  )
}
