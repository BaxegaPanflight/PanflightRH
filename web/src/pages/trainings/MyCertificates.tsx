import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/employees'

type C = { id: string; certificate_code: string; issued_at: string; expires_at: string | null; courses: { title: string } | null }

export default function MyCertificates() {
  const { profile } = useAuth()
  const [list, setList] = useState<C[]>([])
  useEffect(() => {
    if (!profile?.employee_id) return
    supabase.from('certificates').select('id, certificate_code, issued_at, expires_at, courses(title)').eq('employee_id', profile.employee_id)
      .order('issued_at', { ascending: false }).then(({ data }) => setList((data ?? []) as unknown as C[]))
  }, [profile?.employee_id])
  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Meus certificados</h1>
      {list.map((c) => {
        const expired = c.expires_at && c.expires_at < today
        return (
          <div key={c.id} className="card flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <Award className={expired ? 'text-slate-400' : 'text-amber-500'} />
              <div>
                <div className="font-medium">{c.courses?.title}</div>
                <div className="text-xs text-slate-500">Emitido em {fmtDate(c.issued_at)} · {c.expires_at ? <span className={expired ? 'text-red-700' : ''}>{expired ? 'venceu' : 'válido até'} {fmtDate(c.expires_at)}</span> : 'sem vencimento'} · {c.certificate_code}</div>
              </div>
            </div>
            <Link to={`/certificates/${c.id}`} className="btn-secondary">Ver / imprimir</Link>
          </div>
        )
      })}
      {list.length === 0 && <p className="text-sm text-slate-500">Nenhum certificado ainda.</p>}
    </div>
  )
}
