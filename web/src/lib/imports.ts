import { supabase } from './supabase'
import type { ImportEntity } from './importTemplates'

export const STATUS_LABEL: Record<string, string> = {
  uploaded: 'Enviada', validating: 'Processando', processed: 'Processada', failed: 'Falhou',
}
export const STATUS_COLOR: Record<string, string> = {
  uploaded: 'bg-slate-100 text-slate-700', validating: 'bg-amber-100 text-amber-800',
  processed: 'bg-green-100 text-green-800', failed: 'bg-red-100 text-red-700',
}

export async function runImport(importId: string) {
  const { error } = await supabase.functions.invoke('process-data-import', { body: { import_id: importId } })
  if (error) {
    let m = error.message
    try { m = (await (error as { context?: Response }).context?.json())?.error ?? m } catch { /* ignore */ }
    throw new Error(m)
  }
}

// Envia o arquivo ao bucket `imports`, registra em data_imports e processa.
export async function uploadAndImport(entity: ImportEntity, file: File, userId: string): Promise<string> {
  if (!/\.(csv|xlsx|xls)$/i.test(file.name)) throw new Error('Envie um arquivo .csv ou .xlsx')
  if (file.size > 10 * 1024 * 1024) throw new Error('Arquivo maior que 10 MB')
  const safe = file.name.normalize('NFD').replace(/[^\w.-]+/g, '_')
  const path = `${entity}/${Date.now()}_${safe}`
  const up = await supabase.storage.from('imports').upload(path, file, { upsert: false })
  if (up.error) throw new Error(`Falha no envio: ${up.error.message}`)
  const { data, error } = await supabase.from('data_imports')
    .insert({ entity, file_path: path, created_by: userId }).select('id').single()
  if (error) throw new Error(error.message)
  await runImport(data.id)
  return data.id
}
