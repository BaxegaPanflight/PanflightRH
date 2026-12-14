import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/employees'
import { JOB_STATUS_LABELS } from '../../lib/recruitment'

type Opening = {
  id: string; title: string; status: string; opened_at: string | null; closed_at: string | null; created_at: string
  job_positions: { title: string } | null; departments: { name: string } | null
  candidate_applications: { stage: string }[]
}

export default function JobOpenings() {
  const { hasRole } = useAuth()
  const [list, setList] = useState<Opening[]>([])
  const [status, setStatus] = useState('open')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.from('job_openings')
      .select('id, title, status, opened_at, closed_at, created_at, job_positions(title), departments(name), candidate_applications(stage)')
      .order('created_at', { ascending: false })
      .then(({ data }) => { setList((data ?? []) as unknown as Opening[]); setLoading(false) })
  }, [])

  const shown = list.filter((o) => !status || o.status === status)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Vagas</h1>
        {hasRole('ti', 'rh') && <div className="flex gap-2"><CopyLink /><Link to="/recruitment/job-openings/new" className="btn"><Plus size={16} /> Nova vaga</Link></div>}
      </div>
      <div className="flex gap-1">
        {[['open', 'Abertas'], ['draft', 'Rascunhos'], ['closed', 'Finalizadas'], ['cancelled', 'Canceladas'], ['', 'Todas']].map(([k, v]) => (
          <button key={k} onClick={() => setStatus(k)} className={`rounded-md px-3 py-1 text-sm ${status === k ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 border'}`}>{v}</button>
        ))}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr><th className="th">Vaga</th><th className="th">Cargo</th><th className="th">Setor</th><th className="th">Candidatos</th><th className="th">Abertura</th><th className="th">Situação</th></tr></thead>
          <tbody>
            {shown.map((o) => {
              const apps = o.candidate_applications ?? []
              const pending = apps.filter((a) => a.stage === 'received').length
              return (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="td"><Link to={`/recruitment/job-openings/${o.id}`} className="font-medium text-blue-700 hover:underline">{o.title}</Link></td>
                  <td className="td">{o.job_positions?.title ?? '—'}</td>
                  <td className="td">{o.departments?.name ?? '—'}</td>
                  <td className="td">{apps.length}{pending > 0 && <span className="ml-1 text-xs text-amber-700">({pending} sem triagem)</span>}</td>
                  <td className="td">{fmtDate(o.opened_at)}</td>
                  <td className="td">{JOB_STATUS_LABELS[o.status]}</td>
                </tr>
              )
            })}
            {!loading && shown.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>Nenhuma vaga.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// Link público "Trabalhe conosco" para divulgar
function CopyLink() {
  const [ok, setOk] = useState(false)
  const url = `${location.origin}/trabalhe-conosco`
  return <button className="btn-secondary" title={url} onClick={() => { navigator.clipboard.writeText(url); setOk(true); setTimeout(() => setOk(false), 2000) }}>{ok ? 'Link copiado!' : 'Copiar link de candidatura'}</button>
}
