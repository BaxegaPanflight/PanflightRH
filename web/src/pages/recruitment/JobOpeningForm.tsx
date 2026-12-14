import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { loadRefs, type Refs } from '../../lib/employees'

export default function JobOpeningForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const { session } = useAuth()
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [f, setF] = useState({ title: '', job_position_id: '', department_id: '', requirements: '', desired_profile: '', status: 'open' })
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadRefs().then(setRefs)
    if (id) supabase.from('job_openings').select('title, job_position_id, department_id, requirements, desired_profile, status').eq('id', id).single()
      .then(({ data }) => data && setF({ ...data, department_id: data.department_id ?? '', desired_profile: data.desired_profile ?? '' }))
  }, [id])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setErr('')
    const row: Record<string, unknown> = {
      title: f.title.trim(), job_position_id: f.job_position_id, department_id: f.department_id || null,
      requirements: f.requirements.trim(), desired_profile: f.desired_profile.trim() || null, status: f.status,
    }
    const today = new Date().toISOString().slice(0, 10)
    let res
    if (id) {
      const { data: cur } = await supabase.from('job_openings').select('status, opened_at').eq('id', id).single()
      if (f.status === 'open' && !cur?.opened_at) row.opened_at = today
      if (f.status === 'closed' && cur?.status !== 'closed') row.closed_at = today
      if (f.status !== 'closed') row.closed_at = null
      res = await supabase.from('job_openings').update(row).eq('id', id).select('id').single()
    } else {
      if (f.status === 'open') row.opened_at = today
      res = await supabase.from('job_openings').insert({ ...row, created_by: session!.user.id }).select('id').single()
    }
    setSaving(false)
    if (res.error) return setErr(res.error.message)
    nav(`/recruitment/job-openings/${res.data.id}`)
  }

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  return (
    <form onSubmit={submit} className="card max-w-3xl space-y-3">
      <h1 className="text-xl font-semibold">{id ? 'Editar vaga' : 'Nova vaga'}</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {refs.positions.length === 0 && <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">Nenhum cargo cadastrado. A TI cadastra em Cargos.</p>}
      <div><label className="label">Título da vaga *</label><input className="input" value={f.title} onChange={set('title')} required /></div>
      <div className="grid gap-3 md:grid-cols-3">
        <div><label className="label">Cargo *</label>
          <select className="input" value={f.job_position_id} onChange={set('job_position_id')} required>
            <option value="">Selecione…</option>{refs.positions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select></div>
        <div><label className="label">Setor</label>
          <select className="input" value={f.department_id} onChange={set('department_id')}>
            <option value="">—</option>{refs.depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></div>
        <div><label className="label">Situação</label>
          <select className="input" value={f.status} onChange={set('status')}>
            <option value="draft">Rascunho</option><option value="open">Aberta</option><option value="closed">Finalizada</option>{f.status === 'cancelled' && <option value="cancelled" disabled>Cancelada</option>}
          </select></div>
      </div>
      <div><label className="label">Requisitos *</label>
        <textarea className="input" rows={6} value={f.requirements} onChange={set('requirements')} required
          placeholder="Formação, experiência, conhecimentos técnicos, certificações, CNH…" /></div>
      <div><label className="label">Perfil desejado</label>
        <textarea className="input" rows={4} value={f.desired_profile} onChange={set('desired_profile')}
          placeholder="Diferenciais, competências comportamentais…" /></div>
      <p className="text-xs text-slate-500">A IA usa requisitos e perfil desejado para dar a nota de cada currículo. Quanto mais claros, melhor a triagem.</p>
      <div className="flex gap-2">
        <button className="btn" disabled={saving}>{saving ? 'Salvando…' : 'Salvar'}</button>
        <button type="button" className="btn-secondary" onClick={() => nav(-1)}>Cancelar</button>
      </div>
    </form>
  )
}
