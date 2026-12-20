import { useCallback, useEffect, useRef, useState } from 'react'
import {
  RefreshCw,
  CloudUpload,
  Wifi,
  WifiOff,
  Volume2,
  VolumeX,
  Lock,
  Camera,
  X,
} from 'lucide-react'
import { DashboardAdmin } from './components/DashboardAdmin'
import { QrCameraScanner } from './components/QrCameraScanner'
import { pullMasterData, pushPendingScans } from './lib/syncBatch'
import {
  enqueueScan,
  findSantriByNis,
  getAllJadwal,
  getPendingScans,
  type StatusAbsen,
  type WaktuShalat,
} from './db/offlineDb'

type ViewMode = 'kiosk' | 'admin'

interface LastScanInfo {
  nis: string
  nama: string
  asrama: string
  waktuShalat: string
  status: string
}

const ADMIN_PIN =
  (import.meta.env.VITE_PEMBINA_PIN as string | undefined)?.trim() || '1234'
const PIN_SESSION_KEY = 'absen_shalat_admin_unlocked'

function formatWitaDateTime(date: Date): { tanggal: string; jam: string } {
  const tanggal = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)

  const jam = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)

  return { tanggal, jam }
}

function jamMenitWita(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function playBeep(enabled: boolean, isError = false) {
  if (!enabled || typeof window === 'undefined') return
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return

  try {
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = isError ? 'sawtooth' : 'sine'
    osc.frequency.value = isError ? 260 : 880
    gain.gain.value = 0.08
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + (isError ? 0.22 : 0.12))
    window.setTimeout(() => void ctx.close(), 350)
  } catch {
    // Abaikan jika browser memblokir audio sebelum interaksi pertama
  }
}

export function App() {
  const [view, setView] = useState<ViewMode>('kiosk')
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.sessionStorage.getItem(PIN_SESSION_KEY) === '1'
      : false
  )
  const [pinModalOpen, setPinModalOpen] = useState<boolean>(false)
  const [pinInput, setPinInput] = useState<string>('')
  const [pinError, setPinError] = useState<string>('')

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [now, setNow] = useState<Date>(() => new Date())
  const [nisInput, setNisInput] = useState<string>('')
  const [kodePos, setKodePos] = useState<string>('tablet_utama')
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true)
  const [cameraScanEnabled, setCameraScanEnabled] = useState<boolean>(false)
  const [pendingCount, setPendingCount] = useState<number>(0)
  const [syncing, setSyncing] = useState<boolean>(false)
  const [pulling, setPulling] = useState<boolean>(false)
  const [statusMessage, setStatusMessage] = useState<string>('')
  const [isErrorMsg, setIsErrorMsg] = useState<boolean>(false)
  const [lastScan, setLastScan] = useState<LastScanInfo | null>(null)

  const scanInputRef = useRef<HTMLInputElement | null>(null)
  const pinInputRef = useRef<HTMLInputElement | null>(null)

  const refreshPendingCount = useCallback(async () => {
    try {
      const pending = await getPendingScans()
      setPendingCount(pending.length)
    } catch {
      // Pertahankan nilai terakhir jika IndexedDB belum siap
    }
  }, [])

  useEffect(() => {
    void refreshPendingCount()

    const timer = window.setInterval(() => setNow(new Date()), 1000)
    const handleOnline = () => {
      setIsOnline(true)
      void refreshPendingCount()
    }
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [refreshPendingCount])

  useEffect(() => {
    if (view === 'kiosk' && !pinModalOpen && !cameraScanEnabled) {
      scanInputRef.current?.focus()
    }
  }, [view, pinModalOpen, cameraScanEnabled])

  useEffect(() => {
    if (pinModalOpen) {
      pinInputRef.current?.focus()
    }
  }, [pinModalOpen])

  const { tanggal, jam } = formatWitaDateTime(now)

  function handleOpenAdmin() {
    if (isUnlocked) {
      setCameraScanEnabled(false)
      setView('admin')
      return
    }
    setPinInput('')
    setPinError('')
    setPinModalOpen(true)
  }

  function handleSubmitPin(e?: React.FormEvent) {
    e?.preventDefault()
    if (pinInput.trim() === ADMIN_PIN) {
      window.sessionStorage.setItem(PIN_SESSION_KEY, '1')
      setIsUnlocked(true)
      setPinModalOpen(false)
      setPinInput('')
      setPinError('')
      setCameraScanEnabled(false)
      setView('admin')
    } else {
      setPinError('PIN Admin tidak sesuai.')
    }
  }

  function handleLockAdmin() {
    window.sessionStorage.removeItem(PIN_SESSION_KEY)
    setIsUnlocked(false)
    setView('kiosk')
  }

  async function resolveWaktuShalat(date: Date): Promise<{
    waktuShalat: WaktuShalat
    status: StatusAbsen
  }> {
    const current = jamMenitWita(date)
    try {
      const jadwalList = await getAllJadwal()
      const aktif = jadwalList.find(
        (j) => current >= j.jam_mulai && current <= j.jam_tutup
      )
      if (!aktif) {
        return { waktuShalat: 'Maghrib', status: 'Hadir' }
      }
      const status: StatusAbsen =
        current <= aktif.jam_batas_tepat_waktu ? 'Hadir' : 'Terlambat'
      return { waktuShalat: aktif.waktu_shalat, status }
    } catch {
      return { waktuShalat: 'Maghrib', status: 'Hadir' }
    }
  }

  async function handlePullMaster() {
    setPulling(true)
    setIsErrorMsg(false)
    try {
      const res = await pullMasterData()
      setStatusMessage(
        `Cache diperbarui: ${res.santriCount} santri, ${res.jadwalCount} jadwal.`
      )
      playBeep(soundEnabled, false)
    } catch (err) {
      setIsErrorMsg(true)
      setStatusMessage(
        err instanceof Error ? err.message : 'Gagal memperbarui cache.'
      )
      playBeep(soundEnabled, true)
    } finally {
      setPulling(false)
    }
  }

  async function handleSyncNow() {
    if (!isOnline) {
      setIsErrorMsg(true)
      setStatusMessage(
        'Offline Mode: data aman di antrean, sinkronkan saat online.'
      )
      playBeep(soundEnabled, true)
      return
    }

    setSyncing(true)
    setIsErrorMsg(false)
    try {
      const res = await pushPendingScans()
      await refreshPendingCount()
      setIsErrorMsg(res.failed > 0)
      setStatusMessage(
        `Sinkron selesai: ${res.synced} masuk, ${res.failed} gagal.`
      )
      playBeep(soundEnabled, res.failed > 0)
    } catch (err) {
      setIsErrorMsg(true)
      setStatusMessage(
        err instanceof Error ? err.message : 'Gagal sinkronisasi.'
      )
      playBeep(soundEnabled, true)
    } finally {
      setSyncing(false)
    }
  }

  const recordNisScan = useCallback(
    async (rawNis: string, sumber: 'scanner' | 'kamera' = 'scanner') => {
      const nis = rawNis.trim()
      if (!nis) return

      const scanTime = new Date()
      const { tanggal: tglScan, jam: jamScan } = formatWitaDateTime(scanTime)
      const pos = kodePos.trim() || 'tablet_utama'

      try {
        const [{ waktuShalat, status }, santri] = await Promise.all([
          resolveWaktuShalat(scanTime),
          findSantriByNis(nis),
        ])

        await enqueueScan({
          client_uuid: crypto.randomUUID(),
          nis,
          tanggal: tglScan,
          waktu_shalat: waktuShalat,
          jam_scan: `${tglScan}T${jamScan.replace(/\./g, ':')}+08:00`,
          status,
          pos_id: pos,
          sync_status: 'pending',
        })

        setLastScan({
          nis,
          nama: santri?.nama ?? `Santri ${nis}`,
          asrama: santri?.asrama ?? 'Belum ada di cache',
          waktuShalat,
          status,
        })

        await refreshPendingCount()
        setNisInput('')
        setIsErrorMsg(false)
        setStatusMessage(
          `Tercatat via ${sumber} di antrean lokal (${pos}).`
        )
        playBeep(soundEnabled, false)
      } catch (err) {
        setIsErrorMsg(true)
        setStatusMessage(
          err instanceof Error ? err.message : 'Gagal menyimpan scan ke lokal.'
        )
        playBeep(soundEnabled, true)
      } finally {
        if (!cameraScanEnabled) {
          scanInputRef.current?.focus()
        }
      }
    },
    [cameraScanEnabled, kodePos, refreshPendingCount, soundEnabled]
  )

  async function handleCatatScan(e?: React.FormEvent) {
    e?.preventDefault()
    await recordNisScan(nisInput, 'scanner')
  }

  return (
    <div className="min-h-screen bg-[#040914] text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        {/* Header Kiosk + Switcher */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-emerald-400 uppercase">
              Kiosk Absen Shalat
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {tanggal} • {jam} WITA
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switcher Kiosk / Admin */}
            <div className="mr-1 inline-flex rounded-xl border border-slate-800 bg-slate-900/90 p-1">
              <button
                type="button"
                onClick={() => setView('kiosk')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  view === 'kiosk'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Mode Kiosk
              </button>
              <button
                type="button"
                onClick={handleOpenAdmin}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  view === 'admin'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {!isUnlocked && <Lock className="h-3 w-3" />}
                Dashboard Admin
              </button>
            </div>

            {view === 'admin' && isUnlocked && (
              <button
                type="button"
                onClick={handleLockAdmin}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-800/70 bg-amber-950/40 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-950/70"
              >
                <Lock className="h-3.5 w-3.5" />
                Kunci
              </button>
            )}

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
                isOnline
                  ? 'border-emerald-800/80 bg-emerald-950/60 text-emerald-300'
                  : 'border-amber-800/80 bg-amber-950/60 text-amber-300'
              }`}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>

            <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200">
              Pending: {pendingCount}
            </span>

            <button
              type="button"
              onClick={() => void handlePullMaster()}
              disabled={pulling}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${pulling ? 'animate-spin' : ''}`}
              />
              Perbarui Data Santri
            </button>

            <button
              type="button"
              onClick={() => void handleSyncNow()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              Sinkronkan Sekarang
            </button>
          </div>
        </header>

        {view === 'admin' ? (
          <DashboardAdmin />
        ) : (
          <main className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Panel Scanner */}
            <form
              onSubmit={(e) => void handleCatatScan(e)}
              className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
            >
              <label
                htmlFor="nis-scanner"
                className="block text-sm font-medium text-slate-300"
              >
                Arahkan QR Code ID Card Santri (Auto-Focus Scanner / Kamera)
              </label>

              <input
                id="nis-scanner"
                ref={scanInputRef}
                type="text"
                value={nisInput}
                onChange={(e) => setNisInput(e.target.value)}
                placeholder="Scan NIS di sini..."
                autoComplete="off"
                className="mt-4 w-full rounded-xl border-2 border-emerald-500/80 bg-[#071122] px-4 py-4 font-mono text-xl text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />

              <QrCameraScanner
                active={view === 'kiosk' && !pinModalOpen && cameraScanEnabled}
                onDetected={(nis) => void recordNisScan(nis, 'kamera')}
              />

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-slate-400">
                  <span>Kode Pos:</span>
                  <input
                    type="text"
                    value={kodePos}
                    onChange={(e) => setKodePos(e.target.value)}
                    className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-sm text-slate-200"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setCameraScanEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      cameraScanEnabled
                        ? 'border-emerald-500 bg-emerald-950/70 text-emerald-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {cameraScanEnabled ? 'Kamera aktif' : 'Kamera QR'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSoundEnabled((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white"
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <VolumeX className="h-4 w-4 text-slate-500" />
                    )}
                    {soundEnabled ? 'Bunyi aktif' : 'Bunyi mati'}
                  </button>

                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
                  >
                    Catat
                  </button>
                </div>
              </div>

              {statusMessage && (
                <p
                  className={`mt-4 text-sm font-medium ${
                    isErrorMsg ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {statusMessage}
                </p>
              )}
            </form>

            {/* Panel Konfirmasi Scan Terakhir */}
            <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              {lastScan ? (
                <div className="flex w-full items-center gap-5">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-slate-800 text-2xl font-bold text-slate-200">
                    {lastScan.nama.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-emerald-400">
                      {lastScan.waktuShalat} • {lastScan.status}
                    </div>
                    <div className="mt-1 text-2xl font-bold text-white">
                      {lastScan.nama}
                    </div>
                    <div className="mt-1 text-sm text-slate-400">
                      Asrama: {lastScan.asrama} • NIS: {lastScan.nis}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Menunggu scan QR / barcode pertama di tablet...
                </p>
              )}
            </div>
          </main>
        )}
      </div>

      {/* Modal PIN Admin */}
      {pinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSubmitPin}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                <Lock className="h-4 w-4 text-emerald-400" />
                PIN Dashboard Admin
              </div>
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-400">
              Masukkan PIN untuk mengelola data santri (import Excel) dan ekspor rekap.
            </p>

            <input
              ref={pinInputRef}
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••"
              className="mt-4 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-center font-mono text-lg tracking-[0.35em] text-white focus:border-emerald-500 focus:outline-none"
            />

            {pinError && (
              <p className="mt-2 text-xs font-medium text-rose-400">{pinError}</p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Buka Dashboard
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

export default App