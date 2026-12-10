import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth, type AppRole } from '../lib/auth'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, profile, loading } = useAuth()
  if (loading) return <div className="p-8 text-slate-500">Carregando…</div>
  if (!session) return <Navigate to="/login" replace />
  if (profile && !profile.is_active) return <div className="p-8">Seu acesso está desativado. Procure a TI.</div>
  return <>{children}</>
}

// Só esconde a tela; a segurança real é o RLS no banco.
export function RequireRole({ roles, children }: { roles: AppRole[]; children: ReactNode }) {
  const { hasRole } = useAuth()
  if (!hasRole(...roles)) return <div className="card">Você não tem permissão para acessar esta página.</div>
  return <>{children}</>
}
