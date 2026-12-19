import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCircle2, CloudUpload, RefreshCw, Volume2, Wifi, WifiOff } from 'lucide-react'
import {
  enqueueScan,
  findSantriByNis,
  getAllJadwal,
  getPendingScans,
  type SantriCache,
} from '../db/offlineDb'
import { detectWaktuShalat, getWitaParts } from '../lib/waktuShalat'
import { pullMasterData, pushPendingScans } from '../lib/syncBatch'

interface LastScanView {
  nis: string
  nama: string
  asrama: string
  foto_url?: string | null
  waktu_shalat: string
  status: string
  needsReview?: boolean
}

function createClientUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function playBeep(ok: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = ok ? 'sine' : 'sawtooth'
    osc.frequency.value = ok ? 880 : 280
    gain.gain.value = 0.08
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + (ok ? 0.12 : 0.28))
  } catch {
    // Abaikan jika audio diblokir browser sebelum interaksi
  }
}

export function KioskScanPage() {
  const inputRef = useRef<HTMLInputElement>(null)
  const submitLockRef = useRef(false)
  const [nisInput, setNisInput] = useState('')
  const [posId, setPosId] = useState('tablet_utama')
  const [pendingCount, setPendingCount] = useState(0)
  const [syncMessage, setSyncMessage] = useState('')
  const [isErrorMessage, setIsErrorMessage] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [clock, setClock] = useState(() => getWitaParts())
  const [lastScan, setLastScan] = useState<LastScanView | null>(null)
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)

  const refreshPendingCount = async () => {
    const list = await getPendingScans()
    setPendingCount(list.length)
  }

  useEffect(() => {
    refreshPendingCount()
    const timer = window.setInterval(() => setClock(getWitaParts()), 1000)
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    const keepFocus = () => {
      const active = document.activeElement
      const isEditingOtherField =
        active instanceof HTMLInputElement && active !== inputRef.current
      if (!isEditingOtherField && active !== inputRef.current) {
        inputRef.current?.focus()
      }
    }
    keepFocus()
    const id = window.setInterval(keepFocus, 1500)
    return () => window.clearInterval(id)
  }, [])

  const submitScanNis = async (rawNis: string) => {
    if (submitLockRef.current) return
    const nis = rawNis.trim()
    setNisInput('')
    if (!nis) return

    submitLockRef.current = true
    setIsSubmitting(true)
    try {
      const now = new Date()
      const jadwalList = await getAllJadwal()
      const detected = detectWaktuShalat(jadwalList, now) ?? {
        waktu_shalat: 'Maghrib' as const,
        status: 'Hadir' as const,
        tanggal: getWitaParts(now).tanggal,
      }

      const santri: SantriCache | undefined = await findSantriByNis(nis)
      const clientUuid = createClientUuid()

      await enqueueScan({
        client_uuid: clientUuid,
        nis,
        tanggal: detected.tanggal,
        waktu_shalat: detected.waktu_shalat,
        jam_scan: now.toISOString(),
        status: detected.status,
        pos_id: posId.trim() || 'tablet_utama',
        sync_status: 'pending',
        needs_review: !santri,
      })

      await refreshPendingCount()
      playBeep(Boolean(santri))
      setIsErrorMessage(false)
      setSyncMessage(
        santri
          ? `Tercatat di antrean offline: ${santri.nama} (${detected.waktu_shalat})`
          : `NIS ${nis} masuk antrean offline (perlu verifikasi)`
      )

      setLastScan({
        nis,
        nama: santri?.nama ?? 'NIS Tidak Ditemukan di Cache',
        asrama: santri?.asrama ?? 'Perlu cek data santri',
        foto_url: santri?.foto_url,
        waktu_shalat: detected.waktu_shalat,
        status: detected.status,
        needsReview: !santri,
      })
    } catch (err) {
      playBeep(false)
      setIsErrorMessage(true)
      setSyncMessage(`Gagal menyimpan scan: ${(err as Error).message}`)
    } finally {
      submitLockRef.current = false
      setIsSubmitting(false)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  const handleScanSubmit = async (e: FormEvent) => {
    e.preventDefault()
    await submitScanNis(nisInput)
  }

  const handlePullMaster = async () => {
    setIsSyncing(true)
    setIsErrorMessage(false)
    setSyncMessage('')
    try {
      const res = await pullMasterData()
      setSyncMessage(`Cache diperbarui: ${res.santriCount} santri, ${res.jadwalCount} jadwal.`)
    } catch (err) {
      setIsErrorMessage(true)
      setSyncMessage(`Gagal tarik data: ${(err as Error).message}`)
    } finally {
      setIsSyncing(false)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  const handleSyncNow = async () => {
    setIsSyncing(true)
    setIsErrorMessage(false)
    setSyncMessage('')
    try {
      const res = await pushPendingScans()
      await refreshPendingCount()
      setIsErrorMessage(res.failed > 0)
      setSyncMessage(`Sinkron selesai: ${res.synced} masuk, ${res.failed} gagal.`)
    } catch (err) {
      setIsErrorMessage(true)
      setSyncMessage(`Gagal sinkron: ${(err as Error).message}`)
    } finally {
      setIsSyncing(false)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 flex flex-col justify-between">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-emerald-400">Kiosk Absen Shalat</p>
          <h1 className="text-2xl font-bold">
            {clock.tanggal} • {clock.jam} WITA
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              isOnline ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'Online' : 'Offline Mode'}
          </span>

          <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold">
            Pending: {pendingCount}
          </span>

          <button
            type="button"
            onClick={handlePullMaster}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            Perbarui Data Santri
          </button>

          <button
            type="button"
            onClick={handleSyncNow}
            disabled={isSyncing || pendingCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <CloudUpload className="w-4 h-4" />
            Sinkronkan Sekarang
          </button>
        </div>
      </header>

      <main className="my-auto py-8 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
        <form
          onSubmit={handleScanSubmit}
          className="space-y-4 bg-slate-900 border border-slate-800 rounded-2xl p-6"
        >
          <label className="block text-sm text-slate-300">
            Arahkan Barcode ID Card Santri (Auto-Focus Scanner)
          </label>
          <input
            ref={inputRef}
            type="text"
            value={nisInput}
            onChange={(e) => setNisInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void submitScanNis(e.currentTarget.value)
              }
            }}
            placeholder="Scan NIS di sini..."
            autoFocus
            disabled={isSubmitting}
            className="w-full rounded-xl bg-slate-950 border border-emerald-500/60 px-4 py-4 text-2xl font-mono tracking-wider text-white outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-70"
          />

          <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
            <label className="flex items-center gap-2">
              <span>Kode Pos:</span>
              <input
                type="text"
                value={posId}
                onChange={(e) => setPosId(e.target.value)}
                className="rounded bg-slate-800 px-2 py-1 text-slate-200 w-36"
              />
            </label>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <Volume2 className="w-3.5 h-3.5" /> Bunyi aktif
              </span>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Catat
              </button>
            </div>
          </div>

          {syncMessage && (
            <p className={`text-sm ${isErrorMessage ? 'text-rose-400' : 'text-emerald-300'}`}>
              {syncMessage}
            </p>
          )}
        </form>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 min-h-56 flex flex-col justify-center">
          {lastScan ? (
            <div className="flex items-center gap-5">
              {lastScan.foto_url ? (
                <img
                  src={lastScan.foto_url}
                  alt={lastScan.nama}
                  className="w-24 h-24 rounded-xl object-cover border border-slate-700"
                />
              ) : (
                <div className="w-24 h-24 rounded-xl bg-slate-800 flex items-center justify-center text-2xl font-bold text-slate-400">
                  {lastScan.nama.slice(0, 1)}
                </div>
              )}
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  {lastScan.waktu_shalat} • {lastScan.status}
                </div>
                <h2 className="text-2xl font-bold">{lastScan.nama}</h2>
                <p className="text-slate-400">
                  Asrama: {lastScan.asrama} • NIS: <span className="font-mono">{lastScan.nis}</span>
                </p>
                {lastScan.needsReview && (
                  <p className="text-xs text-amber-300 pt-1">
                    Tersimpan di antrean offline dengan tanda perlu verifikasi.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-center text-slate-500">
              Menunggu scan barcode pertama di tablet...
            </p>
          )}
        </div>
      </main>

      <footer className="text-xs text-slate-500 border-t border-slate-800 pt-3">
        Mode offline-first aktif: data tersimpan di IndexedDB tablet dan aman dikirim ulang tanpa duplikasi.
      </footer>
    </div>
  )
}