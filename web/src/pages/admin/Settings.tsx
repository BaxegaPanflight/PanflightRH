import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'

type Setting = { key: string; value: unknown }
const LABELS: Record<string, string> = {
  epi_alert_days_before: 'Antecedência do aviso de vencimento de EPI (dias)',
  epi_alert_repeat_days: 'Repetir aviso de EPI a cada (dias)',
  epi_alert_email_template: 'Modelo de e-mail do aviso de EPI',
}

export default function Settings() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<Setting[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')

  async function load() {
    const { data } = await supabase.from('app_settings').select('key, value').order('key')
    setRows(data ?? [])
    setDraft(Object.fromEntries((data ?? []).map((r) => [r.key, typeof r.value === 'string' ? r.value : JSON.stringify(r.value)])))
  }
  useEffect(() => { load() }, [])

  async function save(key: string, original: unknown) {
    let value: unknown = draft[key]
    if (typeof original !== 'string') {
      try { value = JSON.parse(draft[key]) } catch { return setMsg(`Valor inválido em ${key}.`) }
    }
    const { error } = await supabase.from('app_settings').update({ value, updated_by: profile?.id }).eq('key', key)
    setMsg(error ? error.message : 'Configuração salva.')
    load()
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Configurações</h1>
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
      {rows.map((r) => (
        <div key={r.key} className="card space-y-2">
          <label className="label">{LABELS[r.key] ?? r.key}</label>
          {typeof r.value === 'string'
            ? <textarea className="input min-h-32" value={draft[r.key] ?? ''} onChange={(e) => setDraft({ ...draft, [r.key]: e.target.value })} />
            : <input className="input" value={draft[r.key] ?? ''} onChange={(e) => setDraft({ ...draft, [r.key]: e.target.value })} />}
          <button className="btn" onClick={() => save(r.key, r.value)}>Salvar</button>
        </div>
      ))}
      {rows.length === 0 && <p className="text-slate-500">Nenhuma configuração cadastrada.</p>}
    </div>
  )
}
