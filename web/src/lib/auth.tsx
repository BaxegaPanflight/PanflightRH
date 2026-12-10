import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type AppRole = 'ti' | 'diretoria' | 'gestor' | 'rh' | 'funcionario'
export const ROLE_LABELS: Record<AppRole, string> = {
  ti: 'TI', diretoria: 'Diretoria', gestor: 'Gestor', rh: 'RH', funcionario: 'Funcionário',
}

type Profile = { id: string; full_name: string; email: string; employee_id: string | null; is_active: boolean }
type AuthState = {
  session: Session | null
  profile: Profile | null
  roles: AppRole[]
  loading: boolean
  hasRole: (...r: AppRole[]) => boolean
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [roles, setRoles] = useState<AppRole[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    let cancel = false
    async function load() {
      if (!session) { setProfile(null); setRoles([]); setLoading(false); return }
      setLoading(true)
      const uid = session.user.id
      const [p, r] = await Promise.all([
        supabase.from('profiles').select('id, full_name, email, employee_id, is_active').eq('id', uid).maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', uid),
      ])
      if (cancel) return
      setProfile(p.data ?? null)
      setRoles((r.data ?? []).map((x) => x.role as AppRole))
      setLoading(false)
    }
    load()
    return () => { cancel = true }
  }, [session])

  const value: AuthState = {
    session, profile, roles, loading,
    hasRole: (...r) => r.some((x) => roles.includes(x)),
    signOut: async () => { await supabase.auth.signOut() },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth fora do AuthProvider')
  return c
}
