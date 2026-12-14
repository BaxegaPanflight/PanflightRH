import { useEffect, useState } from 'react'
import { Moon, Sun, Monitor } from 'lucide-react'

export type ThemePref = 'light' | 'dark' | 'system'
const KEY = 'theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

export function applyTheme(pref: ThemePref) {
  const dark = pref === 'dark' || (pref === 'system' && media().matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(() => (localStorage.getItem(KEY) as ThemePref) || 'system')
  useEffect(() => {
    localStorage.setItem(KEY, pref); applyTheme(pref)
    if (pref !== 'system') return
    const m = media(), on = () => applyTheme('system')
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [pref])
  return [pref, setPref] as const
}

const NEXT: Record<ThemePref, ThemePref> = { light: 'dark', dark: 'system', system: 'light' }
const LABEL: Record<ThemePref, string> = { light: 'Tema claro', dark: 'Tema escuro', system: 'Tema do sistema' }

// Alterna claro → escuro → sistema
export function ThemeButton({ compact = false }: { compact?: boolean }) {
  const [pref, setPref] = useTheme()
  const Icon = pref === 'dark' ? Moon : pref === 'light' ? Sun : Monitor
  return (
    <button onClick={() => setPref(NEXT[pref])} title={`${LABEL[pref]} (clique para trocar)`} aria-label={LABEL[pref]}
      className={`flex items-center gap-1 rounded p-1 text-slate-600 hover:bg-slate-100 ${compact ? '' : 'text-sm'}`}>
      <Icon size={compact ? 18 : 14} />{!compact && <span>{LABEL[pref]}</span>}
    </button>
  )
}
