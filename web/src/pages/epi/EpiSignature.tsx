import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, PenLine, ShieldAlert } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/employees'

export const EPI_TERM = 'Declaro que recebi os Equipamentos de Proteção Individual abaixo, em perfeito estado, e que fui orientado sobre o uso correto, a guarda e a conservação, comprometendo-me a utilizá-los apenas para a finalidade a que se destinam e a comunicar qualquer alteração que os torne impróprios para uso (NR-6).'

// Quadro para desenhar a assinatura com dedo, caneta ou mouse
function SignaturePad({ onChange }: { onChange: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const strokes = useRef(0)

  useEffect(() => {
    const c = ref.current!
    const ratio = window.devicePixelRatio || 1
    c.width = c.offsetWidth * ratio; c.height = c.offsetHeight * ratio
    const ctx = c.getContext('2d')!
    ctx.scale(ratio, ratio); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0f172a'
  }, [])

  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const down = (e: React.PointerEvent) => {
    e.preventDefault(); ref.current!.setPointerCapture(e.pointerId); drawing.current = true
    const ctx = ref.current!.getContext('2d')!; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y)
  }
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return
    const ctx = ref.current!.getContext('2d')!; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); strokes.current++
  }
  const up = () => {
    if (!drawing.current) return
    drawing.current = false
    onChange(strokes.current > 15 ? ref.current!.toDataURL('image/png') : null)
  }
  const clear = () => {
    const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); strokes.current = 0; onChange(null)
  }

  return (
    <div className="space-y-1">
      <canvas ref={ref} className="h-44 w-full touch-none rounded border-2 border-dashed border-slate-300 bg-white"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
      <div className="flex justify-between text-xs text-slate-500"><span>Assine dentro do quadro</span><button type="button" className="text-blue-700" onClick={clear}>limpar</button></div>
    </div>
  )
}

type Pending = { id: string; quantity: number; delivered_at: string; epi_items: { name: string; ca_number: string | null } | null }

// Coleta: RH no aparelho da empresa junto ao colaborador, ou o próprio colaborador em "Meus EPIs"
export function SignTermDialog({ employeeId, employeeName, pending, mine, onDone, onClose }:
  { employeeId: string; employeeName: string; pending: Pending[]; mine: boolean; onDone: () => void; onClose: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set(pending.map((p) => p.id)))
  const [png, setPng] = useState<string | null>(null)
  const [agree, setAgree] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (!sel.size) return setErr('Selecione ao menos um EPI')
    if (!png) return setErr('Faça a assinatura no quadro')
    if (!agree) return setErr('Marque a confirmação de leitura do termo')
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('sign_epi_receipt', {
      _employee_id: employeeId, _delivery_ids: [...sel], _signature_png: png, _term_text: EPI_TERM, _user_agent: navigator.userAgent,
    })
    setBusy(false)
    if (error) return setErr(error.message)
    onDone()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-2 sm:items-center print:hidden">
      <div className="max-h-[95vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-lg bg-white p-4">
        <h2 className="text-lg font-semibold">Termo de recebimento de EPI</h2>
        {!mine && <p className="rounded bg-blue-50 p-2 text-xs text-blue-900">Entregue o aparelho a <b>{employeeName}</b> para ler e assinar.</p>}
        <p className="text-sm">{EPI_TERM}</p>
        <ul className="divide-y rounded border text-sm">
          {pending.map((p) => (
            <li key={p.id}><label className="flex items-center gap-2 p-2">
              <input type="checkbox" checked={sel.has(p.id)} onChange={() => setSel((s) => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n })} />
              <span className="flex-1">{p.epi_items?.name}{p.epi_items?.ca_number && <span className="text-slate-500"> · CA {p.epi_items.ca_number}</span>}</span>
              <span className="text-slate-500">{p.quantity} un. · {fmtDate(p.delivered_at)}</span>
            </label></li>
          ))}
        </ul>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          Eu, {employeeName}, li o termo e confirmo o recebimento dos itens marcados.</label>
        <SignaturePad onChange={setPng} />
        <p className="text-xs text-slate-500">Serão registrados data e hora, IP, aparelho e um código de integridade do documento.</p>
        {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
        <div className="flex gap-2"><button className="btn" disabled={busy} onClick={submit}><PenLine size={16} /> {busy ? 'Registrando…' : 'Assinar'}</button>
          <button className="btn-secondary" onClick={onClose}>Cancelar</button></div>
      </div>
    </div>
  )
}

type Sig = {
  id: string; signer_name: string; signed_at: string; ip: string | null; user_agent: string | null; collected_by_employee: boolean
  document_hash: string; signature_png: string; deliveries_snapshot: { epi: string; ca: string | null; quantity: number; delivered_at: string }[]
}

// Termos assinados; na impressão da ficha saem com a imagem da assinatura e o código de integridade
export function SignedTerms({ employeeId, reload }: { employeeId: string; reload: number }) {
  const [list, setList] = useState<Sig[]>([])
  const [check, setCheck] = useState<Record<string, boolean>>({})
  useEffect(() => {
    supabase.from('epi_receipt_signatures').select('id, signer_name, signed_at, ip, user_agent, collected_by_employee, document_hash, signature_png, deliveries_snapshot')
      .eq('employee_id', employeeId).order('signed_at', { ascending: false }).then(({ data }) => setList((data ?? []) as Sig[]))
  }, [employeeId, reload])
  async function verify(id: string) {
    const { data } = await supabase.rpc('verify_epi_signature', { _id: id })
    setCheck((c) => ({ ...c, [id]: !!data }))
  }
  if (!list.length) return null
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold uppercase text-slate-500">Termos assinados eletronicamente</h2>
      {list.map((s) => (
        <div key={s.id} className="card break-inside-avoid space-y-2 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div><b>{s.signer_name}</b> · {new Date(s.signed_at).toLocaleString('pt-BR')}</div>
              <div className="text-xs text-slate-600">{s.deliveries_snapshot.map((d) => `${d.epi}${d.ca ? ` (CA ${d.ca})` : ''} ×${d.quantity}`).join(' · ')}</div>
              <div className="text-xs text-slate-500">{s.collected_by_employee ? 'Assinado pelo próprio colaborador' : 'Coletado pelo RH'} · IP {s.ip ?? '—'}</div>
              <div className="break-all font-mono text-[10px] text-slate-500">SHA-256 {s.document_hash}</div>
            </div>
            <img src={s.signature_png} alt={`Assinatura de ${s.signer_name}`} className="h-16 rounded border bg-white" />
          </div>
          <div className="print:hidden">
            {check[s.id] === undefined ? <button className="text-xs text-blue-700" onClick={() => verify(s.id)}>verificar integridade</button>
              : check[s.id] ? <span className="flex items-center gap-1 text-xs text-green-700"><CheckCircle2 size={14} /> Documento íntegro: nada foi alterado desde a assinatura</span>
              : <span className="flex items-center gap-1 text-xs text-red-700"><ShieldAlert size={14} /> Atenção: o registro não confere com o código de integridade</span>}
          </div>
        </div>
      ))}
    </section>
  )
}
