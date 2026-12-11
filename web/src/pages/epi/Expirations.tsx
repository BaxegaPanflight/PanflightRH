import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/employees'
import { ExpiryBadge, daysUntil, today } from '../../lib/epi'

type D = {
  id: string; employee_id: string; quantity: number; delivered_at: string; expires_at: string; status: string
  employees: { full_name: string } | null; epi_items: { name: string; ca_number: string | null } | null
}
type A = { id: string; delivery_id: string; status: string; scheduled_replacement_date: string | null; manager_employee_id: string | null; last_email_sent_at: string | null; email_count: number }
type Log = { related_id: string; status: string; error: string | null; created_at: string }

const ALERT_LABELS: Record<string, string> = { open: 'Aguardando agendamento', scheduled: 'Troca agendada', closed: 'Encerrado' }

// RF-35 a RF-37, RS-29: vencimentos, alertas ao gestor, agendamento e troca
export default function Expirations() {
  const { hasRole } = useAuth()
  const isHr = hasRole('ti', 'rh')
  const [rows, setRows] = useState<D[]>([])
  const [alerts, setAlerts] = useState<Record<string, A>>({})
  const [fails, setFails] = useState<Record<string, Log>>({})
  const [q, setQ] = useState('')
  const [win, setWin] = useState('30')
  const [sched, setSched] = useState<{ id: string; date: string } | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    const [d, a] = await Promise.all([
      supabase.from('epi_deliveries').select('id, employee_id, quantity, delivered_at, expires_at, status, employees(full_name), epi_items(name, ca_number)').eq('status', 'active').order('expires_at'),
      supabase.from('epi_expiration_alerts').select('id, delivery_id, status, scheduled_replacement_date, manager_employee_id, last_email_sent_at, email_count').neq('status', 'closed'),
    ])
    setRows((d.data ?? []) as unknown as D[])
    const am = Object.fromEntries((a.data ?? []).map((x) => [x.delivery_id, x as A])); setAlerts(am)
    if (hasRole('ti') && a.data?.length) {
      const { data } = await supabase.from('email_logs').select('related_id, status, error, created_at').eq('template', 'epi_expiration')
        .in('related_id', a.data.map((x) => x.id)).order('created_at', { ascending: false })
      const fm: Record<string, Log> = {}
      ;(data ?? []).forEach((l) => { if (!fm[l.related_id]) fm[l.related_id] = l })
      setFails(fm)
    }
  }
  useEffect(() => { load() }, [])

  const shown = useMemo(() => rows.filter((r) =>
    (!q || (r.employees?.full_name ?? '').toLowerCase().includes(q.toLowerCase()) || (r.epi_items?.name ?? '').toLowerCase().includes(q.toLowerCase()))
    && daysUntil(r.expires_at) <= parseInt(win)), [rows, q, win])
  const noManager = Object.values(alerts).filter((a) => !a.manager_employee_id).length

  async function schedule() {
    if (!sched) return
    const { error } = await supabase.rpc('schedule_epi_replacement', { _alert_id: sched.id, _date: sched.date })
    if (error) return setMsg({ ok: false, text: error.message })
    setSched(null); setMsg({ ok: true, text: 'Troca agendada.' }); load()
  }
  async function replace(d: D) {
    if (!confirm(`Registrar a troca de ${d.epi_items?.name} de ${d.employees?.full_name} hoje (${d.quantity} un.)? Baixa o estoque.`)) return
    const { error } = await supabase.rpc('register_epi_replacement', { _old_delivery_id: d.id, _quantity: d.quantity, _delivered_at: today() })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: 'Troca registrada; alerta encerrado.' }); load()
  }
  async function sendNow() {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.functions.invoke('send-epi-expiration-emails', { body: {} })
    setBusy(false)
    if (error) return setMsg({ ok: false, text: error.message })
    setMsg({ ok: !data.error, text: data.error ?? `${data.created} alerta(s) novo(s) · ${data.sent} e-mail(s) enviado(s) · ${data.failed} falha(s). Quem já recebeu nos últimos dias não recebe de novo.` })
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Vencimentos de EPI</h1>
        {isHr && <button className="btn-secondary" disabled={busy} onClick={sendNow}>{busy ? 'Enviando…' : 'Gerar alertas e enviar e-mails agora'}</button>}
      </div>
      <p className="text-sm text-slate-600">Os gestores recebem e-mail todo dia às 07:00 quando um EPI da equipe está perto de vencer, repetido até a troca. O gestor agenda a troca aqui; o RH registra a troca.</p>
      {isHr && noManager > 0 && <p className="rounded bg-amber-50 p-2 text-sm text-amber-900">{noManager} alerta(s) sem gestor: cadastre o gestor da equipe em Estrutura para o aviso chegar.</p>}
      {msg && <p className={`rounded p-2 text-sm ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

      <div className="card flex flex-wrap gap-2">
        <input className="input flex-1" placeholder="Colaborador ou EPI" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={win} onChange={(e) => setWin(e.target.value)}>
          <option value="0">Só vencidos</option><option value="7">Até 7 dias</option><option value="30">Até 30 dias</option><option value="90">Até 90 dias</option>
        </select>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Colaborador</th><th className="th">EPI</th><th className="th">Vencimento</th><th className="th">Situação</th><th className="th">Alerta</th><th className="th"></th></tr></thead>
          <tbody>
            {shown.map((r) => {
              const a = alerts[r.id]; const f = a && fails[a.id]
              return (
                <tr key={r.id}>
                  <td className="td"><Link to={`/epi/employee/${r.employee_id}`} className="text-blue-700 hover:underline">{r.employees?.full_name}</Link></td>
                  <td className="td">{r.epi_items?.name}{r.epi_items?.ca_number && <span className="text-xs text-slate-500"> · CA {r.epi_items.ca_number}</span>}</td>
                  <td className="td">{fmtDate(r.expires_at)}</td>
                  <td className="td"><ExpiryBadge status={r.status} expires={r.expires_at} /></td>
                  <td className="td text-xs">
                    {a ? <>
                      <div>{ALERT_LABELS[a.status]}{a.scheduled_replacement_date && ` para ${fmtDate(a.scheduled_replacement_date)}`}</div>
                      <div className="text-slate-500">{a.email_count > 0 ? `${a.email_count} e-mail(s), último ${fmtDate(a.last_email_sent_at)}` : 'e-mail ainda não enviado'}</div>
                      {!a.manager_employee_id && <div className="text-amber-700">sem gestor</div>}
                      {f?.status === 'failed' && <div className="text-red-700">falha: {f.error}</div>}
                    </> : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="td whitespace-nowrap text-xs">
                    {a && <button className="mr-2 text-blue-700" onClick={() => setSched({ id: a.id, date: a.scheduled_replacement_date ?? today() })}>{a.status === 'scheduled' ? 'reagendar' : 'agendar troca'}</button>}
                    {isHr && <button className="text-blue-700" onClick={() => replace(r)}>registrar troca</button>}
                  </td>
                </tr>
              )
            })}
            {shown.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>Nenhum EPI vencendo neste período.</td></tr>}
          </tbody>
        </table>
      </div>

      {sched && (
        <section className="card flex flex-wrap items-end gap-2">
          <label className="text-sm">Data da troca <input type="date" className="input" min={today()} value={sched.date} onChange={(e) => setSched({ ...sched, date: e.target.value })} /></label>
          <button className="btn" onClick={schedule}>Agendar</button><button className="btn-secondary" onClick={() => setSched(null)}>Cancelar</button>
        </section>
      )}
    </div>
  )
}
