import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { today } from '../../lib/epi'
import { ScanButton, resolveCode } from '../../lib/codes'

type Emp = { id: string; full_name: string; cpf: string; registration_number: string | null }
type Item = { id: string; name: string; ca_number: string | null; unit: string; replacement_days: number; epi_stock: { quantity: number } | null }
type Line = { item: string; qty: string }

export default function NewDelivery() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [emps, setEmps] = useState<Emp[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [q, setQ] = useState('')
  const [emp, setEmp] = useState(params.get('employee') ?? '')
  const [date, setDate] = useState(today())
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<Line[]>([{ item: '', qty: '1' }])
  const [errs, setErrs] = useState<string[]>([])
  const [scanMsg, setScanMsg] = useState('')
  const [gun, setGun] = useState('')

  // QR do crachá, QR da etiqueta, código de barras, CA, matrícula ou CPF
  async function onScan(code: string) {
    setScanMsg('')
    const r = await resolveCode(code)
    if (!r) return setScanMsg(`Código não reconhecido: ${code}`)
    if (r.kind === 'employee') {
      if (!emps.some((e) => e.id === r.id)) return setScanMsg('Colaborador não encontrado ou desligado')
      setEmp(r.id); setQ('')
    } else {
      const it = items.find((i) => i.id === r.id)
      if (!it) return setScanMsg('EPI inativo ou não encontrado')
      if ((it.epi_stock?.quantity ?? 0) === 0) return setScanMsg(`${it.name}: sem saldo em estoque`)
      setLines((ls) => {
        const i = ls.findIndex((l) => l.item === r.id)
        if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: String((parseInt(l.qty) || 0) + 1) } : l))
        const empty = ls.findIndex((l) => !l.item)
        return empty >= 0 ? ls.map((l, j) => (j === empty ? { item: r.id, qty: '1' } : l)) : [...ls, { item: r.id, qty: '1' }]
      })
      setScanMsg(`${it.name} adicionado`)
    }
  }
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.from('employees').select('id, full_name, cpf, registration_number').neq('status', 'terminated').order('full_name').then(({ data }) => setEmps(data ?? []))
    supabase.from('epi_items').select('id, name, ca_number, unit, replacement_days, epi_stock(quantity)').eq('is_active', true).order('name').then(({ data }) => setItems((data ?? []) as unknown as Item[]))
  }, [])

  const digits = q.replace(/\D/g, '')
  const matches = q.trim().length >= 2 ? emps.filter((e) => e.full_name.toLowerCase().includes(q.toLowerCase()) || (digits.length >= 3 && e.cpf.includes(digits)) || e.registration_number === q.trim()).slice(0, 8) : []
  const selected = emps.find((e) => e.id === emp)

  async function submit() {
    const valid = lines.filter((l) => l.item)
    const e: string[] = []
    if (!emp) e.push('Selecione o colaborador')
    if (valid.length === 0) e.push('Inclua ao menos um EPI')
    for (const l of valid) {
      const it = items.find((i) => i.id === l.item)!
      const n = parseInt(l.qty)
      if (!n || n <= 0) e.push(`${it.name}: quantidade inválida`)
      else if (n > (it.epi_stock?.quantity ?? 0)) e.push(`${it.name}: saldo insuficiente (${it.epi_stock?.quantity ?? 0})`)
    }
    if (e.length) return setErrs(e)
    setBusy(true); setErrs([])
    const fails: string[] = []
    for (const l of valid) {
      const { error } = await supabase.rpc('register_epi_delivery', {
        _employee_id: emp, _epi_item_id: l.item, _quantity: parseInt(l.qty), _delivered_at: date, _notes: notes.trim() || null,
      })
      if (error) fails.push(`${items.find((i) => i.id === l.item)?.name}: ${error.message}`)
    }
    setBusy(false)
    if (fails.length) return setErrs([...fails, 'Os demais itens foram registrados.'])
    nav(`/epi/employee/${emp}`)
  }

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Registrar entrega de EPI</h1>
      <section className="card flex flex-wrap items-center gap-2">
        <ScanButton onCode={onScan} label="Ler crachá ou etiqueta" />
        <input className="input flex-1" placeholder="ou leitor USB: bipe o código aqui" value={gun} onChange={(e) => setGun(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && gun.trim()) { e.preventDefault(); onScan(gun); setGun("") } }} />
        {scanMsg && <p className="w-full text-sm text-slate-700">{scanMsg}</p>}
      </section>
      {errs.length > 0 && <ul className="rounded bg-red-50 p-2 text-sm text-red-700">{errs.map((x, i) => <li key={i}>{x}</li>)}</ul>}

      <section className="card space-y-2">
        <label className="label">Colaborador *</label>
        {selected ? (
          <div className="flex items-center justify-between rounded border bg-slate-50 p-2 text-sm">
            <span><b>{selected.full_name}</b> · CPF {selected.cpf}</span>
            <span className="flex gap-3"><Link to={`/epi/employee/${selected.id}`} className="text-blue-700">ficha de EPI</Link><button className="text-slate-600" onClick={() => setEmp('')}>trocar</button></span>
          </div>
        ) : (
          <>
            <input className="input" placeholder="Nome, CPF ou matrícula" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            <ul className="divide-y text-sm">{matches.map((m) => <li key={m.id}><button className="w-full py-1 text-left hover:bg-slate-50" onClick={() => { setEmp(m.id); setQ('') }}>{m.full_name} <span className="text-slate-500">· {m.cpf}</span></button></li>)}</ul>
          </>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="font-medium">Itens</h2>
        {lines.map((l, i) => {
          const it = items.find((x) => x.id === l.item)
          return (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <select className="input flex-1" value={l.item} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, item: e.target.value } : x)))}>
                <option value="">EPI…</option>
                {items.map((x) => <option key={x.id} value={x.id} disabled={(x.epi_stock?.quantity ?? 0) === 0}>{x.name}{x.ca_number ? ` · CA ${x.ca_number}` : ''} · saldo {x.epi_stock?.quantity ?? 0}</option>)}
              </select>
              <input className="input w-20" inputMode="numeric" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
              {it && <span className="text-xs text-slate-500">troca em {it.replacement_days} d</span>}
              <button aria-label="Remover" className="text-red-600" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [{ item: '', qty: '1' }])}><Trash2 size={16} /></button>
            </div>
          )
        })}
        <button className="text-sm text-blue-700" onClick={() => setLines([...lines, { item: '', qty: '1' }])}><Plus size={14} className="inline" /> outro EPI</button>
      </section>

      <section className="card grid gap-2 md:grid-cols-3">
        <div><label className="label">Data da entrega</label><input type="date" className="input" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="md:col-span-2"><label className="label">Observações</label><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <p className="text-xs text-slate-500 md:col-span-3">A entrega baixa o estoque e calcula o vencimento pelo prazo de troca do EPI. Depois, imprima a ficha para assinatura.</p>
      </section>
      <button className="btn" disabled={busy} onClick={submit}>{busy ? 'Registrando…' : 'Registrar entrega'}</button>
    </div>
  )
}
