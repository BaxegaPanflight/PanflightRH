export const DELIVERY_STATUS_LABELS: Record<string, string> = {
  active: 'Em uso', replaced: 'Trocado', returned: 'Devolvido', corrected: 'Corrigido',
}
export const MOVEMENT_LABELS: Record<string, string> = { entry: 'Entrada', delivery: 'Entrega', adjustment: 'Ajuste', return: 'Devolução' }
export const CORRECTABLE_FIELDS: Record<string, string> = {
  quantity: 'Quantidade', delivered_at: 'Data de entrega', expires_at: 'Vencimento', paper_receipt_signed: 'Ficha assinada', notes: 'Observações',
}

export const today = () => new Date().toISOString().slice(0, 10)
export const daysUntil = (d: string) => Math.round((new Date(d + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 86400000)

// Situação de validade de uma entrega em uso
export function ExpiryBadge({ status, expires }: { status: string; expires: string }) {
  if (status !== 'active') return <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{DELIVERY_STATUS_LABELS[status] ?? status}</span>
  const d = daysUntil(expires)
  const [c, t] = d < 0 ? ['bg-red-100 text-red-800', `vencido há ${-d} d`] : d <= 30 ? ['bg-amber-100 text-amber-800', d === 0 ? 'vence hoje' : `vence em ${d} d`] : ['bg-green-100 text-green-800', 'em dia']
  return <span className={`rounded px-2 py-0.5 text-xs ${c}`}>{t}</span>
}
