import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode'
import { Camera, CameraOff } from 'lucide-react'

interface Props {
  active: boolean
  onDetected: (nis: string) => void
}

export function QrCameraScanner({ active, onDetected }: Props) {
  const containerId = 'kiosk-qr-camera-reader'
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const onDetectedRef = useRef(onDetected)
  const lastScanRef = useRef<{ value: string; at: number }>({ value: '', at: 0 })
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    onDetectedRef.current = onDetected
  }, [onDetected])

  useEffect(() => {
    if (!active) {
      setRunning(false)
      return
    }

    let cancelled = false
    let started = false
    const qr = new Html5Qrcode(containerId)
    scannerRef.current = qr

    setError('')

    const startScanner = async () => {
      try {
        await qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (cancelled) return
            const nis = decodedText.trim()
            if (!nis) return
            const now = Date.now()
            if (
              lastScanRef.current.value === nis &&
              now - lastScanRef.current.at < 2500
            ) {
              return
            }
            lastScanRef.current = { value: nis, at: now }
            onDetectedRef.current(nis)
          },
          () => {
            // Abaikan frame tanpa QR
          }
        )

        if (cancelled) {
          await safeStopAndClear(qr)
          return
        }

        started = true
        setRunning(true)
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            err instanceof Error
              ? err.message
              : typeof err === 'string'
                ? err
                : 'Kamera tidak dapat diakses.'
          setError(msg)
        }
      }
    }

    void startScanner()

    return () => {
      cancelled = true
      setRunning(false)
      scannerRef.current = null
      if (started) {
        void safeStopAndClear(qr)
      } else {
        try {
          qr.clear()
        } catch {
          // Abaikan jika belum ter-render
        }
      }
    }
  }, [active])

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
        <span>{running ? 'Aktif' : 'Menyiapkan...'}</span>
      </div>
      <div id={containerId} className="overflow-hidden rounded-lg" />
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
    </div>
  )
}

async function safeStopAndClear(qr: Html5Qrcode): Promise<void> {
  try {
    const state = qr.getState()
    if (
      state === Html5QrcodeScannerState.SCANNING ||
      state === Html5QrcodeScannerState.PAUSED
    ) {
      await qr.stop()
    }
  } catch {
    // Abaikan jika scanner sudah berhenti
  }

  try {
    qr.clear()
  } catch {
    // Abaikan error pembersihan DOM
  }
}