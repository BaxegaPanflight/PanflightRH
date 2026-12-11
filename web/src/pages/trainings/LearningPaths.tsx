import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'

type Path = { id: string; title: string; description: string | null; learning_path_courses: { id: string; course_id: string; position: number }[] }
type Course = { id: string; title: string; is_published: boolean }

export default function LearningPaths() {
  const { session } = useAuth()
  const [paths, setPaths] = useState<Path[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [form, setForm] = useState({ title: '', description: '' })
  const [add, setAdd] = useState<Record<string, string>>({})
  const [err, setErr] = useState('')

  async function load() {
    const [p, c] = await Promise.all([
      supabase.from('learning_paths').select('id, title, description, learning_path_courses(id, course_id, position)').order('title'),
      supabase.from('courses').select('id, title, is_published').order('title'),
    ])
    setPaths((p.data ?? []) as Path[]); setCourses(c.data ?? [])
  }
  useEffect(() => { load() }, [])

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p
    if (error) setErr(error.message.includes('duplicate') ? 'Curso já está na trilha' : error.message.includes('foreign key') ? 'Trilha já atribuída a colaboradores; não pode ser excluída' : error.message)
    else { setErr(''); load() }
  }
  async function swap(a: Path['learning_path_courses'][number], b: Path['learning_path_courses'][number]) {
    await supabase.from('learning_path_courses').update({ position: b.position }).eq('id', a.id)
    await supabase.from('learning_path_courses').update({ position: a.position }).eq('id', b.id)
    load()
  }

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Trilhas de treinamento</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {paths.map((p) => {
        const items = [...(p.learning_path_courses ?? [])].sort((a, b) => a.position - b.position)
        return (
          <section key={p.id} className="card space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div><h2 className="font-medium">{p.title}</h2>{p.description && <p className="text-sm text-slate-500">{p.description}</p>}</div>
              <button className="text-xs text-red-600" onClick={() => confirm(`Excluir a trilha ${p.title}?`) && run(supabase.from('learning_paths').delete().eq('id', p.id))}>excluir</button>
            </div>
            <ol className="divide-y text-sm">
              {items.map((it, i) => {
                const c = courses.find((x) => x.id === it.course_id)
                return (
                  <li key={it.id} className="flex items-center justify-between py-1">
                    <span>{i + 1}. {c?.title} {c && !c.is_published && <span className="text-xs text-amber-700">(rascunho: não será atribuído)</span>}</span>
                    <span className="flex gap-1">
                      <button aria-label="Subir" disabled={i === 0} onClick={() => swap(it, items[i - 1])}><ArrowUp size={14} /></button>
                      <button aria-label="Descer" disabled={i === items.length - 1} onClick={() => swap(it, items[i + 1])}><ArrowDown size={14} /></button>
                      <button aria-label="Remover" className="text-red-600" onClick={() => run(supabase.from('learning_path_courses').delete().eq('id', it.id))}><Trash2 size={14} /></button>
                    </span>
                  </li>
                )
              })}
              {items.length === 0 && <li className="py-1 text-slate-500">Nenhum curso na trilha.</li>}
            </ol>
            <div className="flex gap-2">
              <select className="input" value={add[p.id] ?? ''} onChange={(e) => setAdd({ ...add, [p.id]: e.target.value })}>
                <option value="">Adicionar curso…</option>
                {courses.filter((c) => !items.some((i) => i.course_id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
              <button className="btn" disabled={!add[p.id]} onClick={() => {
                run(supabase.from('learning_path_courses').insert({ learning_path_id: p.id, course_id: add[p.id], position: (items[items.length - 1]?.position ?? 0) + 1 }))
                setAdd({ ...add, [p.id]: '' })
              }}>Adicionar</button>
            </div>
          </section>
        )
      })}
      <section className="card space-y-2">
        <h2 className="font-medium">Nova trilha</h2>
        <input className="input" placeholder="Título" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input className="input" placeholder="Descrição (opcional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <button className="btn" disabled={!form.title.trim()} onClick={() => {
          run(supabase.from('learning_paths').insert({ title: form.title.trim(), description: form.description.trim() || null, created_by: session!.user.id }))
          setForm({ title: '', description: '' })
        }}>Criar trilha</button>
      </section>
    </div>
  )
}
