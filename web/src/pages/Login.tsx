import { useState, type FormEvent } from 'react'
import { Navigate, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export default function Login() {
  const { session } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'password' | 'magic'>('password')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  if (session) return <Navigate to="/dashboard" replace />

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null)
    if (mode === 'password') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMsg({ ok: false, text: 'E-mail ou senha inválidos.' })
    } else {
      const { error } = await supabase.auth.signInWithOtp({
        email, options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/dashboard` },
      })
      setMsg(error ? { ok: false, text: 'Não foi possível enviar o link.' } : { ok: true, text: 'Link de acesso enviado para seu e-mail.' })
    }
    setBusy(false)
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <h1 className="text-xl font-semibold">Plataforma de RH, Treinamento e EPI</h1>
        <div className="flex gap-2 text-sm">
          <button type="button" className={mode === 'password' ? 'btn' : 'btn-secondary'} onClick={() => setMode('password')}>Senha</button>
          <button type="button" className={mode === 'magic' ? 'btn' : 'btn-secondary'} onClick={() => setMode('magic')}>Link mágico</button>
        </div>
        <div>
          <label className="label">E-mail</label>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {mode === 'password' && (
          <div>
            <label className="label">Senha</label>
            <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        )}
        {msg && <p className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.text}</p>}
        <button className="btn w-full" disabled={busy}>{mode === 'password' ? 'Entrar' : 'Enviar link'}</button>
        <Link to="/reset-password" className="block text-center text-sm text-blue-600 hover:underline">Esqueci minha senha</Link>
      </form>
    </div>
  )
}
