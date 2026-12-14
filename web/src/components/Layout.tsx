import { useEffect, useState, type ComponentType } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Menu, X, LogOut, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight,
  Home, User, FolderOpen, Briefcase, GraduationCap, HardHat, BarChart3, Settings,
} from 'lucide-react'
import { useAuth, ROLE_LABELS, type AppRole } from '../lib/auth'
import { ThemeButton } from '../lib/theme'

type Item = { to: string; label: string; roles?: AppRole[]; end?: boolean }
type Group = { key: string; label: string; icon: ComponentType<{ size?: number }>; items: Item[]; to?: string }

const ALL: AppRole[] = ['ti', 'diretoria', 'rh', 'gestor', 'funcionario']

// Menu agrupado por módulo. Cada perfil só vê os grupos/itens a que tem acesso (as rotas também checam).
const GROUPS: Group[] = [
  { key: 'home', label: 'Início', icon: Home, to: '/dashboard', items: [{ to: '/dashboard', label: 'Início', roles: ALL }] },
  {
    key: 'me', label: 'Meu espaço', icon: User, items: [
      { to: '/my-profile', label: 'Meu perfil' },
      { to: '/my-trainings', label: 'Meus treinamentos' },
      { to: '/my-certificates', label: 'Meus certificados' },
      { to: '/my-epis', label: 'Meus EPIs' },
    ],
  },
  {
    key: 'cad', label: 'Cadastros', icon: FolderOpen, items: [
      { to: '/employees', label: 'Colaboradores', roles: ['ti', 'diretoria', 'rh', 'gestor'] },
      { to: '/admin/org-structure', label: 'Estrutura', roles: ['ti', 'rh'] },
      { to: '/admin/job-positions', label: 'Cargos', roles: ['ti', 'rh'] },
      { to: '/termination-reasons', label: 'Motivos de desligamento', roles: ['ti', 'rh'] },
    ],
  },
  {
    key: 'rec', label: 'Recrutamento', icon: Briefcase, items: [
      { to: '/recruitment/job-openings', label: 'Vagas', roles: ['ti', 'diretoria', 'rh'], end: true },
      { to: '/recruitment/job-openings/new', label: 'Nova vaga', roles: ['ti', 'rh'] },
    ],
  },
  {
    key: 'tr', label: 'Treinamentos', icon: GraduationCap, items: [
      { to: '/trainings/assignments', label: 'Atribuições', roles: ['ti', 'rh', 'diretoria'] },
      { to: '/trainings/team', label: 'Treinamentos da equipe', roles: ['gestor'] },
      { to: '/trainings/courses', label: 'Cursos', roles: ['ti', 'rh'] },
      { to: '/trainings/learning-paths', label: 'Trilhas', roles: ['ti', 'rh'] },
    ],
  },
  {
    key: 'epi', label: 'EPI', icon: HardHat, items: [
      { to: '/epi/deliveries/new', label: 'Registrar entrega', roles: ['ti', 'rh'] },
      { to: '/epi/deliveries', label: 'Entregas', roles: ['ti', 'rh', 'diretoria'], end: true },
      { to: '/epi/expirations', label: 'Vencimentos', roles: ['ti', 'rh', 'diretoria', 'gestor'] },
      { to: '/epi/stock', label: 'Estoque', roles: ['ti', 'rh', 'diretoria'] },
      { to: '/epi/items', label: 'Tipos de EPI', roles: ['ti', 'rh'] },
      { to: '/epi/codes', label: 'Crachás e etiquetas', roles: ['ti', 'rh'] },
    ],
  },
  {
    key: 'ind', label: 'Indicadores', icon: BarChart3, items: [
      { to: '/reports/executive', label: 'Painel executivo', roles: ['ti', 'diretoria', 'rh'] },
      { to: '/turnover', label: 'Risco de turnover', roles: ['ti', 'diretoria', 'rh', 'gestor'] },
    ],
  },
  {
    key: 'adm', label: 'Administração', icon: Settings, items: [
      { to: '/admin/users', label: 'Usuários', roles: ['ti'] },
      { to: '/admin/data-imports', label: 'Importação de dados', roles: ['ti'] },
      { to: '/admin/settings', label: 'Configurações', roles: ['ti'] },
      { to: '/admin/audit-logs', label: 'Auditoria', roles: ['ti', 'diretoria'] },
    ],
  },
]

const stored = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') as T } catch { return fallback } }

export default function Layout() {
  const { profile, roles, hasRole, signOut } = useAuth()
  const { pathname } = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => stored('nav.collapsed', false))
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => stored('nav.groups', {}))

  const groups = GROUPS
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || hasRole(...i.roles)) }))
    .filter((g) => g.items.length > 0)
  const activeGroup = groups.find((g) => g.items.some((i) => pathname === i.to || pathname.startsWith(i.to + '/')))?.key

  useEffect(() => localStorage.setItem('nav.collapsed', JSON.stringify(collapsed)), [collapsed])
  useEffect(() => localStorage.setItem('nav.groups', JSON.stringify(openGroups)), [openGroups])
  // O grupo da página atual abre sozinho
  useEffect(() => { if (activeGroup && openGroups[activeGroup] === undefined) setOpenGroups((o) => ({ ...o, [activeGroup]: true })) }, [activeGroup])

  const toggle = (k: string) => setOpenGroups((o) => ({ ...o, [k]: !(o[k] ?? k === activeGroup) }))
  const isOpen = (k: string) => openGroups[k] ?? k === activeGroup

  const linkCls = (sub: boolean) => ({ isActive }: { isActive: boolean }) =>
    `block rounded-md py-1.5 text-sm ${sub ? 'pl-9 pr-3' : 'px-3'} ${isActive ? 'bg-blue-50 font-medium text-blue-700' : 'text-slate-700 hover:bg-slate-100'}`

  const nav = (
    <nav className="flex flex-col gap-0.5 p-3">
      {groups.map((g) => {
        const Icon = g.icon
        if (g.to) return (
          <NavLink key={g.key} to={g.to} onClick={() => setMobileOpen(false)} className={({ isActive }) => `flex items-center gap-2 rounded-md px-3 py-2 text-sm ${isActive ? 'bg-blue-50 font-medium text-blue-700' : 'text-slate-700 hover:bg-slate-100'}`}>
            <Icon size={16} /> {g.label}
          </NavLink>
        )
        return (
          <div key={g.key}>
            <button onClick={() => toggle(g.key)} aria-expanded={isOpen(g.key)}
              className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 ${g.key === activeGroup ? 'font-medium text-slate-900' : 'text-slate-700'}`}>
              <Icon size={16} /> <span className="flex-1">{g.label}</span>
              {isOpen(g.key) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {isOpen(g.key) && g.items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.end} onClick={() => setMobileOpen(false)} className={linkCls(true)}>{i.label}</NavLink>
            ))}
          </div>
        )
      })}
    </nav>
  )

  // Menu recolhido: só ícones; clicar num grupo expande o menu já com ele aberto
  const railNav = (
    <nav className="flex flex-col items-center gap-1 py-2">
      {groups.map((g) => {
        const Icon = g.icon
        const cls = `rounded-md p-2 ${g.key === activeGroup ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`
        return g.to
          ? <NavLink key={g.key} to={g.to} title={g.label} className={cls}><Icon size={18} /></NavLink>
          : <button key={g.key} title={g.label} className={cls} onClick={() => { setCollapsed(false); setOpenGroups((o) => ({ ...o, [g.key]: true })) }}><Icon size={18} /></button>
      })}
    </nav>
  )

  return (
    <div className="min-h-screen md:flex">
      <header className="flex items-center justify-between border-b bg-white px-4 py-3 md:hidden print:hidden">
        <span className="font-semibold">Panflight RH</span>
        <span className="flex items-center gap-2"><ThemeButton compact /><button onClick={() => setMobileOpen(!mobileOpen)} aria-label="Menu">{mobileOpen ? <X /> : <Menu />}</button></span>
      </header>
      {mobileOpen && <div className="border-b bg-white md:hidden">{nav}</div>}

      <aside className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-white transition-[width] md:flex print:!hidden ${collapsed ? 'w-14' : 'w-64'}`}>
        <div className={`flex items-center border-b py-3 ${collapsed ? 'justify-center' : 'justify-between px-4'}`}>
          {!collapsed && <span className="font-semibold">Panflight RH</span>}
          <button onClick={() => setCollapsed(!collapsed)} className="rounded p-1 text-slate-500 hover:bg-slate-100"
            title={collapsed ? 'Mostrar menu' : 'Ocultar menu'} aria-label={collapsed ? 'Mostrar menu' : 'Ocultar menu'}>
            {collapsed ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">{collapsed ? railNav : nav}</div>
        {collapsed ? (
          <div className="mb-3 flex flex-col items-center gap-1">
          <ThemeButton compact />
          <button onClick={signOut} title="Sair" className="rounded p-2 text-slate-600 hover:bg-slate-100 hover:text-red-600"><LogOut size={18} /></button>
          </div>
        ) : (
          <div className="border-t p-4 text-sm">
            <div className="font-medium">{profile?.full_name}</div>
            <div className="text-slate-500">{roles.map((r) => ROLE_LABELS[r]).join(', ') || 'Sem perfil'}</div>
            <div className="mt-2 flex items-center justify-between">
              <button onClick={signOut} className="flex items-center gap-1 text-slate-600 hover:text-red-600"><LogOut size={14} /> Sair</button>
              <ThemeButton />
            </div>
          </div>
        )}
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8 print:p-0">
        <Outlet />
        <button onClick={signOut} className="btn-secondary mt-8 md:hidden print:hidden"><LogOut size={14} /> Sair</button>
      </main>
    </div>
  )
}
