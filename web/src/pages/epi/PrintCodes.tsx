import { useEffect, useMemo, useState } from 'react'
import { Printer } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { loadRefs, type Refs } from '../../lib/employees'
import { QrImg, empCode, epiCode } from '../../lib/codes'

type Emp = { id: string; full_name: string; registration_number: string | null; team_id: string | null; job_positions: { title: string } | null; companies: { name: string } | null }
type Item = { id: string; name: string; ca_number: string | null; barcode: string | null }

// Crachás (QR do colaborador) e etiquetas (QR do tipo de EPI) para imprimir
export default function PrintCodes() {
  const [mode, setMode] = useState<'badges' | 'labels'>('badges')
  const [emps, setEmps] = useState<Emp[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [team, setTeam] = useState('')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [copies, setCopies] = useState(1)

  useEffect(() => {
    loadRefs().then(setRefs)
    supabase.from('employees').select('id, full_name, registration_number, team_id, job_positions(title), companies(name)').neq('status', 'terminated').order('full_name')
      .then(({ data }) => setEmps((data ?? []) as unknown as Emp[]))
    supabase.from('epi_items').select('id, name, ca_number, barcode').eq('is_active', true).order('name').then(({ data }) => setItems(data ?? []))
  }, [])
  useEffect(() => setSel(new Set()), [mode])

  const list = useMemo(() => mode === 'badges'
    ? emps.filter((e) => (!team || e.team_id === team) && (!q || e.full_name.toLowerCase().includes(q.toLowerCase())))
    : items.filter((i) => !q || i.name.toLowerCase().includes(q.toLowerCase())), [mode, emps, items, team, q])
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const chosen = list.filter((x) => sel.has(x.id))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h1 className="text-2xl font-semibold">Crachás e etiquetas</h1>
        <button className="btn" disabled={!chosen.length} onClick={() => window.print()}><Printer size={16} /> Imprimir {chosen.length || ''}</button>
      </div>

      <div className="card space-y-2 print:hidden">
        <div className="flex flex-wrap gap-2">
          <button className={mode === 'badges' ? 'btn' : 'btn-secondary'} onClick={() => setMode('badges')}>Crachás de colaboradores</button>
          <button className={mode === 'labels' ? 'btn' : 'btn-secondary'} onClick={() => setMode('labels')}>Etiquetas de EPI</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input className="input flex-1" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
          {mode === 'badges' && <select className="input w-auto" value={team} onChange={(e) => setTeam(e.target.value)}><option value="">Todas as equipes</option>{refs.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
          {mode === 'labels' && <label className="flex items-center gap-1 text-sm">Cópias <input className="input w-16" type="number" min={1} max={50} value={copies} onChange={(e) => setCopies(Math.max(1, Math.min(50, +e.target.value || 1)))} /></label>}
          <button className="btn-secondary" onClick={() => setSel(new Set(list.map((x) => x.id)))}>Marcar todos</button>
          <button className="btn-secondary" onClick={() => setSel(new Set())}>Limpar</button>
        </div>
        <ul className="max-h-64 divide-y overflow-y-auto text-sm">
          {list.map((x) => (
            <li key={x.id}><label className="flex items-center gap-2 py-1"><input type="checkbox" checked={sel.has(x.id)} onChange={() => toggle(x.id)} />
              {'full_name' in x ? x.full_name : `${x.name}${x.ca_number ? ` · CA ${x.ca_number}` : ''}`}</label></li>
          ))}
        </ul>
        <p className="text-xs text-slate-500">O QR guarda só um código interno, sem dados pessoais. Na entrega de EPI, use "Ler código" ou um leitor USB.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 print:grid-cols-3 print:gap-2">
        {mode === 'badges' && (chosen as Emp[]).map((e) => (
          <div key={e.id} className="flex flex-col items-center gap-1 rounded border-2 border-slate-300 bg-white p-3 text-center break-inside-avoid">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">{e.companies?.name}</div>
            <QrImg value={empCode(e.id)} size={120} />
            <div className="font-semibold leading-tight">{e.full_name}</div>
            <div className="text-xs text-slate-600">{e.job_positions?.title ?? ''}{e.registration_number && ` · mat. ${e.registration_number}`}</div>
          </div>
        ))}
        {mode === 'labels' && (chosen as Item[]).flatMap((i) => Array.from({ length: copies }, (_, n) => (
          <div key={`${i.id}-${n}`} className="flex items-center gap-2 rounded border border-slate-300 bg-white p-2 break-inside-avoid">
            <QrImg value={epiCode(i.id)} size={72} />
            <div className="text-sm"><div className="font-semibold leading-tight">{i.name}</div>{i.ca_number && <div className="text-xs">CA {i.ca_number}</div>}</div>
          </div>
        )))}
      </div>
    </div>
  )
}
