import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FileText } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate, loadRefs, validCpf, type Refs } from '../../lib/employees'
import { STAGE_LABELS, StageBadge, ScoreBadge, openResume, screenApplications } from '../../lib/recruitment'

type App = {
  id: string; stage: string; resume_path: string; resume_text: string | null; ai_score: number | null; ai_summary: string | null
  ai_strengths: string[] | null; ai_gaps: string[] | null; ai_model: string | null; ai_screened_at: string | null
  ai_status: string | null; ai_error: string | null; hr_notes: string | null; hr_decision_at: string | null; job_opening_id: string
  candidate_id: string
  candidates: { full_name: string; email: string | null; phone: string | null; cpf: string | null } | null
  job_openings: { title: string; job_position_id: string; department_id: string | null } | null
}
type Hist = { id: string; from_stage: string | null; to_stage: string; notes: string | null; created_at: string }

export default function ApplicationDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { hasRole } = useAuth()
  const canEdit = hasRole('ti', 'rh')
  const [app, setApp] = useState<App | null>(null)
  const [hist, setHist] = useState<Hist[]>([])
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [cand, setCand] = useState({ full_name: '', email: '', phone: '', cpf: '' })
  const [notes, setNotes] = useState('')
  const [hire, setHire] = useState<{ open: boolean; team_id: string; job_position_id: string; hire_date: string; close_job: boolean }>({ open: false, close_job: true, team_id: '', job_position_id: '', hire_date: new Date().toISOString().slice(0, 10) })
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const [a, h] = await Promise.all([
      supabase.from('candidate_applications')
        .select('*, candidates(full_name, email, phone, cpf), job_openings(title, job_position_id, department_id)').eq('id', id!).single(),
      supabase.from('application_stage_history').select('id, from_stage, to_stage, notes, created_at').eq('application_id', id!).order('created_at', { ascending: false }),
    ])
    const d = a.data as unknown as App
    setApp(d); setHist(h.data ?? [])
    if (d) {
      const c = d.candidates
      setCand({ full_name: c?.full_name ?? '', email: c?.email ?? '', phone: c?.phone ?? '', cpf: c?.cpf ?? '' })
      setNotes(d.hr_notes ?? '')
      setHire((x) => ({ ...x, job_position_id: d.job_openings?.job_position_id ?? '' }))
    }
  }
  useEffect(() => { load(); loadRefs().then(setRefs) }, [id])

  async function act(p: PromiseLike<{ error: { message: string } | null }>, msg: string) {
    setBusy(true); setErr(''); setOk('')
    const { error } = await p
    setBusy(false)
    if (error) setErr(error.message); else { setOk(msg); load() }
  }

  if (!app) return <p className="text-slate-500">Carregando…</p>
  const decided = ['rejected', 'hired'].includes(app.stage)

  const saveCandidate = () => act(supabase.from('candidates').update({
    full_name: cand.full_name.trim(), email: cand.email.trim().toLowerCase() || null, phone: cand.phone.trim() || null,
    cpf: cand.cpf.replace(/\D/g, '') || null,
  }).eq('id', app.candidate_id), 'Dados do candidato salvos')
  const move = (to: string) => act(supabase.rpc('move_application_stage', { _application_id: id, _to_stage: to, _notes: notes.trim() || null }),
    `Etapa alterada para ${STAGE_LABELS[to]}`)

  async function doHire() {
    if (!validCpf(cand.cpf)) return setErr('Informe um CPF válido do candidato para contratar')
    if (!hire.job_position_id || !hire.hire_date) return setErr('Informe cargo e data de admissão')
    setBusy(true); setErr('')
    await supabase.from('candidates').update({ full_name: cand.full_name.trim(), email: cand.email.trim().toLowerCase() || null, phone: cand.phone.trim() || null }).eq('id', app!.candidate_id)
    const { data, error } = await supabase.rpc('hire_candidate', {
      _application_id: id, _team_id: hire.team_id || null, _job_position_id: hire.job_position_id, _hire_date: hire.hire_date, _cpf: cand.cpf, _close_job: hire.close_job,
    })
    setBusy(false)
    if (error) return setErr(error.message)
    nav(`/employees/${data}`)
  }
  async function rescreen() {
    setBusy(true); setErr('')
    const errs = await screenApplications([app!.id])
    setBusy(false)
    if (errs.length) setErr(errs.join('; ')); else load()
  }

  return (
    <div className="space-y-4">
      <div>
        <Link to={`/recruitment/job-openings/${app.job_opening_id}`} className="text-sm text-slate-500 hover:underline">← {app.job_openings?.title}</Link>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">{app.candidates?.full_name} <StageBadge stage={app.stage} /></h1>
      </div>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p className="rounded bg-green-50 p-2 text-sm text-green-800">{ok}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Avaliação da IA</h2>
            <ScoreBadge score={app.ai_score} />
          </div>
          {app.ai_status === 'error' && <p className="text-sm text-red-700">{app.ai_error}</p>}
          {app.ai_summary ? (
            <>
              <p className="text-sm text-slate-700">{app.ai_summary}</p>
              <div>
                <h3 className="text-xs font-semibold uppercase text-green-700">Pontos fortes</h3>
                <ul className="list-disc pl-5 text-sm">{(app.ai_strengths ?? []).map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase text-amber-700">Lacunas</h3>
                <ul className="list-disc pl-5 text-sm">{(app.ai_gaps ?? []).map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
              <p className="text-xs text-slate-500">Triado em {fmtDate(app.ai_screened_at)} · {app.ai_model}. Recomendação: a decisão é do RH.</p>
            </>
          ) : <p className="text-sm text-slate-500">{app.resume_text ? 'Ainda não triado.' : 'Currículo ainda sem texto extraído.'}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => openResume(app.resume_path).catch((e) => setErr(e.message))}><FileText size={14} /> Abrir currículo</button>
            {canEdit && !decided && app.resume_text && <button className="btn-secondary" disabled={busy} onClick={rescreen}>{app.ai_summary ? 'Triar novamente' : 'Triar com IA'}</button>}
          </div>
        </section>

        <section className="card space-y-3">
          <h2 className="font-medium">Candidato</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="label">Nome</label><input className="input" value={cand.full_name} disabled={!canEdit} onChange={(e) => setCand({ ...cand, full_name: e.target.value })} /></div>
            <div><label className="label">E-mail</label><input className="input" value={cand.email} disabled={!canEdit} onChange={(e) => setCand({ ...cand, email: e.target.value })} /></div>
            <div><label className="label">Telefone</label><input className="input" value={cand.phone} disabled={!canEdit} onChange={(e) => setCand({ ...cand, phone: e.target.value })} /></div>
            <div><label className="label">CPF</label><input className="input" value={cand.cpf} disabled={!canEdit} onChange={(e) => setCand({ ...cand, cpf: e.target.value })} /></div>
          </div>
          {canEdit && <button className="btn-secondary" disabled={busy || !cand.full_name.trim()} onClick={saveCandidate}>Salvar dados</button>}
        </section>
      </div>

      {canEdit && !decided && (
        <section className="card space-y-3">
          <h2 className="font-medium">Decisão do RH</h2>
          <textarea className="input" rows={2} placeholder="Observações (vão para o histórico)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {app.stage !== 'interview' && <button className="btn-secondary" disabled={busy} onClick={() => move('interview')}>Chamar para entrevista</button>}
            {app.stage !== 'approved' && <button className="btn bg-green-600 hover:bg-green-700" disabled={busy} onClick={() => move('approved')}>Aprovar</button>}
            <button className="btn bg-red-600 hover:bg-red-700" disabled={busy} onClick={() => confirm('Reprovar este candidato?') && move('rejected')}>Reprovar</button>
            <button className="btn-secondary" disabled={busy} onClick={() => setHire({ ...hire, open: !hire.open })}>Contratar…</button>
          </div>
          {hire.open && (
            <div className="grid gap-2 border-t pt-3 md:grid-cols-4">
              <div><label className="label">Cargo *</label>
                <select className="input" value={hire.job_position_id} onChange={(e) => setHire({ ...hire, job_position_id: e.target.value })}>
                  <option value="">Selecione…</option>{refs.positions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select></div>
              <div><label className="label">Equipe</label>
                <select className="input" value={hire.team_id} onChange={(e) => setHire({ ...hire, team_id: e.target.value })}>
                  <option value="">—</option>
                  {refs.teams.filter((t) => !app.job_openings?.department_id || t.department_id === app.job_openings.department_id)
                    .map((t) => <option key={t.id} value={t.id}>{refs.depts.find((d) => d.id === t.department_id)?.name} / {t.name}</option>)}
                </select></div>
              <div><label className="label">Admissão *</label><input type="date" className="input" value={hire.hire_date} onChange={(e) => setHire({ ...hire, hire_date: e.target.value })} /></div>
              <div className="flex items-end"><button className="btn w-full" disabled={busy} onClick={doHire}>Confirmar contratação</button></div>
              <label className="flex items-center gap-2 text-sm md:col-span-4"><input type="checkbox" checked={hire.close_job} onChange={(e) => setHire({ ...hire, close_job: e.target.checked })} /> Finalizar a vaga após esta contratação (desmarque se ainda houver outras posições)</label>
              <p className="text-xs text-slate-500 md:col-span-4">Cria o colaborador com os dados do candidato (CPF obrigatório). Depois complete a ficha em Colaboradores.</p>
            </div>
          )}
        </section>
      )}

      <section className="card">
        <h2 className="mb-2 font-medium">Histórico de etapas</h2>
        <ul className="space-y-1 text-sm">
          {hist.map((h) => (
            <li key={h.id}>{fmtDate(h.created_at)}: {h.from_stage ? STAGE_LABELS[h.from_stage] : '—'} → <b>{STAGE_LABELS[h.to_stage]}</b>{h.notes && <span className="text-slate-500"> · {h.notes}</span>}</li>
          ))}
          {hist.length === 0 && <li className="text-slate-500">Sem mudanças de etapa feitas pelo RH.</li>}
        </ul>
      </section>
    </div>
  )
}
