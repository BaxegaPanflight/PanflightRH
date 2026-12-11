import { supabase } from './supabase'

export const T_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente', in_progress: 'Em andamento', completed: 'Concluído', overdue: 'Atrasado',
}
const T_STATUS_COLORS: Record<string, string> = {
  pending: 'bg-slate-100 text-slate-700', in_progress: 'bg-blue-100 text-blue-800',
  completed: 'bg-green-100 text-green-800', overdue: 'bg-red-100 text-red-800',
}
export const CONTENT_LABELS: Record<string, string> = { video: 'Vídeo', pdf: 'PDF', text: 'Texto', link: 'Link' }
export const SOURCE_LABELS: Record<string, string> = {
  individual: 'Individual', job_position: 'Por cargo', department: 'Por setor', onboarding: 'Integração',
}

export function TStatusBadge({ status }: { status: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs ${T_STATUS_COLORS[status] ?? ''}`}>{T_STATUS_LABELS[status] ?? status}</span>
}
export function Progress({ pct }: { pct: number }) {
  return (
    <div className="h-2 w-24 rounded bg-slate-200">
      <div className="h-2 rounded bg-blue-600" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  )
}

// Conteúdo enviado ao Storage é guardado como "storage:<caminho>"; links externos ficam como URL.
export const STORAGE_PREFIX = 'storage:'
export async function contentUrl(url: string | null): Promise<string | null> {
  if (!url) return null
  if (!url.startsWith(STORAGE_PREFIX)) return url
  const { data, error } = await supabase.storage.from('training-content').createSignedUrl(url.slice(STORAGE_PREFIX.length), 3600)
  if (error) throw error
  return data.signedUrl
}
export async function uploadContent(courseId: string, file: File) {
  const safe = file.name.normalize('NFD').replace(/[^\w.-]+/g, '_')
  const path = `${courseId}/${Date.now()}_${safe}`
  const { error } = await supabase.storage.from('training-content').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return STORAGE_PREFIX + path
}

// YouTube/Vimeo viram embed; o resto abre como vídeo direto
export function embedUrl(url: string) {
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/)
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`
  const vm = url.match(/vimeo\.com\/(\d+)/)
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`
  return null
}
