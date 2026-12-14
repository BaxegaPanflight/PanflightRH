// public-apply — candidatura pelo link público "Trabalhe conosco" (sem login).
// multipart/form-data: full_name, phone, email, job_opening_id, consent=on, resume (PDF/DOCX até 10 MB),
// website (campo isca anti-robô: deve vir vazio).
// Valida tudo no servidor, limita tentativas por IP, grava o arquivo no bucket privado `resumes`,
// cria/reaproveita o candidato pelo e-mail, cria a candidatura (source = 'site') e extrai o texto
// para a triagem por IA. Nunca devolve dados internos ao visitante.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { extractText, getDocumentProxy } from 'npm:unpdf@0.12.1'
import JSZip from 'npm:jszip@3.10.1'

const MAX_BYTES = 10 * 1024 * 1024
const MAX_PER_HOUR = 5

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
  return xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<w:br[^>]*\/>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
}
async function pdfText(buf: Uint8Array) {
  const { text } = await extractText(await getDocumentProxy(buf), { mergePages: true })
  return Array.isArray(text) ? text.join('\n') : text
}
const clean = (v: FormDataEntryValue | null, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 60)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  const ip = (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'desconhecido').split(',')[0].trim()
  const { count } = await db.from('public_application_attempts').select('id', { count: 'exact', head: true })
    .eq('ip', ip).gte('created_at', new Date(Date.now() - 3600_000).toISOString())
  if ((count ?? 0) >= MAX_PER_HOUR) return json({ error: 'Muitas tentativas. Tente novamente mais tarde.' }, 429)
  await db.from('public_application_attempts').insert({ ip })

  let form: FormData
  try { form = await req.formData() } catch { return json({ error: 'Envio inválido' }, 400) }
  if (clean(form.get('website'), 200)) return json({ ok: true }) // robô: finge sucesso e descarta

  const name = clean(form.get('full_name'), 150)
  const email = clean(form.get('email'), 200).toLowerCase()
  const phone = clean(form.get('phone'), 30)
  const jobId = clean(form.get('job_opening_id'), 36)
  const file = form.get('resume')
  const errors: string[] = []
  if (name.split(' ').filter(Boolean).length < 2) errors.push('Informe o nome completo')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.push('E-mail inválido')
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 10 || digits.length > 13) errors.push('Telefone inválido (inclua o DDD)')
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) errors.push('Selecione a vaga')
  if (form.get('consent') !== 'on') errors.push('É preciso concordar com o uso dos dados para o processo seletivo')
  if (!(file instanceof File) || file.size === 0) errors.push('Anexe o currículo')
  else if (file.size > MAX_BYTES) errors.push('O currículo deve ter até 10 MB')
  if (errors.length) return json({ error: errors.join('. ') }, 400)

  const f = file as File
  const buf = new Uint8Array(await f.arrayBuffer())
  // Confere o conteúdo real, não só a extensão
  const isPdf = buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b
  const ext = isPdf ? 'pdf' : isZip && f.name.toLowerCase().endsWith('.docx') ? 'docx' : null
  if (!ext) return json({ error: 'Envie o currículo em PDF ou Word (.docx)' }, 400)

  const { data: job } = await db.from('job_openings').select('id, status').eq('id', jobId).maybeSingle()
  if (!job || job.status !== 'open') return json({ error: 'Esta vaga não está mais aberta' }, 400)

  // Reaproveita o candidato pelo e-mail
  let candidateId: string
  const { data: existing } = await db.from('candidates').select('id').ilike('email', email).limit(1)
  if (existing?.length) {
    candidateId = existing[0].id
    const { data: dup } = await db.from('candidate_applications').select('id').eq('job_opening_id', jobId).eq('candidate_id', candidateId).maybeSingle()
    if (dup) return json({ ok: true, already: true })
    await db.from('candidates').update({ full_name: name, phone, privacy_consent_at: new Date().toISOString() }).eq('id', candidateId)
  } else {
    const { data: c, error } = await db.from('candidates').insert({ full_name: name, email, phone, privacy_consent_at: new Date().toISOString() }).select('id').single()
    if (error) return json({ error: 'Não foi possível registrar. Tente novamente.' }, 500)
    candidateId = c.id
  }

  const path = `${jobId}/${Date.now()}_site_${slug(name)}.${ext}`
  const contentType = ext === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  const up = await db.storage.from('resumes').upload(path, buf, { contentType })
  if (up.error) return json({ error: 'Não foi possível enviar o arquivo. Tente novamente.' }, 500)

  const { data: app, error: appErr } = await db.from('candidate_applications')
    .insert({ job_opening_id: jobId, candidate_id: candidateId, resume_path: path, ai_status: 'pending', source: 'site' }).select('id').single()
  if (appErr) { await db.storage.from('resumes').remove([path]); return json({ error: 'Não foi possível registrar. Tente novamente.' }, 500) }

  // Extrai o texto para a triagem (falha aqui não impede a candidatura; o RH vê o erro)
  try {
    const text = (ext === 'pdf' ? await pdfText(buf) : await docxText(buf)).replace(/\u0000/g, '').trim()
    if (text.length < 50) throw new Error('Currículo sem texto legível (pode ser imagem escaneada)')
    await db.from('candidate_applications').update({ resume_text: text.slice(0, 100_000), ai_status: 'pending', ai_error: null }).eq('id', app.id)
  } catch (e) {
    await db.from('candidate_applications').update({ ai_status: 'error', ai_error: `Leitura do arquivo: ${(e as Error).message}` }).eq('id', app.id)
  }
  return json({ ok: true })
})
