import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Menu, X, LogOut } from 'lucide-react'
import { useAuth, ROLE_LABELS, type AppRole } from '../lib/auth'

type Item = { to: string; label: string; roles?: AppRole[] }
// Fase 0: só rotas já implementadas. Módulos das próximas fases entram aqui.
const NAV: Item[] = [
  { to: '/dashboard', label: 'Início' },
  { to: '/my-profile', label: 'Meu perfil' },
  { to: '/employees', label: 'Colaboradores', roles: ['ti', 'diretoria', 'rh', 'gestor'] },
  { to: '/my-trainings', label: 'Meus treinamentos' },
  { to: '/trainings/team', label: 'Treinamentos da equipe', roles: ['gestor'] },
  { to: '/trainings/assignments', label: 'Atribuições', roles: ['ti', 'rh', 'diretoria'] },
  { to: '/trainings/courses', label: 'Cursos', roles: ['ti', 'rh'] },
  { to: '/trainings/learning-paths', label: 'Trilhas', roles: ['ti', 'rh'] },
  { to: '/my-epis', label: 'Meus EPIs' },
  { to: '/reports/executive', label: 'Painel executivo', roles: ['ti', 'diretoria', 'rh'] },
  { to: '/turnover', label: 'Risco de turnover', roles: ['ti', 'diretoria', 'rh', 'gestor'] },
  { to: '/epi/deliveries', label: 'Entregas de EPI', roles: ['ti', 'rh', 'diretoria'] },
  { to: '/epi/expirations', label: 'Vencimentos de EPI', roles: ['ti', 'rh', 'diretoria', 'gestor'] },
  { to: '/epi/stock', label: 'Estoque de EPI', roles: ['ti', 'rh', 'diretoria'] },
  { to: '/epi/items', label: 'Tipos de EPI', roles: ['ti', 'rh'] },
  { to: '/epi/codes', label: 'Crachás e etiquetas', roles: ['ti', 'rh'] },
  { to: '/recruitment/job-openings', label: 'Recrutamento', roles: ['ti', 'diretoria', 'rh'] },
  { to: '/termination-reasons', label: 'Motivos de desligamento', roles: ['ti', 'rh'] },
  { to: '/admin/users', label: 'Usuários', roles: ['ti'] },
  { to: '/admin/org-structure', label: 'Estrutura', roles: ['ti'] },
  { to: '/admin/job-positions', label: 'Cargos', roles: ['ti'] },
  { to: '/admin/data-imports', label: 'Importação de dados', roles: ['ti'] },
  { to: '/admin/settings', label: 'Configurações', roles: ['ti'] },
  { to: '/admin/audit-logs', label: 'Auditoria', roles: ['ti', 'diretoria'] },
]

export default function Layout() {
  const { profile, roles, hasRole, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const items = NAV.filter((i) => !i.roles || hasRole(...i.roles))

  const nav = (
    <nav className="flex flex-col gap-1 p-3">
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} onClick={() => setOpen(false)}
          className={({ isActive }) => `rounded-md px-3 py-2 text-sm ${isActive ? 'bg-blue-50 font-medium text-blue-700' : 'text-slate-700 hover:bg-slate-100'}`}>
          {i.label}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="min-h-screen md:flex">
      <header className="flex items-center justify-between border-b bg-white px-4 py-3 md:hidden print:hidden">
        <span className="font-semibold">Panflight RH</span>
        <button onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
      </header>
      {open && <div className="border-b bg-white md:hidden">{nav}</div>}
      <aside className="hidden w-60 shrink-0 flex-col border-r bg-white md:flex print:!hidden">
        <div className="px-6 py-4 font-semibold">Panflight RH</div>
        <div className="flex-1">{nav}</div>
        <div className="border-t p-4 text-sm">
          <div className="font-medium">{profile?.full_name}</div>
          <div className="text-slate-500">{roles.map((r) => ROLE_LABELS[r]).join(', ') || 'Sem perfil'}</div>
          <button onClick={signOut} className="mt-2 flex items-center gap-1 text-slate-600 hover:text-red-600"><LogOut size={14} /> Sair</button>
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8 print:p-0">
        <Outlet />
        <button onClick={signOut} className="btn-secondary mt-8 md:hidden print:hidden"><LogOut size={14} /> Sair</button>
      </main>
    </div>
  )
}
