import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/employees'
import { MOVEMENT_LABELS } from '../../lib/epi'

type Item = { id: string; name: string; ca_number: string | null; unit: string; min_stock: number; epi_stock: { quantity: number } | null }
type Mov = { id: string; movement_type: string; quantity: number; notes: string | null; created_at: string; epi_items: { name: string } | null; delivery_id: string | null }

export default function EpiStock() {
  const { hasRole } = useAuth()
  const canEdit = hasRole('ti', 'rh')
  const [items, setItems] = useState<Item[]>([])
  const [movs, setMovs] = useState<Mov[]>([])
  const [form, setForm] = useState({ item: '', mode: 'entry', qty: '', notes: '' })
  const [filter, setFilter] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function load() {
    const [i, m] = await Promise.all([
      supabase.from('epi_items').select('id, name, ca_number, unit, min_stock, epi_stock(quantity)').eq('is_active', true).order('name'),
      supabase.from('epi_stock_movements').select('id, movement_type, quantity, notes, created_at, delivery_id, epi_items(name)').order('created_at', { ascending: false }).limit(200),
    ])
    setItems((i.data ?? []) as unknown as Item[]); setMovs((m.data ?? []) as unknown as Mov[])
  }
  useEffect(() => { load() }, [])

  async function submit() {
    const qty = parseInt(form.qty)
    if (!form.item || isNaN(qty)) return setMsg({ ok: false, text: 'Selecione o EPI e informe a quantidade' })
    const { error } = form.mode === 'entry'
      ? await supabase.rpc('register_epi_stock_entry', { _epi_item_id: form.item, _quantity: qty, _notes: form.notes.trim() || null })
      : await supabase.rpc('register_epi_stock_adjustment', { _epi_item_id: form.item, _new_quantity: qty, _notes: form.notes.trim() })
    if (error) return setMsg({ ok: false, text: error.message })
    setMsg({ ok: true, text: form.mode === 'entry' ? 'Entrada registrada.' : 'Saldo ajustado.' })
    setForm({ ...form, qty: '', notes: '' }); load()
  }

  const low = items.filter((i) => (i.epi_stock?.quantity ?? 0) <= i.min_stock)
  const shownMovs = movs.filter((m) => !filter || m.epi_items?.name === items.find((i) => i.id === filter)?.name)

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Estoque de EPI</h1>
      {low.length > 0 && (
        <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <b>Abaixo do mínimo:</b> {low.map((i) => `${i.name} (${i.epi_stock?.quantity ?? 0}/${i.min_stock})`).join(' · ')}
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">EPI</th><th className="th">CA</th><th className="th">Saldo</th><th className="th">Mínimo</th></tr></thead>
          <tbody>
            {items.map((i) => {
              const q = i.epi_stock?.quantity ?? 0
              return <tr key={i.id}><td className="td">{i.name}</td><td className="td">{i.ca_number ?? '—'}</td>
                <td className={`td font-medium ${q <= i.min_stock ? 'text-red-700' : ''}`}>{q} {i.unit}</td><td className="td">{i.min_stock}</td></tr>
            })}
            {items.length === 0 && <tr><td className="td text-slate-500" colSpan={4}>Nenhum EPI ativo.</td></tr>}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <section className="card grid gap-2 md:grid-cols-6">
          <select className="input" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
            <option value="entry">Entrada</option><option value="adjustment">Ajuste de inventário</option>
          </select>
          <select className="input md:col-span-2" value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })}>
            <option value="">EPI…</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}{i.ca_number ? ` (CA ${i.ca_number})` : ''}</option>)}
          </select>
          <input className="input" inputMode="numeric" placeholder={form.mode === 'entry' ? 'Quantidade' : 'Saldo contado'} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
          <input className="input" placeholder={form.mode === 'entry' ? 'Nota fiscal / obs.' : 'Motivo *'} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <button className="btn" onClick={submit}>Registrar</button>
          {msg && <p className={`text-sm md:col-span-6 ${msg.ok ? 'text-green-700' : 'text-red-700'}`}>{msg.text}</p>}
        </section>
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Movimentações</h2>
          <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Todos os EPIs</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </div>
        <div className="card overflow-x-auto p-0">
          <table className="w-full">
            <thead><tr><th className="th">Data</th><th className="th">EPI</th><th className="th">Tipo</th><th className="th">Qtd.</th><th className="th">Obs.</th></tr></thead>
            <tbody>
              {shownMovs.map((m) => (
                <tr key={m.id}><td className="td">{fmtDate(m.created_at)}</td><td className="td">{m.epi_items?.name}</td><td className="td">{MOVEMENT_LABELS[m.movement_type]}</td>
                  <td className={`td font-medium ${m.quantity < 0 ? 'text-red-700' : 'text-green-700'}`}>{m.quantity > 0 ? '+' : ''}{m.quantity}</td><td className="td text-slate-600">{m.notes}</td></tr>
              ))}
              {shownMovs.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Sem movimentações.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">Últimas 200 movimentações. Movimentações não podem ser apagadas.</p>
      </section>
    </div>
  )
}
