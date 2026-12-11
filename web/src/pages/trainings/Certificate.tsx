import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/employees'

type C = {
  certificate_code: string; issued_at: string; expires_at: string | null
  courses: { title: string; workload_hours: number | null } | null
  employees: { full_name: string; cpf: string; companies: { name: string; cnpj: string | null } | null } | null
}

// Certificado para imprimir ou salvar em PDF pelo navegador. Acesso controlado pela RLS de certificates (RS-22).
export default function Certificate() {
  const { id } = useParams()
  const [c, setC] = useState<C | null | undefined>(undefined)
  useEffect(() => {
    supabase.from('certificates')
      .select('certificate_code, issued_at, expires_at, courses(title, workload_hours), employees(full_name, cpf, companies(name, cnpj))')
      .eq('id', id!).maybeSingle().then(({ data }) => setC(data as unknown as C))
  }, [id])

  if (c === undefined) return <p className="text-slate-500">Carregando…</p>
  if (c === null) return <p>Certificado não encontrado ou sem permissão de acesso.</p>
  const cpf = c.employees?.cpf.replace(/^(\d{3})\d{6}(\d{2})$/, '$1.***.***-$2')

  return (
    <div className="space-y-4">
      <button className="btn print:hidden" onClick={() => window.print()}><Printer size={16} /> Imprimir / salvar PDF</button>
      <div className="mx-auto max-w-4xl border-8 border-double border-blue-900 bg-white p-10 text-center print:max-w-none print:border-4">
        <div className="text-sm uppercase tracking-widest text-slate-500">{c.employees?.companies?.name}</div>
        <h1 className="mt-6 font-serif text-4xl font-bold text-blue-900">Certificado</h1>
        <p className="mt-8 text-lg">Certificamos que</p>
        <p className="mt-2 font-serif text-3xl font-semibold">{c.employees?.full_name}</p>
        <p className="text-sm text-slate-500">CPF {cpf}</p>
        <p className="mt-6 text-lg">concluiu com aproveitamento o treinamento</p>
        <p className="mt-2 text-2xl font-semibold">{c.courses?.title}</p>
        {c.courses?.workload_hours && <p className="mt-1">com carga horária de {Number(c.courses.workload_hours)} horas</p>}
        <p className="mt-6">em {fmtDate(c.issued_at)}{c.expires_at && <>, com validade até {fmtDate(c.expires_at)}</>}.</p>
        <div className="mt-16 flex justify-around">
          <div className="w-56 border-t border-slate-400 pt-1 text-sm">Responsável pelo treinamento</div>
          <div className="w-56 border-t border-slate-400 pt-1 text-sm">Recursos Humanos</div>
        </div>
        <p className="mt-10 text-xs text-slate-500">Código de verificação: {c.certificate_code}</p>
      </div>
    </div>
  )
}
