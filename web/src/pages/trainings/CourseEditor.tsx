import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, Trash2, Plus } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { CONTENT_LABELS, STORAGE_PREFIX, uploadContent } from '../../lib/trainings'

type Course = {
  title: string; description: string; workload_hours: string; passing_score: string; validity_months: string
  is_mandatory: boolean; is_published: boolean; is_onboarding: boolean; onboarding_due_days: string
}
type Module = { id: string; title: string; content_type: string; content_url: string | null; body: string | null; position: number }
type Question = { id?: string; question: string; options: string[]; correct_option: number }

const EMPTY: Course = {
  title: '', description: '', workload_hours: '', passing_score: '70', validity_months: '', is_mandatory: false,
  is_published: false, is_onboarding: false, onboarding_due_days: '30',
}
const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')))

export default function CourseEditor() {
  const { id } = useParams()
  const nav = useNavigate()
  const { session } = useAuth()
  const [c, setC] = useState<Course>(EMPTY)
  const [modules, setModules] = useState<Module[]>([])
  const [assessment, setAssessment] = useState<{ id?: string; title: string; max_attempts: string }>({ title: 'Avaliação final', max_attempts: '3' })
  const [questions, setQuestions] = useState<Question[]>([])
  const [newMod, setNewMod] = useState({ title: '', content_type: 'text', url: '', body: '', file: null as File | null })
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    if (!id) return
    const [cr, m, s] = await Promise.all([
      supabase.from('courses').select('*').eq('id', id).single(),
      supabase.from('course_modules').select('id, title, content_type, content_url, body, position').eq('course_id', id).order('position'),
      supabase.from('assessments').select('id, title, max_attempts, assessment_questions(id, question, options, correct_option, position)').eq('course_id', id).maybeSingle(),
    ])
    const d = cr.data
    if (d) setC({
      title: d.title, description: d.description ?? '', workload_hours: d.workload_hours?.toString() ?? '', passing_score: String(d.passing_score),
      validity_months: d.validity_months?.toString() ?? '', is_mandatory: d.is_mandatory, is_published: d.is_published,
      is_onboarding: d.is_onboarding, onboarding_due_days: d.onboarding_due_days?.toString() ?? '30',
    })
    setModules(m.data ?? [])
    if (s.data) {
      setAssessment({ id: s.data.id, title: s.data.title, max_attempts: String(s.data.max_attempts) })
      setQuestions(((s.data.assessment_questions ?? []) as (Question & { position: number })[]).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)))
    }
  }
  useEffect(() => { load() }, [id])

  const msg = (e: { message: string } | null, okMsg: string) => { if (e) { setErr(e.message); setOk('') } else { setErr(''); setOk(okMsg) } }

  async function saveCourse(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const row = {
      title: c.title.trim(), description: c.description.trim() || null, workload_hours: num(c.workload_hours),
      passing_score: num(c.passing_score) ?? 70, validity_months: num(c.validity_months), is_mandatory: c.is_mandatory,
      is_published: c.is_published, is_onboarding: c.is_onboarding, onboarding_due_days: c.is_onboarding ? num(c.onboarding_due_days) : null,
    }
    if (id) {
      const { error } = await supabase.from('courses').update(row).eq('id', id)
      msg(error, 'Curso salvo')
    } else {
      const { data, error } = await supabase.from('courses').insert({ ...row, created_by: session!.user.id }).select('id').single()
      setBusy(false)
      if (error) return msg(error, '')
      return nav(`/trainings/courses/${data.id}/edit`, { replace: true })
    }
    setBusy(false)
  }

  async function addModule() {
    if (!id || !newMod.title.trim()) return
    setBusy(true); setErr('')
    try {
      let content_url: string | null = newMod.url.trim() || null
      if (newMod.file) content_url = await uploadContent(id, newMod.file)
      if ((newMod.content_type === 'video' || newMod.content_type === 'pdf' || newMod.content_type === 'link') && !content_url) throw new Error('Envie um arquivo ou informe o endereço')
      if (newMod.content_type === 'text' && !newMod.body.trim()) throw new Error('Escreva o conteúdo do texto')
      const position = (modules[modules.length - 1]?.position ?? 0) + 1
      const { error } = await supabase.from('course_modules').insert({
        course_id: id, title: newMod.title.trim(), content_type: newMod.content_type, content_url, body: newMod.body.trim() || null, position,
      })
      if (error) throw error
      setNewMod({ title: '', content_type: newMod.content_type, url: '', body: '', file: null })
      setOk('Módulo adicionado'); load()
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }
  async function moveModule(i: number, dir: -1 | 1) {
    const a = modules[i], b = modules[i + dir]
    if (!a || !b) return
    await supabase.from('course_modules').update({ position: b.position }).eq('id', a.id)
    await supabase.from('course_modules').update({ position: a.position }).eq('id', b.id)
    load()
  }
  async function deleteModule(m: Module) {
    if (!confirm(`Excluir o módulo "${m.title}"? O progresso de quem já concluiu este módulo também é removido.`)) return
    const { error } = await supabase.from('course_modules').delete().eq('id', m.id)
    if (!error && m.content_url?.startsWith(STORAGE_PREFIX)) await supabase.storage.from('training-content').remove([m.content_url.slice(STORAGE_PREFIX.length)])
    msg(error, 'Módulo excluído'); load()
  }

  async function saveAssessment() {
    if (!id) return
    for (const [i, q] of questions.entries()) {
      if (!q.question.trim()) return setErr(`Pergunta ${i + 1} sem enunciado`)
      if (q.options.filter((o) => o.trim()).length < 2) return setErr(`Pergunta ${i + 1}: informe ao menos 2 alternativas`)
      if (!q.options[q.correct_option]?.trim()) return setErr(`Pergunta ${i + 1}: marque a alternativa correta`)
    }
    setBusy(true); setErr('')
    const s = await supabase.from('assessments').upsert({
      ...(assessment.id ? { id: assessment.id } : {}), course_id: id, title: assessment.title.trim() || 'Avaliação', max_attempts: num(assessment.max_attempts) ?? 3,
    }, { onConflict: 'course_id' }).select('id').single()
    if (s.error) { setBusy(false); return msg(s.error, '') }
    const sid = s.data.id
    const keep = questions.filter((q) => q.id).map((q) => q.id!)
    const del = supabase.from('assessment_questions').delete().eq('assessment_id', sid)
    const { error: dErr } = keep.length ? await del.not('id', 'in', `(${keep.join(',')})`) : await del
    if (dErr) { setBusy(false); return msg(dErr, '') }
    for (const [i, q] of questions.entries()) {
      // Remove alternativas vazias mantendo o índice da correta
      const opts = q.options.map((o, j) => ({ o: o.trim(), j })).filter((x) => x.o)
      const row = { assessment_id: sid, question: q.question.trim(), options: opts.map((x) => x.o), correct_option: opts.findIndex((x) => x.j === q.correct_option), position: i + 1 }
      const { error } = q.id ? await supabase.from('assessment_questions').update(row).eq('id', q.id) : await supabase.from('assessment_questions').insert(row)
      if (error) { setBusy(false); return msg(error, '') }
    }
    setBusy(false); msg(null, 'Avaliação salva'); load()
  }
  async function deleteAssessment() {
    if (!assessment.id || !confirm('Excluir a avaliação? O curso passa a ser concluído só pelos módulos.')) return
    const { error } = await supabase.from('assessments').delete().eq('id', assessment.id)
    if (error) return msg({ message: error.message.includes('foreign key') ? 'Já existem tentativas registradas; a avaliação não pode ser excluída' : error.message }, '')
    setAssessment({ title: 'Avaliação final', max_attempts: '3' }); setQuestions([]); msg(null, 'Avaliação excluída')
  }

  const setQ = (i: number, patch: Partial<Question>) => setQuestions(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)))
  const check = (k: keyof Course, label: string) => (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c[k] as boolean} onChange={(e) => setC({ ...c, [k]: e.target.checked })} /> {label}</label>
  )

  return (
    <div className="max-w-4xl space-y-4">
      <Link to="/trainings/courses" className="text-sm text-slate-500 hover:underline">← Cursos</Link>
      <h1 className="text-2xl font-semibold">{id ? c.title || 'Curso' : 'Novo curso'}</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p className="rounded bg-green-50 p-2 text-sm text-green-800">{ok}</p>}

      <form onSubmit={saveCourse} className="card grid gap-3 md:grid-cols-4">
        <div className="md:col-span-4"><label className="label">Título *</label><input className="input" required value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} /></div>
        <div className="md:col-span-4"><label className="label">Descrição</label><textarea className="input" rows={2} value={c.description} onChange={(e) => setC({ ...c, description: e.target.value })} /></div>
        <div><label className="label">Carga horária (h)</label><input className="input" inputMode="decimal" value={c.workload_hours} onChange={(e) => setC({ ...c, workload_hours: e.target.value })} /></div>
        <div><label className="label">Nota mínima (%)</label><input className="input" inputMode="decimal" value={c.passing_score} onChange={(e) => setC({ ...c, passing_score: e.target.value })} /></div>
        <div><label className="label">Reciclagem (meses)</label><input className="input" inputMode="numeric" placeholder="sem validade" value={c.validity_months} onChange={(e) => setC({ ...c, validity_months: e.target.value })} /></div>
        <div className="flex flex-col justify-end gap-1">{check('is_mandatory', 'Obrigatório')}{check('is_published', 'Publicado')}</div>
        <div className="flex items-center gap-3 md:col-span-4">
          {check('is_onboarding', 'Integração: atribuir automaticamente a novos colaboradores')}
          {c.is_onboarding && <span className="flex items-center gap-1 text-sm">prazo <input className="input w-20" inputMode="numeric" value={c.onboarding_due_days} onChange={(e) => setC({ ...c, onboarding_due_days: e.target.value })} /> dias</span>}
        </div>
        <p className="text-xs text-slate-500 md:col-span-4">Só cursos publicados aparecem para os colaboradores e podem ser atribuídos.</p>
        <div className="md:col-span-4"><button className="btn" disabled={busy}>{id ? 'Salvar curso' : 'Criar curso e adicionar módulos'}</button></div>
      </form>

      {id && (
        <section className="card space-y-3">
          <h2 className="font-medium">Módulos</h2>
          <ol className="divide-y">
            {modules.map((m, i) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span><b>{i + 1}.</b> {m.title} <span className="text-slate-500">· {CONTENT_LABELS[m.content_type]}{m.content_url?.startsWith(STORAGE_PREFIX) ? ' (arquivo)' : ''}</span></span>
                <span className="flex gap-1">
                  <button type="button" aria-label="Subir" disabled={i === 0} onClick={() => moveModule(i, -1)}><ArrowUp size={16} /></button>
                  <button type="button" aria-label="Descer" disabled={i === modules.length - 1} onClick={() => moveModule(i, 1)}><ArrowDown size={16} /></button>
                  <button type="button" aria-label="Excluir" className="text-red-600" onClick={() => deleteModule(m)}><Trash2 size={16} /></button>
                </span>
              </li>
            ))}
            {modules.length === 0 && <li className="py-2 text-sm text-slate-500">Nenhum módulo.</li>}
          </ol>
          <div className="grid gap-2 border-t pt-3 md:grid-cols-4">
            <input className="input md:col-span-2" placeholder="Título do módulo" value={newMod.title} onChange={(e) => setNewMod({ ...newMod, title: e.target.value })} />
            <select className="input" value={newMod.content_type} onChange={(e) => setNewMod({ ...newMod, content_type: e.target.value, file: null, url: '' })}>
              {Object.entries(CONTENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button type="button" className="btn" disabled={busy || !newMod.title.trim()} onClick={addModule}><Plus size={14} /> Adicionar</button>
            {(newMod.content_type === 'video' || newMod.content_type === 'pdf') && (
              <div className="flex flex-wrap items-center gap-2 md:col-span-4 text-sm">
                <input type="file" accept={newMod.content_type === 'pdf' ? '.pdf' : 'video/*'} onChange={(e) => setNewMod({ ...newMod, file: e.target.files?.[0] ?? null })} />
                <span className="text-slate-500">ou endereço</span>
                <input className="input flex-1" placeholder={newMod.content_type === 'video' ? 'https://youtube.com/…' : 'https://…'} value={newMod.url} onChange={(e) => setNewMod({ ...newMod, url: e.target.value })} />
              </div>
            )}
            {newMod.content_type === 'link' && <input className="input md:col-span-4" placeholder="https://…" value={newMod.url} onChange={(e) => setNewMod({ ...newMod, url: e.target.value })} />}
            {(newMod.content_type === 'text' || newMod.content_type === 'link') && (
              <textarea className="input md:col-span-4" rows={5} placeholder={newMod.content_type === 'text' ? 'Conteúdo do módulo' : 'Orientações (opcional)'} value={newMod.body} onChange={(e) => setNewMod({ ...newMod, body: e.target.value })} />
            )}
          </div>
        </section>
      )}

      {id && (
        <section className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">Avaliação</h2>
            {assessment.id && <button type="button" className="text-sm text-red-600" onClick={deleteAssessment}>Excluir avaliação</button>}
          </div>
          <div className="grid gap-2 md:grid-cols-3">
            <input className="input md:col-span-2" value={assessment.title} onChange={(e) => setAssessment({ ...assessment, title: e.target.value })} />
            <label className="flex items-center gap-2 text-sm">Tentativas <input className="input w-20" inputMode="numeric" value={assessment.max_attempts} onChange={(e) => setAssessment({ ...assessment, max_attempts: e.target.value })} /></label>
          </div>
          {questions.map((q, i) => (
            <div key={q.id ?? `n${i}`} className="space-y-2 rounded border p-3">
              <div className="flex gap-2">
                <input className="input" placeholder={`Pergunta ${i + 1}`} value={q.question} onChange={(e) => setQ(i, { question: e.target.value })} />
                <button type="button" className="text-red-600" aria-label="Remover pergunta" onClick={() => setQuestions(questions.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
              </div>
              {q.options.map((o, j) => (
                <label key={j} className="flex items-center gap-2 text-sm">
                  <input type="radio" name={`correct-${i}`} checked={q.correct_option === j} onChange={() => setQ(i, { correct_option: j })} title="Alternativa correta" />
                  <input className="input" placeholder={`Alternativa ${j + 1}`} value={o} onChange={(e) => setQ(i, { options: q.options.map((x, k) => (k === j ? e.target.value : x)) })} />
                </label>
              ))}
              <button type="button" className="text-xs text-blue-700" onClick={() => setQ(i, { options: [...q.options, ''] })}>+ alternativa</button>
            </div>
          ))}
          <p className="text-xs text-slate-500">Marque a bolinha da alternativa correta. A correção é feita no servidor; o colaborador não vê o gabarito.</p>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => setQuestions([...questions, { question: '', options: ['', '', '', ''], correct_option: 0 }])}><Plus size={14} /> Pergunta</button>
            <button type="button" className="btn" disabled={busy || questions.length === 0} onClick={saveAssessment}>Salvar avaliação</button>
          </div>
        </section>
      )}
    </div>
  )
}
