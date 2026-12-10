import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

// Duas etapas: pedir o e-mail de redefinição; ao voltar pelo link (evento PASSWORD_RECOVERY), definir nova senha.
export default function ResetPassword() {
  const nav = useNavigate()
  const [recovery, setRecovery] = useState(false)
  const [email, setEmail] = useState('')
  const [pwd, setPwd] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (location.hash.includes('type=recovery')) setRecovery(true)
    const { data } = supabase.auth.onAuthStateChange((e) => { if (e === 'PASSWORD_RECOVERY') setRecovery(true) })
    return () => data.subscription.unsubscribe()
  }, [])

  async function request(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` })
    setMsg(error ? { ok: false, text: 'Não foi possível enviar o e-mail.' } : { ok: true, text: 'Se o e-mail existir, você receberá as instruções.' })
  }
  async function update(e: FormEvent) {
    e.preventDefault()
    if (pwd.length < 8) return setMsg({ ok: false, text: 'A senha deve ter pelo menos 8 caracteres.' })
    const { error } = await supabase.auth.updateUser({ password: pwd })
    if (error) setMsg({ ok: false, text: error.message })
    else nav('/dashboard')
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={recovery ? update : request} className="card w-full max-w-sm space-y-4">
        <h1 className="text-xl font-semibold">{recovery ? 'Definir nova senha' : 'Redefinir senha'}</h1>
        {recovery ? (
          <div><label className="label">Nova senha</label><input className="input" type="password" required value={pwd} onChange={(e) => setPwd(e.target.value)} /></div>
        ) : (
          <div><label className="label">E-mail</label><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        )}
        {msg && <p className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.text}</p>}
        <button className="btn w-full">{recovery ? 'Salvar senha' : 'Enviar e-mail'}</button>
        <Link to="/login" className="block text-center text-sm text-blue-600 hover:underline">Voltar ao login</Link>
      </form>
    </div>
  )
}
