import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fmtDate, loadRefs, type Refs } from '../../lib/employees'
import { T_STATUS_LABELS, SOURCE_LABELS, TStatusBadge, Progress } from '../../lib/trainings'

type Row = {
  id: string; status: string; progress_pct: number; due_date: string | null; completed_at: string | null; assignment_source: string | null
  employee_id: string; course_id: string | null; learning_path_id: string | null
  employees: { full_name: string; team_id: string | null } | null; courses: { title: string } | null; learning_paths: { title: string } | null
}

// manage = RH/TI (atribui e libera tentativas); sem manage = visão do gestor (só a equipe, via RLS)
export default function Assignments({ manage = true }: { manage?: boolean }) {
  const [rows, setRows] = useState<Row[]>([])
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([])
  const [paths, setPaths] = useState<{ id: string; title: string }[]>([])
  const [emps, setEmps] = useState<{ id: string; full_name: string }[]>([])
  const [f, setF] = useState({ status: '', course: '', team: '', q: '' })
  const [form, setForm] = useState({ what: 'course', item: '', target_type: 'employee', target: '', due: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function load() {
    const all: Row[] = []
    for (let from = 0; ; from += 1000) {
      const { data } = await supabase.from('training_assignments')
        .select('id, status, progress_pct, due_date, completed_at, assignment_source, employee_id, course_id, learning_path_id, employees(full_name, team_id), courses(title), learning_paths(title)')
        .order('due_date', { ascending: true, nullsFirst: false }).range(from, from + 999)
      all.push(...((data ?? []) as unknown as Row[]))
      if (!data || data.length < 1000) break
    }
    setRows(all)
  }
  useEffect(() => {
    load(); loadRefs().then(setRefs)
    if (manage) {
      supabase.from('courses').select('id, title').eq('is_published', true).order('title').then(({ data }) => setCourses(data ?? []))
      supabase.from('learning_paths').select('id, title').order('title').then(({ data }) => setPaths(data ?? []))
      supabase.from('employees').select('id, full_name').neq('status', 'terminated').order('full_name').then(({ data }) => setEmps(data ?? []))
    }
  }, [manage])

  const shown = useMemo(() => rows.filter((r) =>
    (!f.status || r.status === f.status) && (!f.course || r.course_id === f.course) && (!f.team || r.employees?.team_id === f.team)
    && (!f.q || (r.employees?.full_name ?? '').toLowerCase().includes(f.q.toLowerCase()))), [rows, f])
  const counts = Object.fromEntries(Object.keys(T_STATUS_LABELS).map((k) => [k, rows.filter((r) => r.status === k).length]))
  const courseOptions = useMemo(() => {
    const m = new Map<string, string>()
    rows.forEach((r) => r.course_id && m.set(r.course_id, r.courses?.title ?? ''))
    return [...m].sort((a, b) => a[1].localeCompare(b[1]))
  }, [rows])

  async function assign() {
    setMsg(null)
    const { data, error } = await supabase.rpc('assign_training', {
      _target_type: form.target_type, _target_id: form.target,
      _course_id: form.what === 'course' ? form.item : null, _learning_path_id: form.what === 'path' ? form.item : null,
      _due_date: form.due || null,
    })
    if (error) return setMsg({ ok: false, text: error.message })
    setMsg({ ok: true, text: data === 0 ? 'Nenhuma nova atribuição: os colaboradores já têm este treinamento em aberto (ou o alvo está vazio).' : `${data} atribuição(ões) criada(s).` })
    load()
  }
  async function resetAttempts(id: string) {
    if (!confirm('Liberar novas tentativas da avaliação para este colaborador?')) return
    const { error } = await supabase.rpc('reset_assessment_attempts', { _assignment_id: id })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: 'Tentativas liberadas.' })
  }

  const targets = form.target_type === 'employee' ? emps.map((e) => ({ id: e.id, label: e.full_name }))
    : form.target_type === 'job_position' ? refs.positions.map((p) => ({ id: p.id, label: p.title }))
    : refs.depts.map((d) => ({ id: d.id, label: d.name }))
  const items = form.what === 'course' ? courses : paths
  const teamName = (id: string | null | undefined) => refs.teams.find((t) => t.id === id)?.name ?? '—'

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{manage ? 'Atribuições de treinamento' : 'Treinamentos da equipe'}</h1>

      {manage && (
        <section className="card grid gap-2 md:grid-cols-6">
          <select className="input" value={form.what} onChange={(e) => setForm({ ...form, what: e.target.value, item: '' })}>
            <option value="course">Curso</option><option value="path">Trilha</option>
          </select>
          <select className="input md:col-span-2" value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })}>
            <option value="">{form.what === 'course' ? 'Curso publicado…' : 'Trilha…'}</option>
            {items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
          </select>
          <select className="input" value={form.target_type} onChange={(e) => setForm({ ...form, target_type: e.target.value, target: '' })}>
            <option value="employee">Colaborador</option><option value="job_position">Cargo</option><option value="department">Setor</option>
          </select>
          <select className="input md:col-span-2" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
            <option value="">Selecione…</option>{targets.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm md:col-span-2">Prazo <input type="date" className="input" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} /></label>
          <button className="btn md:col-span-2" disabled={!form.item || !form.target} onClick={assign}>Atribuir</button>
          <p className="text-xs text-slate-500 md:col-span-6">Cargo e setor atribuem a todos os colaboradores ativos do grupo, sem duplicar quem já tem o curso em aberto. Trilha vira um treinamento por curso.</p>
        </section>
      )}
      {msg && <p className={`rounded p-2 text-sm ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {Object.entries(T_STATUS_LABELS).map(([k, v]) => (
          <button key={k} onClick={() => setF({ ...f, status: f.status === k ? '' : k })} className={`card text-left ${f.status === k ? 'ring-2 ring-blue-500' : ''}`}>
            <div className="text-xs text-slate-500">{v}</div><div className="text-2xl font-semibold">{counts[k]}</div>
          </button>
        ))}
      </div>

      <div className="card grid gap-2 md:grid-cols-3">
        <input className="input" placeholder="Colaborador" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <select className="input" value={f.course} onChange={(e) => setF({ ...f, course: e.target.value })}>
          <option value="">Todos os cursos</option>{courseOptions.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
        </select>
        <select className="input" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}>
          <option value="">Todas as equipes</option>{refs.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Colaborador</th><th className="th">Curso</th><th className="th">Equipe</th><th className="th">Prazo</th><th className="th">Progresso</th><th className="th">Situação</th>{manage && <th className="th"></th>}</tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td className="td"><Link to={`/employees/${r.employee_id}`} className="text-blue-700 hover:underline">{r.employees?.full_name}</Link></td>
                <td className="td">{r.courses?.title}{r.learning_paths && <div className="text-xs text-slate-500">Trilha: {r.learning_paths.title}</div>}
                  {r.assignment_source && <div className="text-xs text-slate-400">{SOURCE_LABELS[r.assignment_source]}</div>}</td>
                <td className="td">{teamName(r.employees?.team_id)}</td>
                <td className="td">{r.status === 'completed' ? `concluído ${fmtDate(r.completed_at)}` : fmtDate(r.due_date)}</td>
                <td className="td"><Progress pct={Number(r.progress_pct)} /></td>
                <td className="td"><TStatusBadge status={r.status} /></td>
                {manage && <td className="td">{r.status !== 'completed' && <button className="text-xs text-blue-700" onClick={() => resetAttempts(r.id)}>liberar tentativas</button>}</td>}
              </tr>
            ))}
            {shown.length === 0 && <tr><td className="td text-slate-500" colSpan={7}>Nenhum treinamento.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
