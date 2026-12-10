import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, RefreshCw, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { TEMPLATE_BY_ENTITY, type ImportEntity } from '../../lib/importTemplates'
import { STATUS_COLOR, STATUS_LABEL, runImport, uploadAndImport } from '../../lib/imports'

type Imp = { id: string; entity: ImportEntity; file_path: string; status: string; total_rows: number; success_rows: number; error_rows: number; created_at: string; processed_at: string | null }
type ErrRow = { id: string; row_number: number; row_data: Record<string, unknown> | null; error_message: string }

export default function DataImportDetail() {
  const { id } = useParams()
  const { profile } = useAuth()
  const nav = useNavigate()
  const [imp, setImp] = useState<Imp | null>(null)
  const [errors, setErrors] = useState<ErrRow[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const [i, e] = await Promise.all([
      supabase.from('data_imports').select('*').eq('id', id!).maybeSingle(),
      supabase.from('data_import_errors').select('id, row_number, row_data, error_message').eq('import_id', id!).order('row_number').limit(2000),
    ])
    setImp(i.data as Imp | null); setErrors((e.data as ErrRow[]) ?? [])
  }, [id])
  useEffect(() => { load() }, [load])

  // Enquanto processa, atualiza sozinho
  useEffect(() => {
    if (imp?.status !== 'validating') return
    const t = setInterval(load, 3000)
    return () => clearInterval(t)
  }, [imp?.status, load])

  async function reprocess() {
    setBusy(true); setMsg('')
    try { await runImport(id!); setMsg('Planilha reprocessada.') } catch (e) { setMsg((e as Error).message) }
    await load(); setBusy(false)
  }

  async function reimport(file: File | undefined) {
    if (!file || !imp || !profile) return
    setBusy(true); setMsg('')
    try { nav(`/admin/data-imports/${await uploadAndImport(imp.entity, file, profile.id)}`) }
    catch (e) { setMsg((e as Error).message) }
    setBusy(false)
    if (input.current) input.current.value = ''
  }

  // Baixa só as linhas rejeitadas, com a coluna do erro, para corrigir e reenviar
  function downloadErrors() {
    if (!imp) return
    const cols = TEMPLATE_BY_ENTITY[imp.entity].columns.map((c) => c.name)
    const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const lines = [[...cols, 'erro'].join(';')]
    for (const e of errors.filter((x) => x.row_data)) lines.push([...cols.map((c) => esc(e.row_data?.[c])), esc(e.error_message)].join(';'))
    const blob = new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `erros_${imp.entity}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  if (!imp) return <div className="text-slate-500">Carregando…</div>
  const t = TEMPLATE_BY_ENTITY[imp.entity]
  const fatal = errors.filter((e) => e.row_number === 0)
  const rowErrors = errors.filter((e) => e.row_number > 0)
  const pct = imp.total_rows ? Math.round((imp.success_rows / imp.total_rows) * 100) : 0

  return (
    <div className="space-y-6">
      <Link to="/admin/data-imports" className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline"><ArrowLeft size={14} /> Importações</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{t?.label ?? imp.entity}</h1>
        <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_COLOR[imp.status]}`}>{STATUS_LABEL[imp.status] ?? imp.status}</span>
      </div>
      <p className="text-sm text-slate-500">
        {imp.file_path.split('/').pop()?.replace(/^\d+_/, '')} · enviada em {new Date(imp.created_at).toLocaleString('pt-BR')}
        {imp.processed_at && <> · processada em {new Date(imp.processed_at).toLocaleString('pt-BR')}</>}
      </p>

      <div className="grid grid-cols-3 gap-3">
        <div className="card"><div className="text-xs uppercase text-slate-500">Linhas</div><div className="text-2xl font-semibold">{imp.total_rows}</div></div>
        <div className="card"><div className="text-xs uppercase text-slate-500">Importadas</div><div className="text-2xl font-semibold text-green-700">{imp.success_rows} <span className="text-sm font-normal text-slate-500">({pct}%)</span></div></div>
        <div className="card"><div className="text-xs uppercase text-slate-500">Rejeitadas</div><div className={`text-2xl font-semibold ${imp.error_rows ? 'text-red-600' : ''}`}>{imp.error_rows}</div></div>
      </div>

      {msg && <p className="text-sm text-slate-600">{msg}</p>}
      {fatal.map((f) => <p key={f.id} className="rounded bg-red-50 p-3 text-sm text-red-700">{f.error_message}</p>)}

      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => reimport(e.target.files?.[0])} />
        <button className="btn" disabled={busy} onClick={() => input.current?.click()}><Upload size={14} /> Reimportar planilha corrigida</button>
        <button className="btn-secondary" disabled={busy || imp.status === 'validating'} onClick={reprocess}><RefreshCw size={14} /> Reprocessar mesmo arquivo</button>
        {rowErrors.length > 0 && <button className="btn-secondary" onClick={downloadErrors}><Download size={14} /> Baixar linhas rejeitadas</button>}
      </div>

      {rowErrors.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full">
            <thead><tr><th className="th">Linha</th><th className="th">Erro</th><th className="th">Dados</th></tr></thead>
            <tbody>
              {rowErrors.map((e) => (
                <tr key={e.id}>
                  <td className="td font-mono">{e.row_number}</td>
                  <td className="td text-red-700">{e.error_message}</td>
                  <td className="td text-xs text-slate-500">
                    {Object.entries(e.row_data ?? {}).filter(([, v]) => v !== '' && v != null).slice(0, 4).map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {imp.status === 'processed' && rowErrors.length === 0 && fatal.length === 0 && (
        <p className="rounded bg-green-50 p-3 text-sm text-green-800">Todas as linhas foram importadas.</p>
      )}
    </div>
  )
}
