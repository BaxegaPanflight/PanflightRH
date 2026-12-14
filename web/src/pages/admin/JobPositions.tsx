import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'

type Position = { id: string; company_id: string; title: string; cbo_code: string | null; description: string | null }
type Company = { id: string; name: string }

export default function JobPositions() {
  const isTi = useAuth().hasRole('ti')
  const [list, setList] = useState<Position[]>([])
  const [companies, setCompanies] = useState<Company[]>([])
  const [form, setForm] = useState({ company_id: '', title: '', cbo_code: '', description: '' })
  const [err, setErr] = useState('')

  async function load() {
    const [p, c] = await Promise.all([
      supabase.from('job_positions').select('id, company_id, title, cbo_code, description').order('title'),
      supabase.from('companies').select('id, name').order('name'),
    ])
    setList(p.data ?? []); setCompanies(c.data ?? [])
    const only = c.data?.length === 1 ? c.data[0].id : ''
    if (only) setForm((f) => ({ ...f, company_id: only }))
  }
  useEffect(() => { load() }, [])

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p
    if (error) setErr(error.message.includes('duplicate') ? 'Já existe um cargo com esse nome nesta empresa'
      : error.message.includes('foreign key') ? 'Cargo em uso por colaboradores ou vagas; não pode ser excluído' : error.message)
    else { setErr(''); load() }
  }
  const upd = (id: string, field: string, value: string) => run(supabase.from('job_positions').update({ [field]: value.trim() || null }).eq('id', id))

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Cargos</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Cargo</th><th className="th">CBO</th><th className="th">Descrição</th>{companies.length > 1 && <th className="th">Empresa</th>}<th className="th"></th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="td"><input className="input" defaultValue={p.title} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.title && upd(p.id, 'title', e.target.value)} /></td>
                <td className="td"><input className="input w-28" defaultValue={p.cbo_code ?? ''} onBlur={(e) => e.target.value !== (p.cbo_code ?? '') && upd(p.id, 'cbo_code', e.target.value)} /></td>
                <td className="td"><input className="input" defaultValue={p.description ?? ''} onBlur={(e) => e.target.value !== (p.description ?? '') && upd(p.id, 'description', e.target.value)} /></td>
                {companies.length > 1 && <td className="td">{companies.find((c) => c.id === p.company_id)?.name}</td>}
                <td className="td">{isTi && <button className="text-xs text-red-600" onClick={() => confirm(`Excluir o cargo ${p.title}?`) && run(supabase.from('job_positions').delete().eq('id', p.id))}>excluir</button>}</td>
              </tr>
            ))}
            {list.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Nenhum cargo cadastrado.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card grid gap-2 md:grid-cols-5">
        {companies.length > 1 && (
          <select className="input" value={form.company_id} onChange={(e) => setForm({ ...form, company_id: e.target.value })}>
            <option value="">Empresa…</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <input className="input" placeholder="Cargo" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input className="input" placeholder="CBO" value={form.cbo_code} onChange={(e) => setForm({ ...form, cbo_code: e.target.value })} />
        <input className="input md:col-span-2" placeholder="Descrição" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <button className="btn" disabled={!form.company_id || !form.title.trim()}
          onClick={() => { run(supabase.from('job_positions').insert({ company_id: form.company_id, title: form.title.trim(), cbo_code: form.cbo_code.trim() || null, description: form.description.trim() || null })); setForm({ ...form, title: '', cbo_code: '', description: '' }) }}>Adicionar</button>
      </div>
      {companies.length === 0 && <p className="text-sm text-amber-700">Cadastre a empresa em Estrutura antes.</p>}
    </div>
  )
}
