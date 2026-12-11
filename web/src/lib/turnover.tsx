export const RISK_LABELS: Record<string, string> = { low: 'Baixo', medium: 'Médio', high: 'Alto' }
const RISK_COLORS: Record<string, string> = { low: 'bg-green-100 text-green-800', medium: 'bg-amber-100 text-amber-800', high: 'bg-red-100 text-red-800' }

export function RiskBadge({ level, score }: { level: string; score?: number }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${RISK_COLORS[level] ?? 'bg-slate-100'}`}>{RISK_LABELS[level] ?? level}{score !== undefined && ` · ${Math.round(score)}`}</span>
}

export type Factor = { factor: string; direction: 'aumenta' | 'reduz'; weight: string; detail: string }

export function Factors({ factors }: { factors: Factor[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {factors.map((f, i) => (
        <li key={i} className="flex gap-2">
          <span className={f.direction === 'aumenta' ? 'text-red-600' : 'text-green-600'}>{f.direction === 'aumenta' ? '▲' : '▼'}</span>
          <span><b>{f.factor}</b> <span className="text-xs text-slate-500">(peso {f.weight})</span> — {f.detail}</span>
        </li>
      ))}
    </ul>
  )
}

export const AI_NOTICE = 'Estimativa da IA com dados pseudonimizados, para ação preventiva. Não use como base de decisão sobre a pessoa; a decisão é sempre humana.'
