import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'

type Data = {
  title: string; max_attempts: number; attempts_used: number; passing_score: number
  questions: { id: string; question: string; options: string[] }[]
}
type Result = { score: number; passed: boolean; passing_score: number; attempts_left: number; certificate_id: string | null }

export default function Assessment() {
  const { assignmentId } = useParams()
  const [d, setD] = useState<Data | null>(null)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [res, setRes] = useState<Result | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data, error } = await supabase.rpc('get_assessment_for_attempt', { _assignment_id: assignmentId })
    if (error) setErr(error.message); else setD(data)
  }
  useEffect(() => { load() }, [assignmentId])

  async function submit() {
    if (!d) return
    if (d.questions.some((q) => answers[q.id] === undefined)) return setErr('Responda todas as perguntas')
    if (!confirm('Enviar respostas? Esta tentativa será contada.')) return
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('submit_assessment_attempt', { _assignment_id: assignmentId, _answers: answers })
    setBusy(false)
    if (error) return setErr(error.message)
    setRes(data); setAnswers({}); window.scrollTo(0, 0); load()
  }

  if (err && !d) return <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>
  if (!d) return <p className="text-slate-500">Carregando…</p>
  const left = d.max_attempts - d.attempts_used

  return (
    <div className="max-w-2xl space-y-4">
      <Link to={`/my-trainings/${assignmentId}`} className="text-sm text-slate-500 hover:underline">← Voltar ao curso</Link>
      <h1 className="text-2xl font-semibold">{d.title}</h1>
      <p className="text-sm text-slate-600">Nota mínima {Number(d.passing_score)}% · tentativas restantes: {left} de {d.max_attempts}</p>

      {res && (
        <div className={`rounded p-3 ${res.passed ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-900'}`}>
          <div className="text-lg font-semibold">Nota {Number(res.score)}% · {res.passed ? 'Aprovado!' : 'Não aprovado'}</div>
          {res.passed ? <Link to="/my-certificates" className="underline">Ver meu certificado</Link>
            : res.attempts_left > 0 ? <span>Revise o conteúdo e tente novamente.</span> : <span>Você usou todas as tentativas. Procure o RH.</span>}
        </div>
      )}
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}

      {!res?.passed && left > 0 && (
        <>
          {d.questions.map((q, i) => (
            <fieldset key={q.id} className="card space-y-2">
              <legend className="font-medium">{i + 1}. {q.question}</legend>
              {q.options.map((o, j) => (
                <label key={j} className="flex items-start gap-2 text-sm">
                  <input type="radio" name={q.id} className="mt-1" checked={answers[q.id] === j} onChange={() => setAnswers({ ...answers, [q.id]: j })} /> {o}
                </label>
              ))}
            </fieldset>
          ))}
          <button className="btn" disabled={busy} onClick={submit}>{busy ? 'Enviando…' : 'Enviar respostas'}</button>
        </>
      )}
    </div>
  )
}
