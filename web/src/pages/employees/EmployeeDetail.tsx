import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Pencil, UserMinus, Upload, Download } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import {
  loadRefs, teamLabel, tenure, fmtCpf, fmtDate, fmtMoney, StatusBadge, EVENT_LABELS, type Refs,
} from '../../lib/employees'
import { TStatusBadge, Progress } from '../../lib/trainings'

type Emp = Record<string, any>
type Hist = { id: string; event_type: string; from_value: Record<string, unknown> | null; to_value: Record<string, unknown> | null; effective_date: string; notes: string | null }
type Doc = { id: string; doc_type: string; file_path: string; created_at: string }
type Training = { id: string; course_name: string; completed_at: string | null; score: number | null; workload_hours: number | null }
type Asg = { id: string; status: string; progress_pct: number; due_date: string | null; completed_at: string | null; courses: { title: string } | null }
type Delivery ={ id: string; quantity: number; delivered_at: string; expires_at: string; status: string; epi_items: { name: string; ca_number: string | null } | null }

const TABS = ['Dados', 'Histórico', 'Documentos', 'Treinamentos', 'EPIs', 'Turnover'] as const
type Tab = typeof TABS[number]

export default function EmployeeDetail() {
  const { id } = useParams()
  const { hasRole } = useAuth()
  const canEdit = hasRole('ti', 'rh')
  const seesTurnover = hasRole('ti', 'diretoria', 'rh', 'gestor')
  const [tab, setTab] = useState<Tab>('Dados')
  const [emp, setEmp] = useState<Emp | null | undefined>(undefined)
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [hist, setHist] = useState<Hist[]>([])
  const [docs, setDocs] = useState<Doc[]>([])
  const [trainings, setTrainings] = useState<Training[]>([])
  const [assignments, setAssignments] = useState<Asg[]>([])
  const [certs, setCerts] = useState<{ id: string; assignment_id: string; expires_at: string | null }[]>([])
  const [deliveries, setDeliveries] = useState<Delivery[]>([])
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [termination, setTermination] = useState<{ termination_date: string; notes: string | null; termination_reason_id: string } | null>(null)
  const [err, setErr] = useState('')
  const [upload, setUpload] = useState<{ doc_type: string; file: File | null }>({ doc_type: '', file: null })

  async function loadDocs() {
    const { data } = await supabase.from('employee_documents').select('id, doc_type, file_path, created_at').eq('employee_id', id!).order('created_at', { ascending: false })
    setDocs(data ?? [])
  }

  useEffect(() => {
    if (!id) return
    (async () => {
      const [e, h, t, d, r, term] = await Promise.all([
        supabase.from('employees').select('*').eq('id', id).maybeSingle(),
        supabase.from('employee_history').select('id, event_type, from_value, to_value, effective_date, notes').eq('employee_id', id).order('effective_date', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('training_history_legacy').select('id, course_name, completed_at, score, workload_hours').eq('employee_id', id).order('completed_at', { ascending: false }),
        supabase.from('epi_deliveries').select('id, quantity, delivered_at, expires_at, status, epi_items(name, ca_number)').eq('employee_id', id).order('delivered_at', { ascending: false }),
        supabase.from('termination_reasons').select('id, name'),
        supabase.from('terminations').select('termination_date, notes, termination_reason_id').eq('employee_id', id).maybeSingle(),
      ])
      setEmp(e.data); setHist(h.data ?? []); setTrainings(t.data ?? [])
      setDeliveries((d.data ?? []) as unknown as Delivery[])
      setReasons(Object.fromEntries((r.data ?? []).map((x) => [x.id, x.name])))
      setTermination(term.data ?? null)
      const [ta, ce] = await Promise.all([
        supabase.from('training_assignments').select('id, status, progress_pct, due_date, completed_at, courses(title)').eq('employee_id', id).order('created_at', { ascending: false }),
        supabase.from('certificates').select('id, assignment_id, expires_at').eq('employee_id', id),
      ])
      setAssignments((ta.data ?? []) as unknown as Asg[]); setCerts(ce.data ?? [])
      setRefs(await loadRefs())
      loadDocs()
    })()
  }, [id])

  if (emp === undefined) return <p className="text-slate-500">Carregando…</p>
  if (emp === null) return <p>Colaborador não encontrado ou sem permissão de acesso.</p>

  const position = (pid: unknown) => refs.positions.find((p) => p.id === pid)?.title ?? '—'
  const describe = (v: Record<string, unknown> | null) => {
    if (!v) return ''
    if ('valor' in v) return String(v.valor)
    const parts: string[] = []
    if ('job_position_id' in v && v.job_position_id) parts.push(position(v.job_position_id))
    if ('team_id' in v && v.team_id) parts.push(teamLabel(refs, v.team_id as string))
    if ('salary' in v && v.salary !== null) parts.push(fmtMoney(v.salary as number))
    if ('termination_reason_id' in v) parts.push(reasons[v.termination_reason_id as string] ?? '')
    return parts.join(' · ')
  }

  async function sendDoc() {
    if (!upload.file || !upload.doc_type.trim()) return
    setErr('')
    const safe = upload.file.name.normalize('NFD').replace(/[^\w.-]+/g, '_')
    const path = `${id}/${Date.now()}_${safe}`
    const up = await supabase.storage.from('employee-documents').upload(path, upload.file)
    if (up.error) return setErr(up.error.message)
    const ins = await supabase.from('employee_documents').insert({ employee_id: id, doc_type: upload.doc_type.trim(), file_path: path })
    if (ins.error) return setErr(ins.error.message)
    setUpload({ doc_type: '', file: null }); loadDocs()
  }
  async function openDoc(path: string) {
    const { data, error } = await supabase.storage.from('employee-documents').createSignedUrl(path, 60)
    if (error) return setErr(error.message)
    window.open(data.signedUrl, '_blank')
  }

  const addr = (emp.address ?? {}) as Record<string, string>
  const addrText = [addr.street && `${addr.street}${addr.number ? ', ' + addr.number : ''}`, addr.district, addr.city && `${addr.city}${addr.state ? '/' + addr.state : ''}`, addr.cep].filter(Boolean).join(' · ')
  const info: [string, string][] = [
    ['CPF', fmtCpf(emp.cpf)], ['Matrícula', emp.registration_number ?? '—'], ['Nascimento', fmtDate(emp.birth_date)],
    ['E-mail', emp.email ?? '—'], ['Telefone', emp.phone ?? '—'], ['Endereço', addrText || '—'],
    ['Empresa', refs.companies.find((c) => c.id === emp.company_id)?.name ?? '—'], ['Cargo', position(emp.job_position_id)],
    ['Setor / Equipe', teamLabel(refs, emp.team_id)], ['Admissão', fmtDate(emp.hire_date)],
    ['Tempo de casa', tenure(emp.hire_date, emp.termination_date)],
  ]
  if (canEdit || hasRole('diretoria')) info.push(['Salário', fmtMoney(emp.salary)])
  if (emp.termination_date) info.push(['Desligamento', fmtDate(emp.termination_date)])
  if (termination) info.push(['Motivo da saída', reasons[termination.termination_reason_id] ?? '—'])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link to="/employees" className="text-sm text-slate-500 hover:underline">← Colaboradores</Link>
          <h1 className="text-2xl font-semibold">{emp.full_name}</h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-slate-600"><StatusBadge status={emp.status} /> {position(emp.job_position_id)}</div>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <Link to={`/employees/${id}/edit`} className="btn-secondary"><Pencil size={14} /> Editar</Link>
            {emp.status !== 'terminated' && <Link to={`/employees/${id}/termination`} className="btn-secondary text-red-700"><UserMinus size={14} /> Desligar</Link>}
          </div>
        )}
      </div>
      {emp.status === 'pending_setup' && <p className="rounded bg-orange-50 p-2 text-sm text-orange-800">Cadastro pendente: o colaborador está sem equipe ou a equipe está sem gestor.</p>}
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}

      <div className="flex gap-1 overflow-x-auto border-b">
        {TABS.filter((t) => t !== 'Turnover' || seesTurnover).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`whitespace-nowrap px-3 py-2 text-sm ${tab === t ? 'border-b-2 border-blue-600 font-medium text-blue-700' : 'text-slate-600'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Dados' && (
        <dl className="card grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {info.map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="text-sm">{v}</dd></div>)}
          {termination?.notes && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Observações do desligamento</dt><dd className="text-sm">{termination.notes}</dd></div>}
        </dl>
      )}

      {tab === 'Histórico' && (
        <ol className="card space-y-3">
          {hist.map((h) => (
            <li key={h.id} className="border-l-2 border-blue-200 pl-3">
              <div className="text-sm font-medium">{EVENT_LABELS[h.event_type] ?? h.event_type} <span className="font-normal text-slate-500">· {fmtDate(h.effective_date)}</span></div>
              <div className="text-sm text-slate-600">
                {describe(h.from_value) && <>{describe(h.from_value)} → </>}{describe(h.to_value)}
              </div>
              {h.notes && <div className="text-xs text-slate-500">{h.notes}</div>}
            </li>
          ))}
          {hist.length === 0 && <li className="text-sm text-slate-500">Sem eventos registrados.</li>}
        </ol>
      )}

      {tab === 'Documentos' && (
        <div className="card space-y-3">
          <ul className="divide-y text-sm">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center justify-between py-2">
                <span>{d.doc_type} <span className="text-slate-500">· {fmtDate(d.created_at)}</span></span>
                <button className="flex items-center gap-1 text-blue-700" onClick={() => openDoc(d.file_path)}><Download size={14} /> abrir</button>
              </li>
            ))}
            {docs.length === 0 && <li className="py-2 text-slate-500">Nenhum documento.</li>}
          </ul>
          {canEdit && (
            <div className="flex flex-wrap items-end gap-2 border-t pt-3">
              <div><label className="label">Tipo</label><input className="input" placeholder="Ex.: RG, contrato, ASO" value={upload.doc_type} onChange={(e) => setUpload({ ...upload, doc_type: e.target.value })} /></div>
              <input type="file" className="text-sm" onChange={(e) => setUpload({ ...upload, file: e.target.files?.[0] ?? null })} />
              <button className="btn" disabled={!upload.file || !upload.doc_type.trim()} onClick={sendDoc}><Upload size={14} /> Enviar</button>
            </div>
          )}
        </div>
      )}

      {tab === 'Treinamentos' && (
        <div className="space-y-3">
          <div className="card overflow-x-auto p-0">
            <table className="w-full">
              <thead><tr><th className="th">Curso na plataforma</th><th className="th">Prazo / conclusão</th><th className="th">Progresso</th><th className="th">Situação</th><th className="th">Certificado</th></tr></thead>
              <tbody>
                {assignments.map((a) => {
                  const cert = certs.find((c) => c.assignment_id === a.id)
                  return (
                    <tr key={a.id}>
                      <td className="td">{a.courses?.title}</td>
                      <td className="td">{a.status === 'completed' ? fmtDate(a.completed_at) : fmtDate(a.due_date)}</td>
                      <td className="td"><Progress pct={Number(a.progress_pct)} /></td>
                      <td className="td"><TStatusBadge status={a.status} /></td>
                      <td className="td">{cert ? <Link to={`/certificates/${cert.id}`} className="text-blue-700">{cert.expires_at ? `válido até ${fmtDate(cert.expires_at)}` : 'ver'}</Link> : '—'}</td>
                    </tr>
                  )
                })}
                {assignments.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Nenhum treinamento atribuído.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full">
              <thead><tr><th className="th">Histórico importado</th><th className="th">Conclusão</th><th className="th">Nota</th><th className="th">Carga horária</th></tr></thead>
              <tbody>
                {trainings.map((t) => <tr key={t.id}><td className="td">{t.course_name}</td><td className="td">{fmtDate(t.completed_at)}</td><td className="td">{t.score ?? '—'}</td><td className="td">{t.workload_hours ? `${t.workload_hours} h` : '—'}</td></tr>)}
                {trainings.length === 0 && <tr><td className="td text-slate-500" colSpan={4}>Sem histórico importado.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'EPIs' && (
        <>
        <Link to={`/epi/employee/${id}`} className="mb-2 inline-block text-sm text-blue-700">Abrir ficha de EPI (entregas, trocas, impressão) →</Link>
        <div className="card overflow-x-auto p-0">
          <table className="w-full">
            <thead><tr><th className="th">EPI</th><th className="th">CA</th><th className="th">Qtd.</th><th className="th">Entrega</th><th className="th">Vencimento</th></tr></thead>
            <tbody>
              {deliveries.map((d) => {
                const expired = d.status === 'active' && d.expires_at < new Date().toISOString().slice(0, 10)
                return <tr key={d.id}><td className="td">{d.epi_items?.name}</td><td className="td">{d.epi_items?.ca_number ?? '—'}</td><td className="td">{d.quantity}</td><td className="td">{fmtDate(d.delivered_at)}</td><td className={`td ${expired ? 'font-medium text-red-700' : ''}`}>{fmtDate(d.expires_at)}{expired && ' (vencido)'}</td></tr>
              })}
              {deliveries.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Nenhuma entrega de EPI.</td></tr>}
            </tbody>
          </table>
        </div>
        </>
      )}

      {tab === 'Turnover' && <div className="card text-sm text-slate-500">A análise de risco de saída com IA entra na Fase 7.</div>}
    </div>
  )
}
