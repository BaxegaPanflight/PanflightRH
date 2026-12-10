import { Fragment, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

type Log = { id: string; table_name: string; record_id: string | null; action: string; old_data: unknown; new_data: unknown; created_at: string; actor: { full_name: string } | null }
const PAGE = 50

export default function AuditLogs() {
  const [rows, setRows] = useState<Log[]>([])
  const [table, setTable] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    let q = supabase.from('audit_logs')
      .select('id, table_name, record_id, action, old_data, new_data, created_at, actor:profiles(full_name)')
      .order('created_at', { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1)
    if (table) q = q.eq('table_name', table)
    q.then(({ data }) => setRows((data as unknown as Log[]) ?? []))
  }, [table, page])

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Auditoria</h1>
      <input className="input max-w-xs" placeholder="Filtrar por tabela (ex.: employees)" value={table}
        onChange={(e) => { setPage(0); setTable(e.target.value.trim()) }} />
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Quando</th><th className="th">Quem</th><th className="th">Tabela</th><th className="th">Ação</th></tr></thead>
          <tbody>{rows.map((r) => (
            <Fragment key={r.id}>
              <tr className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(open === r.id ? null : r.id)}>
                <td className="td">{new Date(r.created_at).toLocaleString('pt-BR')}</td>
                <td className="td">{r.actor?.full_name ?? 'sistema'}</td>
                <td className="td">{r.table_name}</td>
                <td className="td">{r.action}</td>
              </tr>
              {open === r.id && (
                <tr><td colSpan={4} className="td">
                  <div className="grid gap-2 text-xs md:grid-cols-2">
                    <pre className="overflow-auto rounded bg-slate-50 p-2">{JSON.stringify(r.old_data, null, 2)}</pre>
                    <pre className="overflow-auto rounded bg-slate-50 p-2">{JSON.stringify(r.new_data, null, 2)}</pre>
                  </div>
                </td></tr>
              )}
            </Fragment>
          ))}</tbody>
        </table>
      </div>
      <div className="flex gap-2">
        <button className="btn-secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
        <button className="btn-secondary" disabled={rows.length < PAGE} onClick={() => setPage(page + 1)}>Próxima</button>
      </div>
    </div>
  )
}
