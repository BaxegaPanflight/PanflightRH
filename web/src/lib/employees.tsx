import { supabase } from './supabase'

export const STATUS_LABELS: Record<string, string> = {
  active: 'Ativo', on_leave: 'Afastado', terminated: 'Desligado', pending_setup: 'Cadastro pendente',
}
export const STATUS_COLORS: Record<string, string> = {
  active: 'bg-green-100 text-green-800', on_leave: 'bg-amber-100 text-amber-800',
  terminated: 'bg-slate-200 text-slate-700', pending_setup: 'bg-orange-100 text-orange-800',
}
export const EVENT_LABELS: Record<string, string> = {
  hire: 'Admissão', promotion: 'Mudança de cargo', transfer: 'Transferência', salary_change: 'Alteração salarial',
  leave: 'Afastamento', return: 'Retorno', termination: 'Desligamento',
}

export type Company = { id: string; name: string }
export type Dept = { id: string; company_id: string; name: string }
export type Team = { id: string; department_id: string; name: string }
export type Position = { id: string; company_id: string; title: string }
export type Refs = { companies: Company[]; depts: Dept[]; teams: Team[]; positions: Position[] }

export async function loadRefs(): Promise<Refs> {
  const [c, d, t, p] = await Promise.all([
    supabase.from('companies').select('id, name').order('name'),
    supabase.from('departments').select('id, company_id, name').order('name'),
    supabase.from('teams').select('id, department_id, name').order('name'),
    supabase.from('job_positions').select('id, company_id, title').order('title'),
  ])
  return { companies: c.data ?? [], depts: d.data ?? [], teams: t.data ?? [], positions: p.data ?? [] }
}

export const teamLabel = (refs: Refs, teamId: string | null) => {
  const t = refs.teams.find((x) => x.id === teamId)
  if (!t) return '—'
  const d = refs.depts.find((x) => x.id === t.department_id)
  return d ? `${d.name} / ${t.name}` : t.name
}

export const fmtDate = (d: string | null | undefined) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—')
export const fmtMoney = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const fmtCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')

export function tenure(hire: string, end?: string | null) {
  const a = new Date(hire + 'T00:00:00'), b = end ? new Date(end + 'T00:00:00') : new Date()
  let months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth()
  if (b.getDate() < a.getDate()) months--
  if (months < 0) return '—'
  const y = Math.floor(months / 12), m = months % 12
  return [y && `${y} ano${y > 1 ? 's' : ''}`, m && `${m} ${m > 1 ? 'meses' : 'mês'}`].filter(Boolean).join(' e ') || 'menos de 1 mês'
}

export function validCpf(raw: string) {
  const c = raw.replace(/\D/g, '')
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false
  for (const t of [9, 10]) {
    let s = 0
    for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i)
    if (((s * 10) % 11) % 10 !== +c[t]) return false
  }
  return true
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs ${STATUS_COLORS[status] ?? ''}`}>{STATUS_LABELS[status] ?? status}</span>
}
