import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/employees'

type Reason = { id: string; name: string; is_voluntary: boolean }

export default function Termination() {
  const { id } = useParams()
  const nav = useNavigate()
  const [emp, setEmp] = useState<{ full_name: string; hire_date: string; status: string } | null>(null)
  const [reasons, setReasons] = useState<Reason[]>([])
  const [f, setF] = useState({ reason: '', date: new Date().toISOString().slice(0, 10), notes: '' })
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase.from('employees').select('full_name, hire_date, status').eq('id', id!).maybeSingle().then(({ data }) => setEmp(data))
    supabase.from('termination_reasons').select('id, name, is_voluntary').order('name').then(({ data }) => setReasons(data ?? []))
  }, [id])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!f.reason) return setErr('Selecione o motivo')
    if (!confirm(`Confirmar o desligamento de ${emp?.full_name} em ${fmtDate(f.date)}?`)) return
    setSaving(true); setErr('')
    const { error } = await supabase.rpc('register_termination', {
      _employee_id: id, _termination_reason_id: f.reason, _termination_date: f.date, _notes: f.notes.trim() || null,
    })
    setSaving(false)
    if (error) return setErr(error.message)
    nav(`/employees/${id}`)
  }

  if (!emp) return <p className="text-slate-500">Carregando…</p>
  if (emp.status === 'terminated') return <p>Este colaborador já está desligado. <Link className="text-blue-700" to={`/employees/${id}`}>Voltar</Link></p>

  return (
    <form onSubmit={submit} className="card max-w-xl space-y-3">
      <h1 className="text-xl font-semibold">Desligamento — {emp.full_name}</h1>
      <p className="text-sm text-slate-500">Admitido em {fmtDate(emp.hire_date)}. O motivo é obrigatório porque alimenta a análise de turnover.</p>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div><label className="label">Motivo *</label>
        <select className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} required>
          <option value="">Selecione…</option>
          {reasons.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.is_voluntary ? 'voluntário' : 'involuntário'})</option>)}
        </select>
        {reasons.length === 0 && <p className="mt-1 text-xs text-amber-700">Nenhum motivo cadastrado. <Link className="underline" to="/termination-reasons">Cadastrar motivos</Link></p>}
      </div>
      <div><label className="label">Data do desligamento *</label>
        <input type="date" className="input" value={f.date} min={emp.hire_date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></div>
      <div><label className="label">Observações</label>
        <textarea className="input" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
      <div className="flex gap-2">
        <button className="btn bg-red-600 hover:bg-red-700" disabled={saving}>{saving ? 'Registrando…' : 'Registrar desligamento'}</button>
        <button type="button" className="btn-secondary" onClick={() => nav(-1)}>Cancelar</button>
      </div>
    </form>
  )
}
