import { useAuth } from '../lib/auth'

export default function Dashboard() {
  const { profile, hasRole } = useAuth()
  const view = hasRole('ti', 'diretoria') ? 'executivo' : hasRole('rh') ? 'operação' : hasRole('gestor') ? 'equipe' : 'meus pendentes'
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Olá, {profile?.full_name?.split(' ')[0] ?? 'bem-vindo'}</h1>
      <div className="card text-slate-600">Painel {view}. Os indicadores serão adicionados nas próximas fases.</div>
    </div>
  )
}
