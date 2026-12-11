import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { IScannerControls } from '@zxing/browser'
import { Camera, X } from 'lucide-react'
import { supabase } from './supabase'

// Conteúdo dos QR codes gerados pela plataforma (só o id: nada de dado pessoal no código)
export const empCode = (id: string) => `PFC:${id}`
export const epiCode = (id: string) => `PFE:${id}`

export type Resolved = { kind: 'employee'; id: string } | { kind: 'epi'; id: string } | null

// Aceita QR da plataforma, código de barras do fabricante, CA, matrícula ou CPF (leitor USB digita como teclado)
export async function resolveCode(raw: string, want?: 'employee' | 'epi'): Promise<Resolved> {
  const c = raw.trim()
  if (!c) return null
  const m = c.match(/^PF([CE]):([0-9a-f-]{36})$/i)
  if (m) {
    const kind = m[1].toUpperCase() === 'C' ? 'employee' : 'epi'
    return !want || want === kind ? { kind, id: m[2].toLowerCase() } : null
  }
  if (want !== 'employee') {
    const { data } = await supabase.from('epi_items').select('id').or(`barcode.eq.${c},ca_number.eq.${c}`).eq('is_active', true).limit(1)
    if (data?.length) return { kind: 'epi', id: data[0].id }
  }
  if (want !== 'epi') {
    const digits = c.replace(/\D/g, '')
    const { data } = await supabase.from('employees').select('id').neq('status', 'terminated')
      .or(digits.length === 11 ? `registration_number.eq.${c},cpf.eq.${digits}` : `registration_number.eq.${c}`).limit(2)
    if (data?.length === 1) return { kind: 'employee', id: data[0].id }
  }
  return null
}

export function QrImg({ value, size = 128 }: { value: string; size?: number }) {
  const [src, setSrc] = useState('')
  useEffect(() => { QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M' }).then(setSrc) }, [value, size])
  return src ? <img src={src} width={size} height={size} alt="QR code" /> : <div style={{ width: size, height: size }} />
}

// Leitura pela câmera (QR e códigos de barras comuns: EAN, Code 128…)
export function ScanButton({ onCode, label = 'Ler código' }: { onCode: (code: string) => void; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}><Camera size={16} /> {label}</button>
      {open && <Scanner onClose={() => setOpen(false)} onCode={(c) => { setOpen(false); onCode(c) }} />}
    </>
  )
}

function Scanner({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let controls: IScannerControls | undefined, done = false
    import('@zxing/browser').then(({ BrowserMultiFormatReader }) => new BrowserMultiFormatReader().decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current!, (res) => {
      if (res && !done) { done = true; navigator.vibrate?.(80); onCode(res.getText()) }
    })).then((c) => { controls = c; if (done) c.stop() })
      .catch((e) => setErr(e?.name === 'NotAllowedError' ? 'Permita o acesso à câmera no navegador.' : 'Não foi possível abrir a câmera (o site precisa estar em https).'))
    return () => controls?.stop()
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/80 p-4" onClick={onClose}>
      <div className="relative w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <video ref={video} className="w-full rounded bg-black" muted playsInline />
        <div className="pointer-events-none absolute inset-8 rounded border-2 border-white/70" />
        <button aria-label="Fechar" className="absolute right-2 top-2 rounded-full bg-white p-1" onClick={onClose}><X size={18} /></button>
      </div>
      <p className="text-sm text-white">{err || 'Aponte a câmera para o QR code ou código de barras'}</p>
    </div>
  )
}
