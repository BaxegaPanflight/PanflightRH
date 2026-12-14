import { useEffect, useState } from 'react'
import { CheckCircle2, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Job = { id: string; title: string; department: string | null; requirements: string; desired_profile: string | null }

// Página pública "Trabalhe conosco": candidato envia dados e currículo sem login
export default function Careers() {
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [f, setF] = useState({ full_name: '', phone: '', email: '', job_opening_id: new URLSearchParams(location.search).get('vaga') ?? '', consent: false, website: '' })
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => { supabase.rpc('public_open_jobs').then(({ data }) => setJobs((data ?? []) as Job[])) }, [])
  const job = jobs?.find((j) => j.id === f.job_opening_id)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!file) return setErr('Anexe o currículo')
    if (file.size > 10 * 1024 * 1024) return setErr('O currículo deve ter até 10 MB')
    const fd = new FormData()
    fd.append('full_name', f.full_name); fd.append('phone', f.phone); fd.append('email', f.email)
    fd.append('job_opening_id', f.job_opening_id); fd.append('website', f.website)
    if (f.consent) fd.append('consent', 'on')
    fd.append('resume', file)
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('public-apply', { body: fd })
    setBusy(false)
    if (error) {
      let msg = 'Não foi possível enviar. Tente novamente.'
      try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg } catch { /* mantém padrão */ }
      return setErr(msg)
    }
    if (data?.error) return setErr(data.error)
    setDone(true)
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 sm:py-10">
      <div>
        <h1 className="text-2xl font-semibold">Trabalhe conosco — Panflight</h1>
        <p className="text-sm text-slate-600">Escolha a vaga, preencha seus dados e envie seu currículo.</p>
      </div>
      {done ? (
        <div className="card flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 text-green-700" />
          <div><p className="font-medium">Currículo recebido!</p><p className="text-sm text-slate-600">Obrigado pelo interesse. Nossa equipe de RH vai analisar e entrará em contato se o seu perfil for selecionado.</p></div>
        </div>
      ) : jobs && jobs.length === 0 ? (
        <div className="card text-sm text-slate-600">No momento não há vagas abertas. Volte em breve!</div>
      ) : (
        <form className="card space-y-3" onSubmit={submit}>
          <div><label className="label">Função desejada *</label>
            <select className="input" required value={f.job_opening_id} onChange={(e) => setF({ ...f, job_opening_id: e.target.value })}>
              <option value="">{jobs ? 'Selecione a vaga' : 'Carregando vagas…'}</option>
              {jobs?.map((j) => <option key={j.id} value={j.id}>{j.title}{j.department ? ` — ${j.department}` : ''}</option>)}
            </select>
          </div>
          {job && (
            <details className="rounded bg-slate-50 p-2 text-sm">
              <summary className="cursor-pointer font-medium">Ver requisitos da vaga</summary>
              <div className="mt-1 whitespace-pre-wrap text-slate-700">{job.requirements}</div>
              {job.desired_profile && <div className="mt-1 whitespace-pre-wrap text-slate-600">{job.desired_profile}</div>}
            </details>
          )}
          <div><label className="label">Nome completo *</label><input className="input" required maxLength={150} autoComplete="name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">Telefone (com DDD) *</label><input className="input" required type="tel" maxLength={30} autoComplete="tel" placeholder="(11) 99999-9999" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <div><label className="label">E-mail *</label><input className="input" required type="email" maxLength={200} autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          </div>
          {/* campo isca para robôs: invisível para pessoas */}
          <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
          <div><label className="label">Currículo (PDF ou Word, até 10 MB) *</label>
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 p-3 text-sm text-slate-600 hover:bg-slate-50">
              <Upload size={16} /> {file ? file.name : 'Clique para escolher o arquivo'}
              <input type="file" className="hidden" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-1" required checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />
            Autorizo a Panflight a usar meus dados e currículo para este e futuros processos seletivos, conforme a LGPD.
          </label>
          {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
          <button className="btn w-full" disabled={busy}>{busy ? 'Enviando…' : 'Enviar candidatura'}</button>
        </form>
      )}
    </div>
  )
}
