import { supabase } from './supabase'

export const STAGE_LABELS: Record<string, string> = {
  received: 'Recebido', screened: 'Triado pela IA', interview: 'Entrevista', approved: 'Aprovado', rejected: 'Reprovado', hired: 'Contratado',
}
const STAGE_COLORS: Record<string, string> = {
  received: 'bg-slate-100 text-slate-700', screened: 'bg-blue-100 text-blue-800', interview: 'bg-purple-100 text-purple-800',
  approved: 'bg-green-100 text-green-800', rejected: 'bg-red-100 text-red-800', hired: 'bg-emerald-200 text-emerald-900',
}
export const JOB_STATUS_LABELS: Record<string, string> = { draft: 'Rascunho', open: 'Aberta', closed: 'Finalizada', cancelled: 'Cancelada' }

export function StageBadge({ stage }: { stage: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs ${STAGE_COLORS[stage] ?? ''}`}>{STAGE_LABELS[stage] ?? stage}</span>
}
export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null || score === undefined) return <span className="text-slate-400">—</span>
  const c = score >= 70 ? 'bg-green-100 text-green-800' : score >= 50 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'
  return <span className={`rounded px-2 py-0.5 text-sm font-semibold ${c}`}>{Math.round(score)}</span>
}

export const RESUME_EXT = ['pdf', 'docx']
export const MAX_RESUME_BYTES = 10 * 1024 * 1024

export function nameFromFile(file: string) {
  return file.replace(/\.[^.]+$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_')
    .replace(/[_-]+/g, ' ').trim()
}

async function fnError(error: unknown) {
  const ctx = (error as { context?: Response }).context
  try { return (await ctx?.json())?.error ?? (error as Error).message } catch { return (error as Error).message }
}

// Envia um currículo: cria candidato + candidatura e extrai o texto (RS-12)
export async function uploadResume(jobOpeningId: string, file: File): Promise<string | null> {
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  if (!RESUME_EXT.includes(ext)) return `${file.name}: formato não aceito (envie PDF ou DOCX)`
  if (file.size > MAX_RESUME_BYTES) return `${file.name}: maior que 10 MB`
  const base = nameFromFile(file.name)
  const path = `${jobOpeningId}/${Date.now()}_${base.replace(/\s+/g, '_')}.${ext}`
  const up = await supabase.storage.from('resumes').upload(path, file, { contentType: file.type || undefined })
  if (up.error) return `${file.name}: ${up.error.message}`
  const cand = await supabase.from('candidates').insert({ full_name: base }).select('id').single()
  if (cand.error) return `${file.name}: ${cand.error.message}`
  const app = await supabase.from('candidate_applications')
    .insert({ job_opening_id: jobOpeningId, candidate_id: cand.data.id, resume_path: path, ai_status: 'pending' }).select('id').single()
  if (app.error) return `${file.name}: ${app.error.message}`
  const { data, error } = await supabase.functions.invoke('parse-resume', { body: { application_id: app.data.id } })
  if (error) return `${file.name}: ${await fnError(error)}`
  if (data && data.ok === false) return `${file.name}: ${data.error}`
  return null
}

// Triagem em blocos de 5 (RS-15)
export async function screenApplications(ids: string[], onProgress?: (done: number) => void) {
  const errors: string[] = []
  for (let i = 0; i < ids.length; i += 5) {
    const { data, error } = await supabase.functions.invoke('screen-resumes', { body: { application_ids: ids.slice(i, i + 5) } })
    if (error) { errors.push(await fnError(error)); break }
    for (const r of data?.results ?? []) if (!r.ok) errors.push(r.error)
    onProgress?.(Math.min(i + 5, ids.length))
  }
  return errors
}

export async function openResume(path: string) {
  const { data, error } = await supabase.storage.from('resumes').createSignedUrl(path, 120)
  if (error) throw error
  window.open(data.signedUrl, '_blank')
}
