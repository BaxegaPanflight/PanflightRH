import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/employees'
import { ExpiryBadge, daysUntil } from '../../lib/epi'

type D = {
  id: string; employee_id: string; quantity: number; delivered_at: string; expires_at: string; status: string; paper_receipt_signed: boolean
  employees: { full_name: string; team_id: string | null } | null; epi_items: { name: string; ca_number: string | null } | null
}

// expiring = visão de vencimentos (/epi/expirations)
export default function Deliveries({ expiring = false }: { expiring?: boolean }) {
  const [rows, setRows] = useState<D[]>([])
  const [q, setQ] = useState('')
  const [window, setWindow] = useState('30')

  useEffect(() => {
    let query = supabase.from('epi_deliveries')
      .select('id, employee_id, quantity, delivered_at, expires_at, status, paper_receipt_signed, employees(full_name, team_id), epi_items(name, ca_number)')
    query = expiring ? query.eq('status', 'active').order('expires_at') : query.order('delivered_at', { ascending: false }).limit(500)
    query.then(({ data }) => setRows((data ?? []) as unknown as D[]))
  }, [expiring])

  const shown = useMemo(() => rows.filter((r) =>
    (!q || (r.employees?.full_name ?? '').toLowerCase().includes(q.toLowerCase()) || (r.epi_items?.name ?? '').toLowerCase().includes(q.toLowerCase()))
    && (!expiring || daysUntil(r.expires_at) <= parseInt(window))), [rows, q, window, expiring])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{expiring ? 'Vencimentos de EPI' : 'Entregas de EPI'}</h1>
        {!expiring && <Link to="/epi/deliveries/new" className="btn">Registrar entrega</Link>}
      </div>
      <div className="card flex flex-wrap gap-2">
        <input className="input flex-1" placeholder="Colaborador ou EPI" value={q} onChange={(e) => setQ(e.target.value)} />
        {expiring && (
          <select className="input w-auto" value={window} onChange={(e) => setWindow(e.target.value)}>
            <option value="0">Só vencidos</option><option value="7">Vencidos e próximos 7 dias</option>
            <option value="30">Vencidos e próximos 30 dias</option><option value="90">Vencidos e próximos 90 dias</option>
          </select>
        )}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Colaborador</th><th className="th">EPI</th><th className="th">Qtd.</th><th className="th">Entrega</th><th className="th">Vencimento</th><th className="th">Situação</th><th className="th">Ficha assinada</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td className="td"><Link to={`/epi/employee/${r.employee_id}`} className="text-blue-700 hover:underline">{r.employees?.full_name}</Link></td>
                <td className="td">{r.epi_items?.name}{r.epi_items?.ca_number && <span className="text-xs text-slate-500"> · CA {r.epi_items.ca_number}</span>}</td>
                <td className="td">{r.quantity}</td>
                <td className="td">{fmtDate(r.delivered_at)}</td>
                <td className="td">{fmtDate(r.expires_at)}</td>
                <td className="td"><ExpiryBadge status={r.status} expires={r.expires_at} /></td>
                <td className="td">{r.paper_receipt_signed ? 'sim' : <span className="text-amber-700">não</span>}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td className="td text-slate-500" colSpan={7}>Nada encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      {!expiring && <p className="text-xs text-slate-500">Últimas 500 entregas. Correções, trocas e devoluções ficam na ficha de EPI do colaborador.</p>}
    </div>
  )
}
