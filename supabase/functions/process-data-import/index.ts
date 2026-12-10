// process-data-import (RS-08, RS-09)
// Body: { import_id }. Lê a planilha (CSV ou XLSX) do bucket `imports`, valida linha a linha,
// grava as válidas (upsert, sem duplicar na reimportação) e registra as inválidas em data_import_errors.
// Só a TI pode chamar.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import * as XLSX from 'npm:xlsx@0.18.5'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const CHUNK = 500
type Row = Record<string, unknown> & { __row: number }
type Item = { row: number; data: Record<string, unknown> }
type RowError = { row_number: number; row_data: unknown; error_message: string }

// ---------------------------------------------------------------- helpers
class RowErr extends Error {}
const fail = (m: string): never => { throw new RowErr(m) }

const normKey = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return isoDate(v)
  const s = String(v).trim()
  return s === '' ? null : s
}
function req(r: Row, k: string, label: string): string {
  return str(r[k]) ?? fail(`Campo obrigatório vazio: ${label}`)
}
function isoDate(d: Date) { return new Date(d.getTime() + 12 * 3600e3).toISOString().slice(0, 10) }
function date(v: unknown, label: string): string | null {
  if (v instanceof Date) return isoDate(v)
  if (typeof v === 'number') return isoDate(new Date(Math.round((v - 25569) * 86400e3))) // serial do Excel
  const s = str(v)
  if (!s) return null
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  let y: number, mo: number, d: number
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3] } else {
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
    if (!m) fail(`Data inválida em ${label}: "${s}" (use DD/MM/AAAA)`)
    d = +m![1]; mo = +m![2]; y = +m![3]; if (y < 100) y += 2000
  }
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) fail(`Data inválida em ${label}: "${s}"`)
  return dt.toISOString().slice(0, 10)
}
function num(v: unknown, label: string): number | null {
  if (typeof v === 'number') return v
  const s = str(v)
  if (!s) return null
  const clean = s.replace(/[R$\s]/g, '')
  const n = Number(clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean)
  if (!Number.isFinite(n)) fail(`Número inválido em ${label}: "${s}"`)
  return n
}
function int(v: unknown, label: string): number | null {
  const n = num(v, label)
  if (n !== null && !Number.isInteger(n)) fail(`${label} deve ser número inteiro`)
  return n
}
function bool(v: unknown): boolean {
  return ['sim', 's', 'true', '1', 'x', 'yes'].includes(norm(v))
}
function cpf(v: unknown): string {
  const raw = str(v) ?? fail('Campo obrigatório vazio: cpf')
  const c = raw.replace(/\D/g, '').padStart(11, '0')
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) fail(`CPF inválido: "${raw}"`)
  for (const t of [9, 10]) {
    let s = 0
    for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i)
    if (((s * 10) % 11) % 10 !== +c[t]) fail(`CPF inválido: "${raw}"`)
  }
  return c
}
function email(v: unknown): string | null {
  const s = str(v)
  if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail(`E-mail inválido: "${s}"`)
  return s?.toLowerCase() ?? null
}
const chunks = <T,>(a: T[]) => Array.from({ length: Math.ceil(a.length / CHUNK) }, (_, i) => a.slice(i * CHUNK, (i + 1) * CHUNK))

// ---------------------------------------------------------------- leitura da planilha
function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0]
  const sep = (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ';' : ','
  const out: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); out.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row) }
  return out
}

function readRows(buf: Uint8Array, path: string): Row[] {
  let matrix: unknown[][]
  if (/\.(xlsx|xls)$/i.test(path)) {
    const wb = XLSX.read(buf, { type: 'array', cellDates: true })
    const ws = wb.Sheets[wb.SheetNames[0]]
    matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true, blankrows: true }) as unknown[][]
  } else {
    let text = new TextDecoder('utf-8').decode(buf)
    if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf) // CSV salvo pelo Excel
    matrix = parseCsv(text.replace(/^﻿/, ''))
  }
  const [header = [], ...data] = matrix
  const keys = header.map((h) => normKey(String(h ?? '')))
  const rows: Row[] = []
  data.forEach((cells, i) => {
    if (!cells.some((c) => str(c) !== null)) return // ignora linhas em branco
    const r: Row = { __row: i + 2 }
    keys.forEach((k, j) => { if (k) r[k] = cells[j] })
    rows.push(r)
  })
  return rows
}

// ---------------------------------------------------------------- contexto
class Ctx {
  errors: RowError[] = []
  success = 0
  companies: { id: string; name: string; cnpj: string | null }[] = []
  constructor(public db: SupabaseClient, public importId: string, public userId: string, public headers: Set<string>) {}

  async init() {
    const { data, error } = await this.db.from('companies').select('id, name, cnpj')
    if (error) throw error
    this.companies = data ?? []
  }
  err(r: Row, m: string) {
    const { __row, ...rest } = r
    this.errors.push({ row_number: __row, row_data: rest, error_message: m })
  }
  company(r: Row): string {
    const raw = str(r.empresa_cnpj)
    if (raw) {
      const c = raw.replace(/\D/g, '')
      return this.companies.find((x) => (x.cnpj ?? '').replace(/\D/g, '') === c)?.id ?? fail(`Empresa com CNPJ ${raw} não cadastrada`)
    }
    if (this.companies.length === 1) return this.companies[0].id
    return fail(this.companies.length === 0
      ? 'Nenhuma empresa cadastrada. Cadastre em Administração > Estrutura'
      : 'Informe empresa_cnpj: há mais de uma empresa cadastrada')
  }
  has(col: string) { return this.headers.has(col) }

  // Grava em lotes; se o lote falhar, tenta linha a linha para apontar qual linha deu erro.
  async save(table: string, items: Item[], mode: 'insert' | 'upsert', onConflict = 'id', rows?: Map<number, Row>) {
    for (const part of chunks(items)) {
      const payload = part.map((i) => i.data)
      const q = mode === 'insert' ? this.db.from(table).insert(payload) : this.db.from(table).upsert(payload, { onConflict })
      const { error } = await q
      if (!error) { this.success += part.length; continue }
      for (const it of part) {
        const one = mode === 'insert' ? this.db.from(table).insert(it.data) : this.db.from(table).upsert(it.data, { onConflict })
        const { error: e } = await one
        if (e) this.err(rows?.get(it.row) ?? { __row: it.row, ...it.data }, friendly(e.message))
        else this.success++
      }
    }
  }

  async all<T>(table: string, cols: string): Promise<T[]> {
    const out: T[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.db.from(table).select(cols).range(from, from + 999)
      if (error) throw error
      out.push(...(data as T[]))
      if (!data || data.length < 1000) return out
    }
  }
  async employeesByCpf() {
    const list = await this.all<{ id: string; cpf: string }>('employees', 'id, cpf')
    return new Map(list.map((e) => [e.cpf, e.id]))
  }
}

function friendly(m: string) {
  if (m.includes('employees_registration_number_key')) return 'Matrícula já usada por outro colaborador'
  if (m.includes('employees_cpf_key')) return 'CPF já cadastrado'
  if (m.includes('duplicate key')) return 'Registro duplicado'
  if (m.includes('violates check constraint')) return `Valor fora do permitido (${m.match(/"([^"]+)"/)?.[1] ?? 'regra'})`
  return m
}

// Processa cada linha; erros de validação vão para o relatório.
function each(ctx: Ctx, rows: Row[], fn: (r: Row) => void) {
  for (const r of rows) {
    try { fn(r) } catch (e) {
      if (e instanceof RowErr) ctx.err(r, e.message); else throw e
    }
  }
}
function uniqueInFile(ctx: Ctx, seen: Map<string, number>, key: string, r: Row, label: string) {
  if (seen.has(key)) fail(`${label} repetido na planilha (linha ${seen.get(key)})`)
  seen.set(key, r.__row)
}

// ---------------------------------------------------------------- entidades
async function importJobPositions(ctx: Ctx, rows: Row[]) {
  const existing = await ctx.all<{ id: string; company_id: string; title: string }>('job_positions', 'id, company_id, title')
  const byKey = new Map(existing.map((p) => [`${p.company_id}|${norm(p.title)}`, p.id]))
  const seen = new Map<string, number>()
  const ins: Item[] = [], upd: Item[] = []
  each(ctx, rows, (r) => {
    const company_id = ctx.company(r)
    const title = req(r, 'cargo', 'cargo')
    const key = `${company_id}|${norm(title)}`
    uniqueInFile(ctx, seen, key, r, 'Cargo')
    const data: Record<string, unknown> = { company_id, title, cbo_code: str(r.cbo), description: str(r.descricao) }
    const id = byKey.get(key)
    if (id) upd.push({ row: r.__row, data: { id, ...data } }); else ins.push({ row: r.__row, data })
  })
  await ctx.save('job_positions', ins, 'insert')
  await ctx.save('job_positions', upd, 'upsert')
}

async function importTeams(ctx: Ctx, rows: Row[]) {
  const depts = await ctx.all<{ id: string; company_id: string; name: string }>('departments', 'id, company_id, name')
  const deptByKey = new Map(depts.map((d) => [`${d.company_id}|${norm(d.name)}`, d.id]))
  const teams = await ctx.all<{ id: string; department_id: string; name: string }>('teams', 'id, department_id, name')
  const teamByKey = new Map(teams.map((t) => [`${t.department_id}|${norm(t.name)}`, t.id]))
  const emps = await ctx.employeesByCpf()

  // Setores novos são criados automaticamente
  const newDepts = new Map<string, { company_id: string; name: string }>()
  each(ctx, rows, (r) => {
    const company_id = ctx.company(r)
    const name = req(r, 'setor', 'setor')
    const k = `${company_id}|${norm(name)}`
    if (!deptByKey.has(k) && !newDepts.has(k)) newDepts.set(k, { company_id, name })
  })
  if (newDepts.size) {
    const { data, error } = await ctx.db.from('departments').insert([...newDepts.values()]).select('id, company_id, name')
    if (error) throw error
    for (const d of data ?? []) deptByKey.set(`${d.company_id}|${norm(d.name)}`, d.id)
  }

  const okRows = rows.filter((r) => !ctx.errors.some((e) => e.row_number === r.__row))
  const seen = new Map<string, number>()
  const ins: Item[] = [], upd: Item[] = []
  each(ctx, okRows, (r) => {
    const department_id = deptByKey.get(`${ctx.company(r)}|${norm(r.setor)}`)!
    const name = req(r, 'equipe', 'equipe')
    const key = `${department_id}|${norm(name)}`
    uniqueInFile(ctx, seen, key, r, 'Equipe')
    const data: Record<string, unknown> = { department_id, name }
    if (ctx.has('gestor_cpf')) {
      const g = str(r.gestor_cpf)
      data.manager_employee_id = g ? (emps.get(cpf(g)) ?? fail(`Gestor com CPF ${g} não encontrado. Importe os colaboradores e reimporte as equipes`)) : null
    }
    const id = teamByKey.get(key)
    if (id) upd.push({ row: r.__row, data: { id, ...data } }); else ins.push({ row: r.__row, data })
  })
  // insert não pode ter chaves diferentes entre linhas
  if (ctx.has('gestor_cpf')) ins.forEach((i) => { i.data.manager_employee_id ??= null })
  await ctx.save('teams', ins, 'insert')
  await ctx.save('teams', upd, 'upsert')
}

const STATUS: Record<string, string> = {
  ativo: 'active', active: 'active', afastado: 'on_leave', on_leave: 'on_leave', licenca: 'on_leave',
  desligado: 'terminated', demitido: 'terminated', terminated: 'terminated',
}

async function importEmployees(ctx: Ctx, rows: Row[]) {
  const positions = await ctx.all<{ id: string; company_id: string; title: string }>('job_positions', 'id, company_id, title')
  const posByKey = new Map(positions.map((p) => [`${p.company_id}|${norm(p.title)}`, p.id]))
  const depts = await ctx.all<{ id: string; company_id: string; name: string }>('departments', 'id, company_id, name')
  const teams = await ctx.all<{ id: string; department_id: string; name: string }>('teams', 'id, department_id, name')

  const findTeam = (company_id: string, setor: string | null, equipe: string): string => {
    const candidates = teams.filter((t) => norm(t.name) === norm(equipe) && depts.some((d) =>
      d.id === t.department_id && d.company_id === company_id && (!setor || norm(d.name) === norm(setor))))
    if (candidates.length === 1) return candidates[0].id
    return fail(candidates.length === 0
      ? `Equipe "${equipe}"${setor ? ` do setor "${setor}"` : ''} não encontrada. Importe as equipes antes`
      : `Equipe "${equipe}" existe em mais de um setor: informe a coluna setor`)
  }

  const cols = ['matricula', 'data_nascimento', 'email', 'telefone', 'cargo', 'equipe', 'salario', 'situacao', 'data_desligamento']
  const present = new Set(cols.filter((c) => ctx.has(c)))
  const seenCpf = new Map<string, number>(), seenMat = new Map<string, number>()
  const items: Item[] = []
  const rowMap = new Map<number, Row>()

  each(ctx, rows, (r) => {
    const company_id = ctx.company(r)
    const c = cpf(r.cpf)
    uniqueInFile(ctx, seenCpf, c, r, 'CPF')
    const data: Record<string, unknown> = {
      company_id, cpf: c,
      full_name: req(r, 'nome', 'nome'),
      hire_date: date(r.data_admissao, 'data_admissao') ?? fail('Campo obrigatório vazio: data_admissao'),
    }
    if (present.has('matricula')) {
      data.registration_number = str(r.matricula)
      if (data.registration_number) uniqueInFile(ctx, seenMat, String(data.registration_number), r, 'Matrícula')
    }
    if (present.has('data_nascimento')) data.birth_date = date(r.data_nascimento, 'data_nascimento')
    if (present.has('email')) data.email = email(r.email)
    if (present.has('telefone')) data.phone = str(r.telefone)
    if (present.has('salario')) {
      const s = num(r.salario, 'salario')
      if (s !== null && s < 0) fail('Salário não pode ser negativo')
      data.salary = s
    }
    if (present.has('cargo')) {
      const cargo = str(r.cargo)
      data.job_position_id = cargo ? (posByKey.get(`${company_id}|${norm(cargo)}`) ?? fail(`Cargo "${cargo}" não encontrado. Importe os cargos antes`)) : null
    }
    if (present.has('equipe')) {
      const equipe = str(r.equipe)
      data.team_id = equipe ? findTeam(company_id, str(r.setor), equipe) : null
    }
    if (present.has('situacao')) {
      const s = str(r.situacao)
      data.status = s ? (STATUS[norm(s).replace(/\s+/g, '_')] ?? fail(`Situação inválida: "${s}" (use ativo, afastado ou desligado)`)) : 'active'
    }
    if (present.has('data_desligamento')) {
      data.termination_date = date(r.data_desligamento, 'data_desligamento')
      if (data.termination_date && data.termination_date < String(data.hire_date)) fail('Data de desligamento anterior à admissão')
      if (data.termination_date && present.has('situacao') && data.status !== 'terminated') data.status = 'terminated'
    }
    items.push({ row: r.__row, data })
    rowMap.set(r.__row, r)
  })
  await ctx.save('employees', items, 'upsert', 'cpf', rowMap)
}

async function importTrainingHistory(ctx: Ctx, rows: Row[]) {
  const emps = await ctx.employeesByCpf()
  const existing = await ctx.all<{ id: string; employee_id: string; course_name: string; completed_at: string | null }>(
    'training_history_legacy', 'id, employee_id, course_name, completed_at')
  const keyOf = (e: string, c: string, d: string | null) => `${e}|${norm(c)}|${d ?? ''}`
  const byKey = new Map(existing.map((x) => [keyOf(x.employee_id, x.course_name, x.completed_at), x.id]))
  const seen = new Map<string, number>()
  const ins: Item[] = [], upd: Item[] = []
  each(ctx, rows, (r) => {
    const c = cpf(r.cpf)
    const employee_id = emps.get(c) ?? fail(`Colaborador com CPF ${c} não encontrado. Importe os colaboradores antes`)
    const course_name = req(r, 'curso', 'curso')
    const completed_at = date(r.data_conclusao, 'data_conclusao')
    const key = keyOf(employee_id, course_name, completed_at)
    uniqueInFile(ctx, seen, key, r, 'Treinamento')
    const data = {
      employee_id, course_name, completed_at,
      score: num(r.nota, 'nota'), workload_hours: num(r.carga_horaria, 'carga_horaria'), import_id: ctx.importId,
    }
    const id = byKey.get(key)
    if (id) upd.push({ row: r.__row, data: { id, ...data } }); else ins.push({ row: r.__row, data })
  })
  await ctx.save('training_history_legacy', ins, 'insert')
  await ctx.save('training_history_legacy', upd, 'upsert')
}

const EVENTS: Record<string, string> = {
  admissao: 'hire', hire: 'hire', promocao: 'promotion', promotion: 'promotion',
  transferencia: 'transfer', transfer: 'transfer', alteracao_salarial: 'salary_change', reajuste: 'salary_change',
  salary_change: 'salary_change', afastamento: 'leave', leave: 'leave', retorno: 'return', return: 'return',
}

async function importHrHistory(ctx: Ctx, rows: Row[]) {
  const emps = await ctx.employeesByCpf()
  const existing = await ctx.all<{ id: string; employee_id: string; event_type: string; effective_date: string }>(
    'employee_history', 'id, employee_id, event_type, effective_date')
  const byKey = new Map(existing.map((x) => [`${x.employee_id}|${x.event_type}|${x.effective_date}`, x.id]))
  const seen = new Map<string, number>()
  const ins: Item[] = [], upd: Item[] = []
  each(ctx, rows, (r) => {
    const c = cpf(r.cpf)
    const employee_id = emps.get(c) ?? fail(`Colaborador com CPF ${c} não encontrado. Importe os colaboradores antes`)
    const t = req(r, 'tipo', 'tipo')
    const event_type = EVENTS[norm(t).replace(/\s+/g, '_')] ??
      fail(`Tipo inválido: "${t}" (use admissao, promocao, transferencia, alteracao_salarial, afastamento ou retorno)`)
    const effective_date = date(r.data, 'data') ?? fail('Campo obrigatório vazio: data')
    const key = `${employee_id}|${event_type}|${effective_date}`
    uniqueInFile(ctx, seen, key, r, 'Evento')
    const wrap = (v: unknown) => { const s = str(v); return s === null ? null : { valor: s } }
    const data = {
      employee_id, event_type, effective_date,
      from_value: wrap(r.de), to_value: wrap(r.para), notes: str(r.observacoes), created_by: ctx.userId,
    }
    const id = byKey.get(key)
    if (id) upd.push({ row: r.__row, data: { id, ...data } }); else ins.push({ row: r.__row, data })
  })
  await ctx.save('employee_history', ins, 'insert')
  await ctx.save('employee_history', upd, 'upsert')
}

async function importEpiItems(ctx: Ctx, rows: Row[]) {
  const existing = await ctx.all<{ id: string; name: string; ca_number: string | null }>('epi_items', 'id, name, ca_number')
  const byCa = new Map(existing.filter((e) => e.ca_number).map((e) => [norm(e.ca_number), e.id]))
  const byName = new Map(existing.map((e) => [norm(e.name), e.id]))
  const seen = new Map<string, number>()
  const items: (Item & { stock: number | null })[] = []
  each(ctx, rows, (r) => {
    const name = req(r, 'nome', 'nome')
    const ca = str(r.ca)
    uniqueInFile(ctx, seen, ca ? `ca|${norm(ca)}` : `nome|${norm(name)}`, r, ca ? 'CA' : 'EPI')
    const replacement_days = int(r.prazo_troca_dias, 'prazo_troca_dias') ?? fail('Campo obrigatório vazio: prazo_troca_dias')
    if (replacement_days <= 0) fail('prazo_troca_dias deve ser maior que zero')
    const min_stock = int(r.estoque_minimo, 'estoque_minimo') ?? 0
    const stock = int(r.estoque_inicial, 'estoque_inicial')
    if (min_stock < 0 || (stock !== null && stock < 0)) fail('Estoque não pode ser negativo')
    const id = (ca && byCa.get(norm(ca))) || byName.get(norm(name)) || crypto.randomUUID()
    items.push({
      row: r.__row, stock,
      data: {
        id, name, ca_number: ca, ca_expiration: date(r.validade_ca, 'validade_ca'), category: str(r.categoria),
        replacement_days, unit: str(r.unidade) ?? 'un', min_stock,
      },
    })
  })
  const before = ctx.errors.length
  await ctx.save('epi_items', items, 'upsert')
  const failed = new Set(ctx.errors.slice(before).map((e) => e.row_number))

  // Estoque inicial: define o saldo e registra o ajuste
  for (const it of items.filter((i) => i.stock !== null && !failed.has(i.row))) {
    const epi_item_id = it.data.id as string
    const { data: cur } = await ctx.db.from('epi_stock').select('quantity').eq('epi_item_id', epi_item_id).maybeSingle()
    const diff = it.stock! - (cur?.quantity ?? 0)
    const { error } = await ctx.db.from('epi_stock').upsert({ epi_item_id, quantity: it.stock }, { onConflict: 'epi_item_id' })
    if (error) { ctx.err({ __row: it.row, ...it.data }, `Estoque: ${error.message}`); ctx.success--; continue }
    if (diff !== 0) {
      await ctx.db.from('epi_stock_movements').insert({
        epi_item_id, movement_type: 'adjustment', quantity: diff, notes: 'Saldo inicial importado', created_by: ctx.userId,
      })
    }
  }
}

async function importEpiDeliveries(ctx: Ctx, rows: Row[]) {
  const emps = await ctx.employeesByCpf()
  const epis = await ctx.all<{ id: string; name: string; ca_number: string | null; replacement_days: number }>(
    'epi_items', 'id, name, ca_number, replacement_days')
  const existing = await ctx.all<{ id: string; employee_id: string; epi_item_id: string; delivered_at: string }>(
    'epi_deliveries', 'id, employee_id, epi_item_id, delivered_at')
  const byKey = new Map(existing.map((x) => [`${x.employee_id}|${x.epi_item_id}|${x.delivered_at}`, x.id]))
  const seen = new Map<string, number>()
  const items: Item[] = []
  each(ctx, rows, (r) => {
    const c = cpf(r.cpf)
    const employee_id = emps.get(c) ?? fail(`Colaborador com CPF ${c} não encontrado. Importe os colaboradores antes`)
    const ca = str(r.epi_ca), nome = str(r.epi_nome)
    if (!ca && !nome) fail('Informe epi_ca ou epi_nome')
    const epi = (ca && epis.find((e) => norm(e.ca_number) === norm(ca))) || (nome && epis.find((e) => norm(e.name) === norm(nome)))
    if (!epi) fail(`EPI "${ca ?? nome}" não encontrado. Importe os EPIs antes`)
    const delivered_at = date(r.data_entrega, 'data_entrega') ?? fail('Campo obrigatório vazio: data_entrega')
    let expires_at = date(r.data_vencimento, 'data_vencimento')
    if (!expires_at) {
      const d = new Date(delivered_at + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + epi!.replacement_days)
      expires_at = d.toISOString().slice(0, 10)
    }
    if (expires_at < delivered_at) fail('Data de vencimento anterior à entrega')
    const quantity = int(r.quantidade, 'quantidade') ?? 1
    if (quantity <= 0) fail('Quantidade deve ser maior que zero')
    const key = `${employee_id}|${epi!.id}|${delivered_at}`
    uniqueInFile(ctx, seen, key, r, 'Entrega')
    items.push({
      row: r.__row,
      data: {
        id: byKey.get(key) ?? crypto.randomUUID(), employee_id, epi_item_id: epi!.id, quantity, delivered_at, expires_at,
        delivered_by: ctx.userId, paper_receipt_signed: bool(r.ficha_assinada), notes: str(r.observacoes) ?? 'Importado',
      },
    })
  })
  // Histórico importado não baixa estoque.
  await ctx.save('epi_deliveries', items, 'upsert')
}

const HANDLERS: Record<string, (ctx: Ctx, rows: Row[]) => Promise<void>> = {
  job_positions: importJobPositions,
  teams: importTeams,
  employees: importEmployees,
  training_history: importTrainingHistory,
  hr_history: importHrHistory,
  epi_items: importEpiItems,
  epi_deliveries: importEpiDeliveries,
}

// ---------------------------------------------------------------- handler HTTP
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data: caller } = await db.auth.getUser(token)
  if (!caller?.user) return json({ error: 'Não autenticado' }, 401)
  const { data: isTi } = await db.rpc('has_role', { _user: caller.user.id, _role: 'ti' })
  if (!isTi) return json({ error: 'Apenas a TI pode importar dados' }, 403)

  let importId = ''
  try { importId = String((await req.json()).import_id ?? '') } catch { /* corpo inválido */ }
  if (!importId) return json({ error: 'import_id obrigatório' }, 400)

  const { data: imp } = await db.from('data_imports').select('id, entity, file_path, status').eq('id', importId).maybeSingle()
  if (!imp) return json({ error: 'Importação não encontrada' }, 404)
  if (imp.status === 'validating') return json({ error: 'Esta importação já está em processamento' }, 409)
  const handler = HANDLERS[imp.entity]
  if (!handler) return json({ error: `Entidade não suportada: ${imp.entity}` }, 400)

  // Reprocessamento: limpa o relatório anterior
  await db.from('data_import_errors').delete().eq('import_id', importId)
  await db.from('data_imports').update({ status: 'validating', total_rows: 0, success_rows: 0, error_rows: 0, processed_at: null }).eq('id', importId)

  const finish = async (status: 'processed' | 'failed', total: number, ctx?: Ctx, fatal?: string) => {
    const errors = ctx?.errors ?? []
    if (fatal) errors.push({ row_number: 0, row_data: null, error_message: fatal })
    for (const part of chunks(errors)) await db.from('data_import_errors').insert(part.map((e) => ({ import_id: importId, ...e })))
    const error_rows = new Set(errors.filter((e) => e.row_number > 0).map((e) => e.row_number)).size
    const summary = { status, total_rows: total, success_rows: Math.max(0, ctx?.success ?? 0), error_rows, processed_at: new Date().toISOString() }
    await db.from('data_imports').update(summary).eq('id', importId)
    return json({ import_id: importId, ...summary, fatal: fatal ?? null })
  }

  let rows: Row[]
  try {
    const { data: file, error } = await db.storage.from('imports').download(imp.file_path)
    if (error || !file) throw new Error(`Arquivo não encontrado no Storage: ${error?.message ?? imp.file_path}`)
    rows = readRows(new Uint8Array(await file.arrayBuffer()), imp.file_path)
  } catch (e) {
    return finish('failed', 0, undefined, `Não foi possível ler a planilha: ${(e as Error).message}`)
  }
  if (rows.length === 0) return finish('failed', 0, undefined, 'A planilha não tem linhas de dados')

  const headers = new Set(Object.keys(rows[0]).filter((k) => k !== '__row'))
  const ctx = new Ctx(db, importId, caller.user.id, headers)
  try {
    await ctx.init()
    await handler(ctx, rows)
    return finish('processed', rows.length, ctx)
  } catch (e) {
    console.error(e)
    return finish('failed', rows.length, ctx, `Erro inesperado: ${(e as Error).message}`)
  }
})
