import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/employees'
import { daysUntil } from '../../lib/epi'

type Item = {
  id: string; name: string; ca_number: string | null; ca_expiration: string | null; category: string | null
  replacement_days: number; barcode: string | null; unit: string; min_stock: number; is_active: boolean; epi_stock: { quantity: number } | null
}
const EMPTY = { name: '', ca_number: '', ca_expiration: '', category: '', replacement_days: '', unit: 'un', min_stock: '0', barcode: '' }

export default function EpiItems() {
  const [list, setList] = useState<Item[]>([])
  const [form, setForm] = useState(EMPTY)
  const [editing, setEditing] = useState<string | null>(null)
  const [showInactive, setShowInactive] = useState(false)
  const [err, setErr] = useState('')

  const load = () => supabase.from('epi_items').select('*, epi_stock(quantity)').order('name').then(({ data }) => setList((data ?? []) as unknown as Item[]))
  useEffect(() => { load() }, [])

  async function save() {
    const days = parseInt(form.replacement_days)
    if (!form.name.trim()) return setErr('Informe o nome')
    if (!days || days <= 0) return setErr('Prazo de troca é obrigatório e deve ser maior que zero')
    const row = {
      name: form.name.trim(), ca_number: form.ca_number.trim() || null, ca_expiration: form.ca_expiration || null, barcode: form.barcode.trim() || null,
      category: form.category.trim() || null, replacement_days: days, unit: form.unit.trim() || 'un', min_stock: parseInt(form.min_stock) || 0,
    }
    const { error } = editing ? await supabase.from('epi_items').update(row).eq('id', editing) : await supabase.from('epi_items').insert(row)
    if (error) return setErr(error.message)
    setErr(''); setForm(EMPTY); setEditing(null); load()
  }
  function edit(i: Item) {
    setEditing(i.id)
    setForm({ name: i.name, ca_number: i.ca_number ?? '', ca_expiration: i.ca_expiration ?? '', category: i.category ?? '', replacement_days: String(i.replacement_days), unit: i.unit, min_stock: String(i.min_stock), barcode: i.barcode ?? '' })
    window.scrollTo(0, document.body.scrollHeight)
  }
  async function toggle(i: Item) {
    const { error } = await supabase.from('epi_items').update({ is_active: !i.is_active }).eq('id', i.id)
    if (error) setErr(error.message); else load()
  }

  const shown = list.filter((i) => showInactive || i.is_active)
  const f = (k: keyof typeof EMPTY, label: string, props: Record<string, unknown> = {}) => (
    <div><label className="label">{label}</label><input className="input" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} /></div>
  )

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Tipos de EPI</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Mostrar inativos</label>
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">EPI</th><th className="th">CA</th><th className="th">Validade do CA</th><th className="th">Troca a cada</th><th className="th">Saldo</th><th className="th"></th></tr></thead>
          <tbody>
            {shown.map((i) => {
              const caDays = i.ca_expiration ? daysUntil(i.ca_expiration) : null
              const low = (i.epi_stock?.quantity ?? 0) <= i.min_stock
              return (
                <tr key={i.id} className={i.is_active ? '' : 'opacity-50'}>
                  <td className="td font-medium">{i.name}{i.category && <div className="text-xs font-normal text-slate-500">{i.category}</div>}</td>
                  <td className="td">{i.ca_number ?? '—'}</td>
                  <td className={`td ${caDays !== null && caDays < 0 ? 'text-red-700' : caDays !== null && caDays <= 60 ? 'text-amber-700' : ''}`}>
                    {fmtDate(i.ca_expiration)}{caDays !== null && caDays < 0 && ' (vencido)'}</td>
                  <td className="td">{i.replacement_days} dias</td>
                  <td className={`td ${low ? 'font-medium text-red-700' : ''}`}>{i.epi_stock?.quantity ?? 0} {i.unit}{low && ' ⚠'}</td>
                  <td className="td whitespace-nowrap text-xs">
                    <button className="mr-2 text-blue-700" onClick={() => edit(i)}>editar</button>
                    <button className="text-slate-600" onClick={() => toggle(i)}>{i.is_active ? 'desativar' : 'reativar'}</button>
                  </td>
                </tr>
              )
            })}
            {shown.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>Nenhum EPI cadastrado.</td></tr>}
          </tbody>
        </table>
      </div>

      <section className="card grid gap-3 md:grid-cols-4">
        <h2 className="font-medium md:col-span-4">{editing ? 'Editar EPI' : 'Novo EPI'}</h2>
        <div className="md:col-span-2">{f('name', 'Nome *')}</div>
        {f('category', 'Categoria', { placeholder: 'Ex.: proteção das mãos' })}
        {f('ca_number', 'Número do CA')}
        {f('ca_expiration', 'Validade do CA', { type: 'date' })}
        {f('replacement_days', 'Prazo de troca (dias) *', { inputMode: 'numeric' })}
        {f('unit', 'Unidade')}
        {f('min_stock', 'Estoque mínimo', { inputMode: 'numeric' })}
        {f('barcode', 'Código de barras do fabricante', { placeholder: 'opcional (EAN)' })}
        <p className="text-xs text-slate-500 md:col-span-4">O prazo de troca define o vencimento de cada entrega. O saldo muda só por entradas, entregas e ajustes em Estoque.</p>
        <div className="flex gap-2 md:col-span-4">
          <button className="btn" onClick={save}>{editing ? 'Salvar' : 'Cadastrar'}</button>
          {editing && <button className="btn-secondary" onClick={() => { setEditing(null); setForm(EMPTY) }}>Cancelar</button>}
        </div>
      </section>
    </div>
  )
}
