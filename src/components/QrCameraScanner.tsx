import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { Camera, CameraOff } from 'lucide-react'

interface Props {
  active: boolean
  onDetected: (nis: string) => void
}

export function QrCameraScanner({ active, onDetected }: Props) {
  const containerId = 'kiosk-qr-camera-reader'
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const lastScanRef = useRef<{ value: string; at: number }>({ value: '', at: 0 })
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!active) return

    let cancelled = false
    const qr = new Html5Qrcode(containerId)
    scannerRef.current = qr

    setError('')
    qr.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      (decodedText) => {
        const nis = decodedText.trim()
        if (!nis) return
        const now = Date.now()
        // Cegah pembacaan ganda dalam 2,5 detik
        if (lastScanRef.current.value === nis && now - lastScanRef.current.at < 2500) {
          return
        }
        lastScanRef.current = { value: nis, at: now }
        onDetected(nis)
      },
      () => {
        // Abaikan frame kosong saat mencari QR
      }
    )
      .then(() => {
        if (!cancelled) setRunning(true)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Kamera tidak dapat diakses.')
        }
      })

    return () => {
      cancelled = true
      setRunning(false)
      void qr
        .stop()
        .then(() => qr.clear())
        .catch(() => {})
    }
  }, [active, onDetected])

  return (
    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
          {running ? (
            <Camera className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <CameraOff className="h-3.5 w-3.5 text-slate-500" />
          )}
          Kamera Laptop / Webcam QR
        </span>
        <span>{running ? 'Aktif' : 'Siap'}</span>
      </div>
      <div id={containerId} className="overflow-hidden rounded-lg" />
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
    </div>
  )
}