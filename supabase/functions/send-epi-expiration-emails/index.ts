// send-epi-expiration-emails (RS-28, RS-29)
// Chamada pelo pg_cron diário (header x-cron-secret) ou manualmente por RH/TI (JWT).
// 1) gera/atualiza alertas; 2) para cada gestor, junta os alertas devidos (nunca enviados ou
// último envio há >= epi_alert_repeat_days) num e-mail via Resend; 3) grava email_logs por alerta.
// Alerta sem gestor ou gestor sem e-mail vira falha em email_logs e aparece para o RH.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fmt = (d: string) => d.split('-').reverse().join('/')
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

type Alert = {
  id: string; manager_employee_id: string | null; last_email_sent_at: string | null; email_count: number
  epi_deliveries: { expires_at: string; employees: { full_name: string } | null; epi_items: { name: string; ca_number: string | null } | null } | null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  // Autorização: segredo do cron ou usuário RH/TI
  const cronSecret = req.headers.get('x-cron-secret')
  if (cronSecret) {
    const { data: ok } = await db.rpc('verify_cron_secret', { _secret: cronSecret })
    if (!ok) return json({ error: 'Não autorizado' }, 401)
  } else {
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: caller } = await db.auth.getUser(token)
    if (!caller?.user) return json({ error: 'Não autenticado' }, 401)
    const [{ data: ti }, { data: rh }] = await Promise.all([
      db.rpc('has_role', { _user: caller.user.id, _role: 'ti' }), db.rpc('has_role', { _user: caller.user.id, _role: 'rh' }),
    ])
    if (!ti && !rh) return json({ error: 'Apenas RH ou TI' }, 403)
  }

  const { data: created, error: genErr } = await db.rpc('generate_epi_expiration_alerts')
  if (genErr) return json({ error: genErr.message }, 500)

  const apiKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('RESEND_FROM') ?? 'Panflight RH <onboarding@resend.dev>'
  if (!apiKey) return json({ created, sent: 0, failed: 0, error: 'RESEND_API_KEY não configurada nos Secrets do Supabase: alertas gerados, e-mails não enviados' })

  const { data: settings } = await db.from('app_settings').select('key, value').in('key', ['epi_alert_repeat_days', 'epi_alert_email_template'])
  const get = (k: string) => settings?.find((s) => s.key === k)?.value
  const repeatDays = Number(get('epi_alert_repeat_days') ?? 7)
  const template = String(get('epi_alert_email_template') ?? 'O EPI {{epi_name}} de {{employee_name}} vence em {{expires_at}}.')
  const cutoff = new Date(Date.now() - repeatDays * 86400000 + 3600000).toISOString() // 1 h de folga para o cron

  const { data: alerts, error } = await db.from('epi_expiration_alerts')
    .select('id, manager_employee_id, last_email_sent_at, email_count, epi_deliveries(expires_at, employees(full_name), epi_items(name, ca_number))')
    .neq('status', 'closed').or(`last_email_sent_at.is.null,last_email_sent_at.lt.${cutoff}`)
  if (error) return json({ error: error.message }, 500)
  const due = (alerts ?? []) as unknown as Alert[]

  const managerIds = [...new Set(due.map((a) => a.manager_employee_id).filter(Boolean))] as string[]
  const { data: managers } = managerIds.length
    ? await db.from('employees').select('id, full_name, email').in('id', managerIds) : { data: [] }

  const groups = new Map<string, Alert[]>()
  due.forEach((a) => { const k = a.manager_employee_id ?? ''; groups.set(k, [...(groups.get(k) ?? []), a]) })
  const now = new Date().toISOString()
  let sent = 0, failed = 0

  const log = (a: Alert, to: string, status: string, err: string | null, providerId: string | null) =>
    db.from('email_logs').insert({ to_email: to, template: 'epi_expiration', related_table: 'epi_expiration_alerts', related_id: a.id, provider_id: providerId, status, error: err })
  const mark = (a: Alert) => db.from('epi_expiration_alerts').update({ last_email_sent_at: now, email_count: a.email_count + 1 }).eq('id', a.id)

  for (const [mgrId, list] of groups) {
    const mgr = managers?.find((m) => m.id === mgrId)
    if (!mgr?.email) {
      // RS-29: registra a falha e marca o envio para não repetir todo dia (o RH vê em /epi/expirations)
      const reason = mgrId ? 'Gestor sem e-mail cadastrado' : 'Colaborador sem gestor (equipe sem gestor)'
      for (const a of list) { await log(a, mgr?.full_name ?? '-', 'failed', reason, null); await db.from('epi_expiration_alerts').update({ last_email_sent_at: now }).eq('id', a.id) }
      failed += list.length
      continue
    }
    const items = list.map((a) => template
      .replaceAll('{{manager_name}}', mgr.full_name)
      .replaceAll('{{epi_name}}', a.epi_deliveries?.epi_items?.name ?? '')
      .replaceAll('{{ca_number}}', a.epi_deliveries?.epi_items?.ca_number ?? '-')
      .replaceAll('{{employee_name}}', a.epi_deliveries?.employees?.full_name ?? '')
      .replaceAll('{{expires_at}}', a.epi_deliveries ? fmt(a.epi_deliveries.expires_at) : ''))
    const text = items.join('\n\n---\n\n')
    const html = items.map((t) => `<p>${esc(t).replaceAll('\n', '<br>')}</p>`).join('<hr>')
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [mgr.email], subject: `EPI vencendo: ${list.length} item(ns) da sua equipe`, text, html }),
    })
    const body = await res.json().catch(() => ({}))
    for (const a of list) {
      if (res.ok) { await log(a, mgr.email, 'sent', null, body.id ?? null); await mark(a) }
      else await log(a, mgr.email, 'failed', body.message ?? `HTTP ${res.status}`, null)
    }
    res.ok ? (sent += list.length) : (failed += list.length)
    await new Promise((r) => setTimeout(r, 600)) // limite do Resend (2/s)
  }
  return json({ created, due: due.length, sent, failed })
})
