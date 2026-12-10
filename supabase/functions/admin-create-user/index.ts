// admin-create-user (RS-01, RS-03)
// Ações:
//   create:     { action:'create', full_name, email, password?, employee_id?, roles[] }
//   set_active: { action:'set_active', user_id, is_active }
// Só usuários com role 'ti' podem chamar; demais recebem 403.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const ROLES = ['ti', 'diretoria', 'gestor', 'rh', 'funcionario']
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  // Identifica o chamador pelo JWT
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data: caller, error: authErr } = await admin.auth.getUser(token)
  if (authErr || !caller.user) return json({ error: 'Não autenticado' }, 401)

  const { data: isTi } = await admin.rpc('has_role', { _user: caller.user.id, _role: 'ti' })
  if (!isTi) return json({ error: 'Apenas a TI pode gerenciar usuários' }, 403)

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'JSON inválido' }, 400) }

  if (body.action === 'set_active') {
    const userId = String(body.user_id ?? '')
    const active = Boolean(body.is_active)
    if (!userId) return json({ error: 'user_id obrigatório' }, 400)
    if (userId === caller.user.id && !active) return json({ error: 'Você não pode desativar o próprio acesso' }, 400)
    const { error: banErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' })
    if (banErr) return json({ error: banErr.message }, 400)
    const { error } = await admin.from('profiles').update({ is_active: active }).eq('id', userId)
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true })
  }

  if (body.action !== 'create') return json({ error: 'Ação inválida' }, 400)

  const full_name = String(body.full_name ?? '').trim()
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = body.password ? String(body.password) : null
  const employee_id = body.employee_id ? String(body.employee_id) : null
  const roles = Array.isArray(body.roles) ? body.roles.map(String) : []

  if (!full_name || !email) return json({ error: 'Nome e e-mail são obrigatórios' }, 400)
  if (roles.length === 0 || roles.some((r) => !ROLES.includes(r))) return json({ error: 'Perfis inválidos' }, 400)
  if (password && password.length < 8) return json({ error: 'Senha deve ter ao menos 8 caracteres' }, 400)

  // 1. auth.users (com senha, ou convite por e-mail)
  const created = password
    ? await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } })
    : await admin.auth.admin.inviteUserByEmail(email, { data: { full_name } })
  if (created.error || !created.data.user) return json({ error: created.error?.message ?? 'Falha ao criar usuário' }, 400)
  const userId = created.data.user.id

  // 2. profiles + 3. user_roles — desfaz o auth.users se algo falhar (atomicidade)
  const rollback = async (msg: string) => {
    await admin.auth.admin.deleteUser(userId) // cascade remove profiles/user_roles
    return json({ error: msg }, 400)
  }
  const p = await admin.from('profiles').insert({ id: userId, full_name, email, employee_id })
  if (p.error) return rollback(p.error.message)
  const r = await admin.from('user_roles').insert(roles.map((role) => ({ user_id: userId, role })))
  if (r.error) return rollback(r.error.message)

  return json({ ok: true, user_id: userId })
})
