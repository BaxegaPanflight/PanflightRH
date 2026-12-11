import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, Circle, ExternalLink } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { TStatusBadge, Progress, contentUrl, embedUrl } from '../../lib/trainings'

type Module = { id: string; title: string; content_type: string; content_url: string | null; body: string | null; position: number }
type A = { id: string; status: string; progress_pct: number; course_id: string; courses: { title: string; description: string | null } | null }

export default function TrainingPlayer() {
  const { assignmentId } = useParams()
  const [a, setA] = useState<A | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [done, setDone] = useState<Set<string>>(new Set())
  const [cur, setCur] = useState(0)
  const [url, setUrl] = useState<string | null>(null)
  const [hasAssessment, setHasAssessment] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data } = await supabase.from('training_assignments').select('id, status, progress_pct, course_id, courses(title, description)').eq('id', assignmentId!).single()
    const asg = data as unknown as A
    setA(asg)
    if (!asg) return
    const [m, p, s] = await Promise.all([
      supabase.from('course_modules').select('id, title, content_type, content_url, body, position').eq('course_id', asg.course_id).order('position'),
      supabase.from('module_progress').select('module_id, completed_at').eq('assignment_id', asg.id),
      supabase.from('assessments').select('id').eq('course_id', asg.course_id).maybeSingle(),
    ])
    const mods = m.data ?? []
    const d = new Set((p.data ?? []).filter((x) => x.completed_at).map((x) => x.module_id))
    setModules(mods); setDone(d); setHasAssessment(!!s.data)
    return { mods, d }
  }
  useEffect(() => {
    load().then((r) => { if (r) { const i = r.mods.findIndex((m) => !r.d.has(m.id)); setCur(i < 0 ? 0 : i) } })
  }, [assignmentId])

  const mod = modules[cur]
  useEffect(() => {
    setUrl(null)
    if (mod?.content_url) contentUrl(mod.content_url).then(setUrl).catch((e) => setErr(e.message))
  }, [mod?.id])

  async function complete() {
    if (!mod) return
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('complete_module', { _assignment_id: assignmentId, _module_id: mod.id })
    setBusy(false)
    if (error) return setErr(error.message)
    await load()
    if (cur < modules.length - 1) setCur(cur + 1)
  }

  if (!a) return <p className="text-slate-500">Carregando…</p>
  const allDone = modules.length > 0 && modules.every((m) => done.has(m.id))
  const embed = mod?.content_type === 'video' && url ? embedUrl(url) : null

  return (
    <div className="space-y-4">
      <div>
        <Link to="/my-trainings" className="text-sm text-slate-500 hover:underline">← Meus treinamentos</Link>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">{a.courses?.title} <TStatusBadge status={a.status} /></h1>
        <div className="mt-1 flex items-center gap-2 text-sm text-slate-600"><Progress pct={Number(a.progress_pct)} /> {Math.round(Number(a.progress_pct))}%</div>
      </div>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}

      <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
        <ol className="card space-y-1 p-2">
          {modules.map((m, i) => (
            <li key={m.id}>
              <button onClick={() => setCur(i)} className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm ${i === cur ? 'bg-blue-50 font-medium' : 'hover:bg-slate-50'}`}>
                {done.has(m.id) ? <CheckCircle2 size={16} className="shrink-0 text-green-600" /> : <Circle size={16} className="shrink-0 text-slate-300" />} {m.title}
              </button>
            </li>
          ))}
          {hasAssessment && (
            <li className="border-t pt-1">
              {allDone && a.status !== 'completed'
                ? <Link to={`/my-trainings/${a.id}/assessment`} className="block rounded bg-blue-600 px-2 py-1 text-center text-sm text-white">Fazer avaliação</Link>
                : <span className="block px-2 py-1 text-sm text-slate-400">Avaliação {a.status === 'completed' ? '(aprovado)' : '(após os módulos)'}</span>}
            </li>
          )}
        </ol>

        <section className="card space-y-3">
          {!mod && <p className="text-slate-500">Este curso ainda não tem conteúdo.</p>}
          {mod && (
            <>
              <h2 className="text-lg font-medium">{mod.title}</h2>
              {mod.content_type === 'video' && url && (embed
                ? <div className="aspect-video"><iframe src={embed} className="h-full w-full rounded" allowFullScreen title={mod.title} /></div>
                : <video src={url} controls className="w-full rounded bg-black" />)}
              {mod.content_type === 'pdf' && url && (
                <>
                  <iframe src={url} className="h-[70vh] w-full rounded border" title={mod.title} />
                  <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-blue-700"><ExternalLink size={14} /> Abrir PDF em nova aba</a>
                </>
              )}
              {mod.content_type === 'link' && url && <a href={url} target="_blank" rel="noreferrer" className="btn-secondary"><ExternalLink size={14} /> Abrir conteúdo</a>}
              {mod.body && <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{mod.body}</div>}
              <div className="flex flex-wrap gap-2 border-t pt-3">
                {!done.has(mod.id) && a.status !== 'completed'
                  ? <button className="btn" disabled={busy} onClick={complete}>Concluir módulo</button>
                  : <span className="flex items-center gap-1 text-sm text-green-700"><CheckCircle2 size={16} /> Módulo concluído</span>}
                {cur < modules.length - 1 && <button className="btn-secondary" onClick={() => setCur(cur + 1)}>Próximo →</button>}
              </div>
            </>
          )}
          {a.status === 'completed' && <p className="rounded bg-green-50 p-2 text-sm text-green-800">Treinamento concluído. <Link to="/my-certificates" className="underline">Ver certificado</Link></p>}
        </section>
      </div>
    </div>
  )
}
