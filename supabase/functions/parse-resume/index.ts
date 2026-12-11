// parse-resume (RS-12)
// Body: { application_id }. Lê o currículo (PDF ou DOCX) do bucket `resumes` e grava o texto em resume_text.
// Só RH e TI podem chamar.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { extractText, getDocumentProxy } from 'npm:unpdf@0.12.1'
import JSZip from 'npm:jszip@3.10.1'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function docxText(buf: Uint8Array) {
  const zip = await JSZip.loadAsync(buf)
  const xml = await zip.file('word/document.xml')?.async('string')
  if (!xml) throw new Error('DOCX sem conteúdo')
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
}

async function pdfText(buf: Uint8Array) {
  const pdf = await getDocumentProxy(buf)
  const { text } = await extractText(pdf, { mergePages: true })
  return Array.isArray(text) ? text.join('\n') : text
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data: caller } = await db.auth.getUser(token)
  if (!caller?.user) return json({ error: 'Não autenticado' }, 401)
  const uid = caller.user.id
  const [{ data: ti }, { data: rh }] = await Promise.all([
    db.rpc('has_role', { _user: uid, _role: 'ti' }), db.rpc('has_role', { _user: uid, _role: 'rh' }),
  ])
  if (!ti && !rh) return json({ error: 'Apenas RH ou TI' }, 403)

  let id = ''
  try { id = String((await req.json()).application_id ?? '') } catch { /* corpo inválido */ }
  if (!id) return json({ error: 'application_id obrigatório' }, 400)

  const { data: app } = await db.from('candidate_applications').select('id, resume_path').eq('id', id).maybeSingle()
  if (!app) return json({ error: 'Candidatura não encontrada' }, 404)

  const fail = async (msg: string) => {
    await db.from('candidate_applications').update({ ai_status: 'error', ai_error: msg }).eq('id', id)
    return json({ ok: false, error: msg }, 200)
  }
  const path = app.resume_path as string
  const ext = path.toLowerCase().split('.').pop()
  if (ext !== 'pdf' && ext !== 'docx') return fail('Formato não aceito: envie PDF ou DOCX')

  try {
    const { data: file, error } = await db.storage.from('resumes').download(path)
    if (error || !file) return fail(`Arquivo não encontrado: ${error?.message ?? path}`)
    const buf = new Uint8Array(await file.arrayBuffer())
    const raw = ext === 'pdf' ? await pdfText(buf) : await docxText(buf)
    const text = raw.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    if (text.length < 50) return fail('Não foi possível ler texto do currículo (PDF escaneado como imagem?)')
    await db.from('candidate_applications').update({ resume_text: text, ai_status: 'pending', ai_error: null }).eq('id', id)
    return json({ ok: true, chars: text.length })
  } catch (e) {
    return fail(`Falha ao ler o arquivo: ${(e as Error).message}`)
  }
})
