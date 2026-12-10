import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Download, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { TEMPLATES, TEMPLATE_BY_ENTITY, downloadTemplate, type ImportEntity } from '../../lib/importTemplates'
import { STATUS_COLOR, STATUS_LABEL, uploadAndImport } from '../../lib/imports'

type Imp = { id: string; entity: ImportEntity; file_path: string; status: string; total_rows: number; success_rows: number; error_rows: number; created_at: string }

export default function DataImports() {
  const { profile } = useAuth()
  const nav = useNavigate()
  const [rows, setRows] = useState<Imp[]>([])
  const [busy, setBusy] = useState<ImportEntity | null>(null)
  const [err, setErr] = useState('')
  const target = useRef<ImportEntity | null>(null)
  const input = useRef<HTMLInputElement>(null)

  async function load() {
    const { data } = await supabase.from('data_imports')
      .select('id, entity, file_path, status, total_rows, success_rows, error_rows, created_at')
      .order('created_at', { ascending: false }).limit(50)
    setRows((data as Imp[]) ?? [])
  }
  useEffect(() => { load() }, [])

  function pick(entity: ImportEntity) { target.current = entity; input.current?.click() }

  async function onFile(file: File | undefined) {
    const entity = target.current
    if (!file || !entity || !profile) return
    setBusy(entity); setErr('')
    try {
      const id = await uploadAndImport(entity, file, profile.id)
      nav(`/admin/data-imports/${id}`)
    } catch (e) { setErr((e as Error).message); load() }
    setBusy(null)
    if (input.current) input.current.value = ''
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Importação de dados</h1>
        <p className="text-sm text-slate-500">Baixe o modelo, preencha e envie em .csv ou .xlsx. Siga a ordem numerada: cada planilha usa dados das anteriores.</p>
      </div>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <input ref={input} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />

      <div className="grid gap-3 md:grid-cols-2">
        {TEMPLATES.map((t) => (
          <div key={t.entity} className="card flex flex-col gap-2">
            <div className="flex items-baseline gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">{t.order}</span>
              <h2 className="font-medium">{t.label}</h2>
            </div>
            <p className="text-sm text-slate-500">{t.note}</p>
            <p className="text-xs text-slate-400">
              Obrigatórias: {t.columns.filter((c) => c.required).map((c) => c.name).join(', ')}
            </p>
            <div className="mt-auto flex flex-wrap gap-2 pt-2">
              <button className="btn-secondary" onClick={() => downloadTemplate(t)}><Download size={14} /> Modelo</button>
              <button className="btn" disabled={busy !== null} onClick={() => pick(t.entity)}>
                <Upload size={14} /> {busy === t.entity ? 'Processando…' : 'Enviar planilha'}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="card overflow-x-auto p-0">
        <h2 className="px-4 pt-4 font-medium">Importações recentes</h2>
        <table className="mt-2 w-full">
          <thead><tr><th className="th">Data</th><th className="th">Planilha</th><th className="th">Situação</th><th className="th">Linhas</th><th className="th">OK</th><th className="th">Erros</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="td"><Link className="text-blue-600 hover:underline" to={`/admin/data-imports/${r.id}`}>{new Date(r.created_at).toLocaleString('pt-BR')}</Link></td>
                <td className="td">{TEMPLATE_BY_ENTITY[r.entity]?.label ?? r.entity}<div className="text-xs text-slate-400">{r.file_path.split('/').pop()?.replace(/^\d+_/, '')}</div></td>
                <td className="td"><span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_COLOR[r.status]}`}>{STATUS_LABEL[r.status] ?? r.status}</span></td>
                <td className="td">{r.total_rows}</td>
                <td className="td text-green-700">{r.success_rows}</td>
                <td className={`td ${r.error_rows ? 'font-medium text-red-600' : ''}`}>{r.error_rows}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>Nenhuma importação ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
