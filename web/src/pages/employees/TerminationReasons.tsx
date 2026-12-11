import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

type Reason = { id: string; name: string; is_voluntary: boolean }

export default function TerminationReasons() {
  const [list, setList] = useState<Reason[]>([])
  const [form, setForm] = useState({ name: '', is_voluntary: false })
  const [err, setErr] = useState('')

  const load = () => supabase.from('termination_reasons').select('id, name, is_voluntary').order('name').then(({ data }) => setList(data ?? []))
  useEffect(() => { load() }, [])

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p
    if (error) setErr(error.message.includes('duplicate') ? 'Já existe um motivo com esse nome' : error.message)
    else { setErr(''); load() }
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Motivos de desligamento</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Motivo</th><th className="th">Tipo</th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td className="td">
                  <input className="input" defaultValue={r.name}
                    onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.name && run(supabase.from('termination_reasons').update({ name: e.target.value.trim() }).eq('id', r.id))} />
                </td>
                <td className="td">
                  <select className="input" value={r.is_voluntary ? '1' : '0'}
                    onChange={(e) => run(supabase.from('termination_reasons').update({ is_voluntary: e.target.value === '1' }).eq('id', r.id))}>
                    <option value="1">Voluntário (pedido do colaborador)</option><option value="0">Involuntário (empresa)</option>
                  </select>
                </td>
              </tr>
            ))}
            {list.length === 0 && <tr><td className="td text-slate-500" colSpan={2}>Nenhum motivo cadastrado.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card flex flex-wrap items-end gap-2">
        <div className="flex-1"><label className="label">Novo motivo</label>
          <input className="input" placeholder="Ex.: Pedido de demissão" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <select className="input w-auto" value={form.is_voluntary ? '1' : '0'} onChange={(e) => setForm({ ...form, is_voluntary: e.target.value === '1' })}>
          <option value="1">Voluntário</option><option value="0">Involuntário</option>
        </select>
        <button className="btn" disabled={!form.name.trim()}
          onClick={() => { run(supabase.from('termination_reasons').insert({ name: form.name.trim(), is_voluntary: form.is_voluntary })); setForm({ name: '', is_voluntary: false }) }}>Adicionar</button>
      </div>
      <p className="text-xs text-slate-500">Motivos não podem ser excluídos, para preservar o histórico de desligamentos.</p>
    </div>
  )
}
