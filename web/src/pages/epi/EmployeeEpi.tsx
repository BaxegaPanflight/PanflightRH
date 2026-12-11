import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PenLine, Printer } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate, fmtCpf } from '../../lib/employees'
import { ExpiryBadge, CORRECTABLE_FIELDS, today } from '../../lib/epi'
import { SignTermDialog, SignedTerms } from './EpiSignature'

type D = {
  id: string; quantity: number; delivered_at: string; expires_at: string; status: string; paper_receipt_signed: boolean; signature_id: string | null; notes: string | null
  epi_items: { name: string; ca_number: string | null } | null
}
type Corr = { id: string; delivery_id: string; field_name: string; old_value: string | null; new_value: string | null; reason: string; created_at: string }
type Emp = { full_name: string; cpf: string; registration_number: string | null; hire_date: string | null; companies: { name: string; cnpj: string | null } | null; job_positions: { title: string } | null }

// Ficha de EPI (RF-32/33/34). Sem employeeId = a do próprio usuário (/my-epis).
export default function EmployeeEpi() {
  const params = useParams()
  const { profile, hasRole } = useAuth()
  const empId = params.employeeId ?? profile?.employee_id ?? null
  const canEdit = hasRole('ti', 'rh')
  const [emp, setEmp] = useState<Emp | null>(null)
  const [list, setList] = useState<D[]>([])
  const [corrs, setCorrs] = useState<Corr[]>([])
  const [action, setAction] = useState<{ id: string; kind: 'correct' | 'replace' | 'return' } | null>(null)
  const [form, setForm] = useState({ field: 'quantity', value: '', reason: '', qty: '', date: today(), back: true })
  const [err, setErr] = useState('')
  const [onlyActive, setOnlyActive] = useState(false)
  const [signing, setSigning] = useState(false)
  const [sigReload, setSigReload] = useState(0)

  async function load() {
    if (!empId) return
    const [e, d] = await Promise.all([
      supabase.from('employees').select('full_name, cpf, registration_number, hire_date, companies(name, cnpj), job_positions(title)').eq('id', empId).maybeSingle(),
      supabase.from('epi_deliveries').select('id, quantity, delivered_at, expires_at, status, paper_receipt_signed, signature_id, notes, epi_items(name, ca_number)').eq('employee_id', empId).order('delivered_at', { ascending: false }),
    ])
    setEmp(e.data as unknown as Emp); const ds = (d.data ?? []) as unknown as D[]; setList(ds)
    if (ds.length) {
      const { data } = await supabase.from('epi_delivery_corrections').select('*').in('delivery_id', ds.map((x) => x.id)).order('created_at', { ascending: false })
      setCorrs(data ?? [])
    } else setCorrs([])
  }
  useEffect(() => { load() }, [empId])

  async function run() {
    if (!action) return
    setErr('')
    const { error } = action.kind === 'correct'
      ? await supabase.rpc('correct_epi_delivery', { _delivery_id: action.id, _field_name: form.field, _new_value: form.value, _reason: form.reason })
      : action.kind === 'replace'
        ? await supabase.rpc('register_epi_replacement', { _old_delivery_id: action.id, _quantity: form.qty ? parseInt(form.qty) : null, _delivered_at: form.date })
        : await supabase.rpc('register_epi_return', { _delivery_id: action.id, _back_to_stock: form.back, _notes: form.reason || null })
    if (error) return setErr(error.message)
    setAction(null); load()
  }
  async function markSigned() {
    const ids = list.filter((d) => !d.paper_receipt_signed && d.status === 'active').map((d) => d.id)
    if (!ids.length || !confirm(`Marcar ${ids.length} entrega(s) em uso como assinadas na ficha em papel?`)) return
    const { error } = await supabase.rpc('set_epi_receipt_signed', { _delivery_ids: ids, _signed: true })
    if (error) setErr(error.message); else load()
  }

  if (!empId) return <p className="text-slate-600">Seu acesso não está vinculado a um cadastro de colaborador. Fale com a TI.</p>
  if (!emp) return <p className="text-slate-500">Carregando…</p>
  const shown = list.filter((d) => !onlyActive || d.status === 'active')
  const mine = !params.employeeId
  const unsigned = list.filter((d) => d.status === 'active' && !d.signature_id && !d.paper_receipt_signed)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h1 className="text-2xl font-semibold">{mine ? 'Meus EPIs' : 'Ficha de EPI'}</h1>
        <div className="flex flex-wrap gap-2">
          {canEdit && !mine && <Link to={`/epi/deliveries/new?employee=${empId}`} className="btn">Nova entrega</Link>}
          {canEdit && !mine && <button className="btn-secondary" onClick={markSigned}>Marcar ficha assinada</button>}
          {(mine || canEdit) && unsigned.length > 0 && <button className="btn" onClick={() => setSigning(true)}><PenLine size={16} /> Assinar termo ({unsigned.length})</button>}
          <button className="btn-secondary" onClick={() => window.print()}><Printer size={16} /> Imprimir ficha</button>
        </div>
      </div>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700 print:hidden">{err}</p>}

      <section className="card text-sm">
        <h2 className="mb-2 hidden text-center text-lg font-semibold print:block">Ficha de Controle de Entrega de EPI</h2>
        <div className="grid gap-1 md:grid-cols-2">
          <div><b>Colaborador:</b> {emp.full_name}</div><div><b>CPF:</b> {fmtCpf(emp.cpf)}</div>
          <div><b>Empresa:</b> {emp.companies?.name}{emp.companies?.cnpj && ` (CNPJ ${emp.companies.cnpj})`}</div><div><b>Cargo:</b> {emp.job_positions?.title ?? '—'}</div>
          <div><b>Matrícula:</b> {emp.registration_number ?? '—'}</div><div><b>Admissão:</b> {fmtDate(emp.hire_date)}</div>
        </div>
      </section>

      <label className="flex items-center gap-2 text-sm print:hidden"><input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} /> Só os em uso</label>
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">EPI</th><th className="th">CA</th><th className="th">Qtd.</th><th className="th">Entrega</th><th className="th">Troca até</th><th className="th">Situação</th>
            <th className="th hidden print:table-cell">Assinatura</th>{canEdit && !mine && <th className="th print:hidden"></th>}</tr></thead>
          <tbody>
            {shown.map((d) => (
              <tr key={d.id}>
                <td className="td">{d.epi_items?.name}{d.notes && <div className="text-xs text-slate-500 print:hidden">{d.notes}</div>}</td>
                <td className="td">{d.epi_items?.ca_number ?? '—'}</td>
                <td className="td">{d.quantity}</td>
                <td className="td">{fmtDate(d.delivered_at)}</td>
                <td className="td">{fmtDate(d.expires_at)}</td>
                <td className="td"><ExpiryBadge status={d.status} expires={d.expires_at} />{d.signature_id ? <span className="ml-1 text-xs text-green-700">✓ assinado eletronicamente</span> : d.paper_receipt_signed && <span className="ml-1 text-xs text-slate-500 print:hidden">✓ assinada</span>}</td>
                <td className="td hidden w-40 print:table-cell"></td>
                {canEdit && !mine && (
                  <td className="td whitespace-nowrap text-xs print:hidden">
                    <button className="mr-2 text-blue-700" onClick={() => { setAction({ id: d.id, kind: 'correct' }); setForm({ ...form, value: '', reason: '' }) }}>corrigir</button>
                    {d.status === 'active' && <button className="mr-2 text-blue-700" onClick={() => { setAction({ id: d.id, kind: 'replace' }); setForm({ ...form, qty: String(d.quantity), date: today() }) }}>trocar</button>}
                    {d.status === 'active' && <button className="text-slate-600" onClick={() => { setAction({ id: d.id, kind: 'return' }); setForm({ ...form, reason: '', back: true }) }}>devolver</button>}
                  </td>
                )}
              </tr>
            ))}
            {shown.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>Nenhuma entrega registrada.</td></tr>}
          </tbody>
        </table>
      </div>

      {action && (
        <section className="card space-y-2 print:hidden">
          <h2 className="font-medium">{action.kind === 'correct' ? 'Corrigir entrega' : action.kind === 'replace' ? 'Registrar troca' : 'Registrar devolução'} — {list.find((d) => d.id === action.id)?.epi_items?.name}</h2>
          {action.kind === 'correct' && (
            <div className="grid gap-2 md:grid-cols-3">
              <select className="input" value={form.field} onChange={(e) => setForm({ ...form, field: e.target.value, value: '' })}>
                {Object.entries(CORRECTABLE_FIELDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              {form.field === 'paper_receipt_signed'
                ? <select className="input" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })}><option value="">Novo valor…</option><option value="true">Sim</option><option value="false">Não</option></select>
                : <input className="input" type={form.field.endsWith('_at') ? 'date' : 'text'} placeholder="Novo valor" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />}
              <input className="input" placeholder="Motivo da correção *" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </div>
          )}
          {action.kind === 'replace' && (
            <div className="grid gap-2 md:grid-cols-3">
              <label className="text-sm">Quantidade <input className="input" inputMode="numeric" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} /></label>
              <label className="text-sm">Data <input type="date" className="input" max={today()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
              <p className="self-end text-xs text-slate-500">Baixa o estoque e reinicia a contagem de troca.</p>
            </div>
          )}
          {action.kind === 'return' && (
            <div className="grid gap-2 md:grid-cols-2">
              <input className="input" placeholder="Observação (ex.: desligamento)" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.back} onChange={(e) => setForm({ ...form, back: e.target.checked })} /> Volta ao estoque (em condição de uso)</label>
            </div>
          )}
          <div className="flex gap-2"><button className="btn" onClick={run}>Confirmar</button><button className="btn-secondary" onClick={() => setAction(null)}>Cancelar</button></div>
        </section>
      )}

      <SignedTerms employeeId={empId} reload={sigReload} />
      {signing && <SignTermDialog employeeId={empId} employeeName={emp.full_name} pending={unsigned} mine={mine}
        onClose={() => setSigning(false)} onDone={() => { setSigning(false); setSigReload((n) => n + 1); load() }} />}

      {corrs.length > 0 && (
        <section className="card print:hidden">
          <h2 className="mb-2 text-sm font-semibold uppercase text-slate-500">Correções</h2>
          <ul className="divide-y text-sm">
            {corrs.map((c) => (
              <li key={c.id} className="py-1">{fmtDate(c.created_at)} · {list.find((d) => d.id === c.delivery_id)?.epi_items?.name} · {CORRECTABLE_FIELDS[c.field_name] ?? c.field_name}: {c.old_value ?? '—'} → {c.new_value ?? '—'} <span className="text-slate-500">({c.reason})</span></li>
            ))}
          </ul>
        </section>
      )}

      <section className="hidden text-sm print:block">
        <p className="mt-4">Declaro que recebi os Equipamentos de Proteção Individual acima, em perfeito estado, e que fui orientado sobre o uso correto, a guarda e a conservação, comprometendo-me a utilizá-los apenas para a finalidade a que se destinam e a comunicar qualquer alteração que os torne impróprios para uso (NR-6).</p>
        <div className="mt-16 flex justify-around"><div className="w-64 border-t border-slate-500 pt-1 text-center">{emp.full_name}</div><div className="w-64 border-t border-slate-500 pt-1 text-center">Responsável pela entrega</div></div>
      </section>
    </div>
  )
}
