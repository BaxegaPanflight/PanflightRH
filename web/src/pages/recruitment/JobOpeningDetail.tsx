import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Pencil, Upload, Sparkles, Loader2, Ban } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { JOB_STATUS_LABELS, STAGE_LABELS, StageBadge, ScoreBadge, uploadResume, screenApplications } from '../../lib/recruitment'

type Opening = { id: string; title: string; status: string; requirements: string; desired_profile: string | null; close_reason: string | null; closed_at: string | null; job_positions: { title: string } | null }
type App = { source?: string;
  id: string; stage: string; ai_score: number | null; ai_summary: string | null; ai_status: string | null; ai_error: string | null
  resume_text: string | null; created_at: string; candidates: { full_name: string; email: string | null } | null
}

export default function JobOpeningDetail() {
  const { id } = useParams()
  const { hasRole } = useAuth()
  const canEdit = hasRole('ti', 'rh')
  const [job, setJob] = useState<Opening | null>(null)
  const [apps, setApps] = useState<App[]>([])
  const [stage, setStage] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState('')
  const [msgs, setMsgs] = useState<string[]>([])

  async function load() {
    const [j, a] = await Promise.all([
      supabase.from('job_openings').select('id, title, status, requirements, desired_profile, close_reason, closed_at, job_positions(title)').eq('id', id!).single(),
      supabase.from('candidate_applications')
        .select('id, stage, ai_score, ai_summary, ai_status, ai_error, resume_text, source, created_at, candidates(full_name, email)')
        .eq('job_opening_id', id!),
    ])
    setJob(j.data as unknown as Opening)
    setApps((a.data ?? []) as unknown as App[])
  }
  useEffect(() => { load() }, [id])

  async function cancelJob() {
    const reason = prompt('Motivo do cancelamento da vaga:')
    if (reason === null) return
    const { error } = await supabase.rpc('cancel_job_opening', { _job_opening_id: id, _reason: reason })
    if (error) alert(error.message); else load()
  }

  // Ranqueado por nota da IA; sem nota ficam no fim
  const list = useMemo(() => apps.filter((a) => !stage || a.stage === stage)
    .sort((x, y) => (y.ai_score ?? -1) - (x.ai_score ?? -1) || x.created_at.localeCompare(y.created_at)), [apps, stage])

  async function onFiles(files: FileList | null) {
    if (!files?.length) return
    const errs: string[] = []
    const arr = Array.from(files)
    for (let i = 0; i < arr.length; i++) {
      setBusy(`Enviando ${i + 1} de ${arr.length}…`)
      const e = await uploadResume(id!, arr[i])
      if (e) errs.push(e)
    }
    setBusy(''); setMsgs(errs.length ? errs : [`${arr.length} currículo(s) enviado(s). Clique em "Triar com IA".`]); load()
  }

  async function screen(ids: string[]) {
    if (!ids.length) return
    setBusy(`Triando 0 de ${ids.length}…`)
    const errs = await screenApplications(ids, (n) => setBusy(`Triando ${n} de ${ids.length}…`))
    setBusy(''); setSel(new Set())
    setMsgs(errs.length ? errs : [`${ids.length} currículo(s) triado(s).`]); load()
  }

  if (!job) return <p className="text-slate-500">Carregando…</p>
  const readyToScreen = apps.filter((a) => a.resume_text && ['received', 'screened', 'interview'].includes(a.stage) && a.ai_status !== 'done').map((a) => a.id)
  const toggle = (aid: string) => { const s = new Set(sel); if (s.has(aid)) s.delete(aid); else s.add(aid); setSel(s) }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link to="/recruitment/job-openings" className="text-sm text-slate-500 hover:underline">← Vagas</Link>
          <h1 className="text-2xl font-semibold">{job.title}</h1>
          <p className="text-sm text-slate-600">{job.job_positions?.title} · {JOB_STATUS_LABELS[job.status]}</p>
        </div>
        {canEdit && <div className="flex gap-2">
          {['draft', 'open'].includes(job.status) && <button className="btn-secondary text-red-700" onClick={cancelJob}><Ban size={14} /> Cancelar vaga</button>}
          {job.status !== 'cancelled' && <Link to={`/recruitment/job-openings/${id}/edit`} className="btn-secondary"><Pencil size={14} /> Editar vaga</Link>}
        </div>}
      </div>

      {job.close_reason && <p className={`rounded p-2 text-sm ${job.status === 'cancelled' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}>{JOB_STATUS_LABELS[job.status]} em {job.closed_at ? new Date(job.closed_at + 'T00:00').toLocaleDateString('pt-BR') : '—'}: {job.close_reason}</p>}
      <details className="card">
        <summary className="cursor-pointer text-sm font-medium">Requisitos e perfil desejado</summary>
        <div className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{job.requirements}</div>
        {job.desired_profile && <div className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{job.desired_profile}</div>}
      </details>

      {canEdit && (
        <div className="card flex flex-wrap items-center gap-2">
          <label className={`btn-secondary cursor-pointer ${busy ? 'pointer-events-none opacity-50' : ''}`}>
            <Upload size={14} /> Enviar currículos (PDF/DOCX)
            <input type="file" multiple accept=".pdf,.docx" className="hidden" onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
          </label>
          <button className="btn" disabled={!!busy || readyToScreen.length === 0} onClick={() => screen(readyToScreen)}>
            <Sparkles size={14} /> Triar com IA ({readyToScreen.length} pendentes)
          </button>
          {sel.size > 0 && <button className="btn-secondary" disabled={!!busy} onClick={() => screen([...sel])}>Triar/retriar selecionados ({sel.size})</button>}
          {busy && <span className="flex items-center gap-1 text-sm text-slate-600"><Loader2 size={14} className="animate-spin" /> {busy}</span>}
        </div>
      )}
      {msgs.length > 0 && (
        <ul className="rounded bg-slate-100 p-2 text-sm">{msgs.map((m, i) => <li key={i}>{m}</li>)}</ul>
      )}
      <p className="text-xs text-slate-500">A nota da IA é só uma recomendação. Aprovar, reprovar e contratar são decisões do RH.</p>

      <div className="flex flex-wrap gap-1">
        {[['', `Todos (${apps.length})`], ...Object.entries(STAGE_LABELS).map(([k, v]) => [k, `${v} (${apps.filter((a) => a.stage === k).length})`])].map(([k, v]) => (
          <button key={k} onClick={() => setStage(k)} className={`rounded-md px-3 py-1 text-sm ${stage === k ? 'bg-blue-600 text-white' : 'border bg-white text-slate-700'}`}>{v}</button>
        ))}
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr>{canEdit && <th className="th w-8"></th>}<th className="th">Nota</th><th className="th">Candidato</th><th className="th">Resumo da IA</th><th className="th">Etapa</th></tr></thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id} className="align-top hover:bg-slate-50">
                {canEdit && <td className="td"><input type="checkbox" checked={sel.has(a.id)} onChange={() => toggle(a.id)} disabled={!a.resume_text} /></td>}
                <td className="td"><ScoreBadge score={a.ai_score} /></td>
                <td className="td">
                  <Link to={`/recruitment/applications/${a.id}`} className="font-medium text-blue-700 hover:underline">{a.candidates?.full_name}</Link>
                  {a.candidates?.email && <div className="text-xs text-slate-500">{a.candidates.email}</div>}
                  {a.source === 'site' && <span className="rounded bg-blue-100 px-1.5 text-xs text-blue-800">via site</span>}
                </td>
                <td className="td max-w-xl text-slate-600">
                  {a.ai_status === 'error' ? <span className="text-red-700">{a.ai_error}</span>
                    : a.ai_status === 'processing' ? 'Em triagem…'
                    : a.ai_summary ?? (a.resume_text ? 'Aguardando triagem' : 'Lendo currículo…')}
                </td>
                <td className="td"><StageBadge stage={a.stage} /></td>
              </tr>
            ))}
            {list.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Nenhum candidato.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
