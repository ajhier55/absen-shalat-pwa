import { useEffect, useMemo, useState } from 'react'
import { Download, RefreshCw, Search, UserCheck } from 'lucide-react'
import {
  exportRekapCsv,
  fetchRekapShalat,
  simpanStatusManual,
  type RekapRow,
  type StatusManual,
  type WaktuShalat,
} from '../services/rekapService'

const WAKTU_LIST: WaktuShalat[] = ['Subuh', 'Dzuhur', 'Ashar', 'Maghrib', 'Isya']
const STATUS_MANUAL: StatusManual[] = ['Hadir', 'Sakit', 'Izin', 'Udzur']

function todayWita(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function DashboardPembina() {
  const [tanggal, setTanggal] = useState<string>(todayWita)
  const [waktuShalat, setWaktuShalat] = useState<WaktuShalat>('Maghrib')
  const [asrama, setAsrama] = useState<string>('ALL')
  const [onlyBelumHadir, setOnlyBelumHadir] = useState<boolean>(false)
  const [search, setSearch] = useState<string>('')

  const [rows, setRows] = useState<RekapRow[]>([])
  const [loading, setLoading] = useState<boolean>(false)
  const [savingNis, setSavingNis] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string>('')

  async function loadData() {
    setLoading(true)
    setFeedback('')
    try {
      const data = await fetchRekapShalat({ tanggal, waktuShalat, asrama })
      setRows(data)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat rekap'
      setFeedback(`Error: ${msg}`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [tanggal, waktuShalat, asrama])

  const asramaOptions = useMemo(() => {
    const set = new Set<string>()
    for (const r of rows) {
      if (r.asrama && r.asrama !== '-') set.add(r.asrama)
    }
    return ['ALL', ...Array.from(set).sort()]
  }, [rows])

  const stats = useMemo(() => {
    let hadir = 0
    let keterangan = 0
    let alpha = 0
    for (const r of rows) {
      if (r.status === 'Hadir') hadir += 1
      else if (r.status === 'Alpha') alpha += 1
      else keterangan += 1
    }
    return { total: rows.length, hadir, keterangan, alpha }
  }, [rows])

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (onlyBelumHadir && r.status !== 'Alpha') return false
      if (!q) return true
      return (
        r.nis.toLowerCase().includes(q) ||
        r.nama.toLowerCase().includes(q) ||
        r.asrama.toLowerCase().includes(q)
      )
    })
  }, [rows, onlyBelumHadir, search])

  async function handleManualStatus(nis: string, status: StatusManual) {
    setSavingNis(nis)
    setFeedback('')
    try {
      await simpanStatusManual({ nis, tanggal, waktuShalat, status })
      setRows((prev) =>
        prev.map((r) =>
          r.nis === nis
            ? {
                ...r,
                status,
                sumber: 'pembina',
                pos_id: 'dashboard_pembina',
                jam_scan: new Date().toLocaleTimeString('id-ID', {
                  timeZone: 'Asia/Makassar',
                }),
              }
            : r
        )
      )
      setFeedback(`Status ${nis} diperbarui menjadi ${status}.`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan status'
      setFeedback(`Error: ${msg}`)
    } finally {
      setSavingNis(null)
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Dashboard Pembina Asrama</h2>
          <p className="text-xs text-slate-400">
            Pantau santri belum hadir, input manual Sakit/Izin/Udzur, dan ekspor CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() =>
              exportRekapCsv(
                `rekap-shalat-${tanggal}-${waktuShalat.toLowerCase()}.csv`,
                filteredRows
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
          <div className="text-xs text-slate-400">Total Santri</div>
          <div className="mt-1 text-2xl font-bold text-white">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/30 p-3">
          <div className="text-xs text-emerald-300">Hadir</div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">{stats.hadir}</div>
        </div>
        <div className="rounded-xl border border-amber-900/60 bg-amber-950/30 p-3">
          <div className="text-xs text-amber-300">Sakit / Izin / Udzur</div>
          <div className="mt-1 text-2xl font-bold text-amber-400">{stats.keterangan}</div>
        </div>
        <div className="rounded-xl border border-rose-900/60 bg-rose-950/30 p-3">
          <div className="text-xs text-rose-300">Belum Hadir (Alpha)</div>
          <div className="mt-1 text-2xl font-bold text-rose-400">{stats.alpha}</div>
        </div>
      </div>

      {/* Filter */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:grid-cols-4">
        <input
          type="date"
          value={tanggal}
          onChange={(e) => setTanggal(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        />

        <select
          value={waktuShalat}
          onChange={(e) => setWaktuShalat(e.target.value as WaktuShalat)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        >
          {WAKTU_LIST.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>

        <select
          value={asrama}
          onChange={(e) => setAsrama(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        >
          {asramaOptions.map((a) => (
            <option key={a} value={a}>
              {a === 'ALL' ? 'Semua Asrama' : a}
            </option>
          ))}
        </select>

        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIS / Nama..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pr-3 pl-9 text-sm text-white"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-sm">
        <label className="inline-flex cursor-pointer items-center gap-2 text-slate-300">
          <input
            type="checkbox"
            checked={onlyBelumHadir}
            onChange={(e) => setOnlyBelumHadir(e.target.checked)}
            className="rounded border-slate-600"
          />
          Tampilkan hanya santri belum hadir (Alpha)
        </label>
        {feedback && <span className="text-xs text-emerald-300">{feedback}</span>}
      </div>

      {/* Tabel */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-800 bg-slate-950/60 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">NIS</th>
              <th className="px-4 py-3">Nama Santri</th>
              <th className="px-4 py-3">Asrama</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Sumber</th>
              <th className="px-4 py-3 text-right">Aksi Manual</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {filteredRows.map((row) => (
              <tr key={row.nis} className="hover:bg-slate-800/40">
                <td className="px-4 py-2.5 font-mono text-xs text-slate-300">{row.nis}</td>
                <td className="px-4 py-2.5 font-medium text-white">{row.nama}</td>
                <td className="px-4 py-2.5 text-slate-300">{row.asrama}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      row.status === 'Hadir'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : row.status === 'Alpha'
                        ? 'bg-rose-950 text-rose-300 border border-rose-800'
                        : 'bg-amber-950 text-amber-300 border border-amber-800'
                    }`}
                  >
                    {row.status === 'Hadir' && <UserCheck className="h-3 w-3" />}
                    {row.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-400">{row.sumber}</td>
                <td className="px-4 py-2.5 text-right">
                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                    {STATUS_MANUAL.map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={savingNis === row.nis}
                        onClick={() => void handleManualStatus(row.nis, st)}
                        className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
            {!loading && filteredRows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  Tidak ada data santri yang cocok dengan filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}