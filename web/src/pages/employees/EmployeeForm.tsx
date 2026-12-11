import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { loadRefs, validCpf, type Refs } from '../../lib/employees'

type Form = {
  company_id: string; full_name: string; cpf: string; registration_number: string; birth_date: string
  email: string; phone: string; hire_date: string; job_position_id: string; team_id: string; salary: string
  status: string; cep: string; street: string; number: string; district: string; city: string; state: string
}
const EMPTY: Form = {
  company_id: '', full_name: '', cpf: '', registration_number: '', birth_date: '', email: '', phone: '',
  hire_date: new Date().toISOString().slice(0, 10), job_position_id: '', team_id: '', salary: '', status: 'active',
  cep: '', street: '', number: '', district: '', city: '', state: '',
}
const ADDR = ['cep', 'street', 'number', 'district', 'city', 'state'] as const

export default function EmployeeForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const [refs, setRefs] = useState<Refs>({ companies: [], depts: [], teams: [], positions: [] })
  const [f, setF] = useState<Form>(EMPTY)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    (async () => {
      const r = await loadRefs()
      setRefs(r)
      if (!id) { if (r.companies.length === 1) setF((x) => ({ ...x, company_id: r.companies[0].id })); return }
      const { data } = await supabase.from('employees').select('*').eq('id', id).maybeSingle()
      if (!data) { setErr('Colaborador não encontrado'); return }
      const a = (data.address ?? {}) as Record<string, string>
      setF({
        company_id: data.company_id, full_name: data.full_name, cpf: data.cpf, registration_number: data.registration_number ?? '',
        birth_date: data.birth_date ?? '', email: data.email ?? '', phone: data.phone ?? '', hire_date: data.hire_date,
        job_position_id: data.job_position_id ?? '', team_id: data.team_id ?? '', salary: data.salary?.toString() ?? '',
        status: data.status, ...Object.fromEntries(ADDR.map((k) => [k, a[k] ?? ''])) as Pick<Form, typeof ADDR[number]>,
      })
    })()
  }, [id])

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault()
    const cpf = f.cpf.replace(/\D/g, '')
    if (!validCpf(cpf)) return setErr('CPF inválido')
    if (!f.company_id) return setErr('Selecione a empresa')
    const salary = f.salary ? Number(f.salary.replace(/\./g, '').replace(',', '.')) : null
    if (salary !== null && (!Number.isFinite(salary) || salary < 0)) return setErr('Salário inválido')
    const address = Object.fromEntries(ADDR.filter((k) => f[k].trim()).map((k) => [k, f[k].trim()]))
    const row: Record<string, unknown> = {
      company_id: f.company_id, full_name: f.full_name.trim(), cpf, registration_number: f.registration_number.trim() || null,
      birth_date: f.birth_date || null, email: f.email.trim().toLowerCase() || null, phone: f.phone.trim() || null,
      hire_date: f.hire_date, job_position_id: f.job_position_id || null, team_id: f.team_id || null, salary,
      address: Object.keys(address).length ? address : null,
    }
    // Situação: só ativo/afastado aqui; desligamento tem tela própria. pending_setup é calculado pelo banco.
    if (id && f.status !== 'terminated') row.status = f.status === 'on_leave' ? 'on_leave' : 'active'
    setSaving(true); setErr('')
    const q = id ? supabase.from('employees').update(row).eq('id', id).select('id').single()
      : supabase.from('employees').insert(row).select('id').single()
    const { data, error } = await q
    setSaving(false)
    if (error) {
      return setErr(error.message.includes('employees_cpf_key') ? 'Já existe colaborador com este CPF'
        : error.message.includes('registration_number') ? 'Matrícula já usada por outro colaborador' : error.message)
    }
    // Admissão: atribui os cursos de integração
    if (!id) await supabase.rpc('assign_onboarding_trainings', { _employee_id: data.id })
    nav(`/employees/${data.id}`)
  }

  const positions = refs.positions.filter((p) => p.company_id === f.company_id)
  const teams = refs.teams.filter((t) => refs.depts.find((d) => d.id === t.department_id)?.company_id === f.company_id)
  const field = (k: keyof Form, label: string, props: Record<string, unknown> = {}) => (
    <div><label className="label">{label}</label><input className="input" value={f[k]} onChange={set(k)} {...props} /></div>
  )

  return (
    <form onSubmit={submit} className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">{id ? 'Editar colaborador' : 'Admissão'}</h1>
      {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {refs.companies.length === 0 && <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">Nenhuma empresa cadastrada. A TI cadastra em Estrutura.</p>}

      <section className="card grid gap-3 md:grid-cols-2">
        <h2 className="font-medium md:col-span-2">Dados pessoais</h2>
        <div className="md:col-span-2">{field('full_name', 'Nome completo *', { required: true })}</div>
        {field('cpf', 'CPF *', { required: true, inputMode: 'numeric', disabled: !!id })}
        {field('birth_date', 'Nascimento', { type: 'date' })}
        {field('email', 'E-mail', { type: 'email' })}
        {field('phone', 'Telefone')}
      </section>

      <section className="card grid gap-3 md:grid-cols-3">
        <h2 className="font-medium md:col-span-3">Endereço</h2>
        {field('cep', 'CEP')}
        <div className="md:col-span-2">{field('street', 'Logradouro')}</div>
        {field('number', 'Número')}
        {field('district', 'Bairro')}
        {field('city', 'Cidade')}
        {field('state', 'UF', { maxLength: 2 })}
      </section>

      <section className="card grid gap-3 md:grid-cols-2">
        <h2 className="font-medium md:col-span-2">Contrato</h2>
        {refs.companies.length > 1 && (
          <div className="md:col-span-2"><label className="label">Empresa *</label>
            <select className="input" value={f.company_id} onChange={set('company_id')} required disabled={!!id}>
              <option value="">Selecione…</option>{refs.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></div>
        )}
        {field('registration_number', 'Matrícula')}
        {field('hire_date', 'Data de admissão *', { type: 'date', required: true })}
        <div><label className="label">Cargo</label>
          <select className="input" value={f.job_position_id} onChange={set('job_position_id')}>
            <option value="">—</option>{positions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select></div>
        <div><label className="label">Equipe</label>
          <select className="input" value={f.team_id} onChange={set('team_id')}>
            <option value="">— (fica com cadastro pendente)</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{refs.depts.find((d) => d.id === t.department_id)?.name} / {t.name}</option>)}
          </select></div>
        {field('salary', 'Salário (R$)', { inputMode: 'decimal', placeholder: '0,00' })}
        {id && f.status !== 'terminated' && (
          <div><label className="label">Situação</label>
            <select className="input" value={f.status === 'on_leave' ? 'on_leave' : 'active'} onChange={set('status')}>
              <option value="active">Ativo</option><option value="on_leave">Afastado</option>
            </select></div>
        )}
        <p className="text-xs text-slate-500 md:col-span-2">Mudanças de cargo, equipe, salário e afastamento entram automaticamente no histórico funcional.</p>
      </section>

      <div className="flex gap-2">
        <button className="btn" disabled={saving}>{saving ? 'Salvando…' : 'Salvar'}</button>
        <button type="button" className="btn-secondary" onClick={() => nav(-1)}>Cancelar</button>
      </div>
    </form>
  )
}
