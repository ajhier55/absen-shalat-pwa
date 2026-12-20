import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Upload,
  UserPlus,
} from 'lucide-react'
import {
  downloadTemplateSantriExcel,
  exportRekapExcel,
  exportRekapPdf,
  fetchRekapPeriode,
  fetchSantriList,
  importSantriBatch,
  parseSantriExcel,
  upsertSantriManual,
  type PeriodeRekap,
  type RekapPeriodeRow,
  type SantriRecord,
} from '../services/adminService'
import { CetakBarcodeSantri } from './CetakBarcodeSantri'

type AdminTab = 'rekap' | 'santri' | 'barcode'

function todayWita(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function DashboardAdmin() {
  const [tab, setTab] = useState<AdminTab>('rekap')
  const [feedback, setFeedback] = useState<string>('')
  const [isError, setIsError] = useState<boolean>(false)

  // State Rekap
  const [periode, setPeriode] = useState<PeriodeRekap>('harian')
  const [tanggalAcuan, setTanggalAcuan] = useState<string>(todayWita)
  const [waktuShalat, setWaktuShalat] = useState<string>('ALL')
  const [asramaFilter, setAsramaFilter] = useState<string>('ALL')
  const [rentangLabel, setRentangLabel] = useState<string>('')
  const [rekapRows, setRekapRows] = useState<RekapPeriodeRow[]>([])
  const [loadingRekap, setLoadingRekap] = useState<boolean>(false)

  // State Database Santri
  const [santriList, setSantriList] = useState<SantriRecord[]>([])
  const [loadingSantri, setLoadingSantri] = useState<boolean>(false)
  const [importing, setImporting] = useState<boolean>(false)
  const [nis, setNis] = useState<string>('')
  const [nama, setNama] = useState<string>('')
  const [asrama, setAsrama] = useState<string>('Asrama Al-Fatah')
  const [fotoUrl, setFotoUrl] = useState<string>('')
  const [aktif, setAktif] = useState<boolean>(true)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  async function loadRekap() {
    setLoadingRekap(true)
    setFeedback('')
    setIsError(false)
    try {
      const res = await fetchRekapPeriode({
        periode,
        tanggalAcuan,
        waktuShalat,
        asrama: asramaFilter,
      })
      setRekapRows(res.rows)
      setRentangLabel(
        res.mulai === res.selesai
          ? `${res.mulai} (${periode})`
          : `${res.mulai} s/d ${res.selesai} (${periode})`
      )
    } catch (err) {
      setIsError(true)
      setFeedback(err instanceof Error ? err.message : 'Gagal memuat rekap.')
    } finally {
      setLoadingRekap(false)
    }
  }

  async function loadSantri() {
    setLoadingSantri(true)
    setFeedback('')
    setIsError(false)
    try {
      const list = await fetchSantriList()
      setSantriList(list)
    } catch (err) {
      setIsError(true)
      setFeedback(err instanceof Error ? err.message : 'Gagal memuat santri.')
    } finally {
      setLoadingSantri(false)
    }
  }

  useEffect(() => {
    void loadSantri()
  }, [])

  useEffect(() => {
    if (tab === 'rekap') {
      void loadRekap()
    }
  }, [tab, periode, tanggalAcuan, waktuShalat, asramaFilter])

  const asramaOptions = useMemo(() => {
    const set = new Set<string>()
    for (const s of santriList) {
      if (s.asrama) set.add(s.asrama)
    }
    return ['ALL', ...Array.from(set).sort()]
  }, [santriList])

  async function handleSaveSantri(e: React.FormEvent) {
    e.preventDefault()
    if (!nis.trim() || !nama.trim()) return

    try {
      await upsertSantriManual({
        nis,
        nama,
        asrama,
        foto_url: fotoUrl || null,
        aktif,
      })
      setNis('')
      setNama('')
      setFotoUrl('')
      setAktif(true)
      setIsError(false)
      setFeedback('Data santri berhasil disimpan.')
      await loadSantri()
    } catch (err) {
      setIsError(true)
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan santri.')
    }
  }

  async function handleExcelFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setImporting(true)
    setFeedback('')
    setIsError(false)
    try {
      const parsed = await parseSantriExcel(file)
      if (parsed.length === 0) {
        setIsError(true)
        setFeedback('Tidak ada baris valid (pastikan ada kolom nis dan nama).')
        return
      }
      const count = await importSantriBatch(parsed)
      setFeedback(`Import Excel sukses: ${count} data santri tersimpan.`)
      await loadSantri()
    } catch (err) {
      setIsError(true)
      setFeedback(err instanceof Error ? err.message : 'Gagal import Excel.')
    } finally {
      setImporting(false)
      e.target.value = ''
    }
  }

  async function handleToggleAktif(s: SantriRecord) {
    try {
      await upsertSantriManual({ ...s, aktif: !s.aktif })
      await loadSantri()
    } catch (err) {
      setIsError(true)
      setFeedback(err instanceof Error ? err.message : 'Gagal ubah status.')
    }
  }

  const baseFilename = `rekap-absen-${periode}-${tanggalAcuan}`

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Dashboard Admin</h2>
          <p className="text-xs text-slate-400">
            Kelola database santri (manual &amp; import Excel), cetak ID Card barcode, serta unduh rekap harian, pekanan, dan bulanan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('rekap')}
            className={`rounded-lg px-3 py-2 text-xs font-medium ${
              tab === 'rekap'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            Rekap &amp; Ekspor
          </button>
          <button
            type="button"
            onClick={() => setTab('santri')}
            className={`rounded-lg px-3 py-2 text-xs font-medium ${
              tab === 'santri'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            Database Santri ({santriList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('barcode')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium ${
              tab === 'barcode'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            ID Card Barcode
          </button>
        </div>
      </div>

      {feedback && (
        <p
          className={`text-sm font-medium ${
            isError ? 'text-rose-400' : 'text-emerald-400'
          }`}
        >
          {feedback}
        </p>
      )}

      {tab === 'rekap' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={periode}
                onChange={(e) => setPeriode(e.target.value as PeriodeRekap)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="harian">Harian</option>
                <option value="pekanan">1 Pekan (7 Hari)</option>
                <option value="bulanan">Bulanan</option>
              </select>

              <input
                type="date"
                value={tanggalAcuan}
                onChange={(e) => setTanggalAcuan(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />

              <select
                value={waktuShalat}
                onChange={(e) => setWaktuShalat(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="ALL">Semua Waktu Shalat</option>
                <option value="Subuh">Subuh</option>
                <option value="Dzuhur">Dzuhur</option>
                <option value="Ashar">Ashar</option>
                <option value="Maghrib">Maghrib</option>
                <option value="Isya">Isya</option>
              </select>

              <select
                value={asramaFilter}
                onChange={(e) => setAsramaFilter(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {asramaOptions.map((a) => (
                  <option key={a} value={a}>
                    {a === 'ALL' ? 'Semua Asrama' : a}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void loadRekap()}
                disabled={loadingRekap}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 hover:bg-slate-700"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loadingRekap ? 'animate-spin' : ''}`}
                />
                Muat Ulang
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportRekapExcel({
                    filename: `${baseFilename}.xlsx`,
                    judul: 'REKAP ABSENSI SHALAT SANTRI',
                    periodeLabel: rentangLabel,
                    rows: rekapRows,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Export Excel (.xlsx)
              </button>

              <button
                type="button"
                onClick={() =>
                  exportRekapPdf({
                    filename: `${baseFilename}.pdf`,
                    judul: 'REKAP ABSENSI SHALAT SANTRI',
                    periodeLabel: rentangLabel,
                    rows: rekapRows,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
              >
                <FileText className="h-4 w-4" />
                Export PDF
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-slate-950/70 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-3">NIS</th>
                  <th className="px-3 py-3">Nama</th>
                  <th className="px-3 py-3">Asrama</th>
                  <th className="px-3 py-3 text-center">Hadir</th>
                  <th className="px-3 py-3 text-center">Terlambat</th>
                  <th className="px-3 py-3 text-center">Sakit</th>
                  <th className="px-3 py-3 text-center">Izin</th>
                  <th className="px-3 py-3 text-center">Udzur</th>
                  <th className="px-3 py-3 text-center">Alpha</th>
                  <th className="px-3 py-3 text-right">% Hadir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {rekapRows.map((r) => (
                  <tr key={r.nis} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-300">
                      {r.nis}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-white">
                      {r.nama}
                    </td>
                    <td className="px-3 py-2.5 text-slate-300">{r.asrama}</td>
                    <td className="px-3 py-2.5 text-center text-emerald-400">
                      {r.hadir}
                    </td>
                    <td className="px-3 py-2.5 text-center text-sky-300">
                      {r.terlambat}
                    </td>
                    <td className="px-3 py-2.5 text-center text-amber-300">
                      {r.sakit}
                    </td>
                    <td className="px-3 py-2.5 text-center text-amber-300">
                      {r.izin}
                    </td>
                    <td className="px-3 py-2.5 text-center text-amber-300">
                      {r.udzur}
                    </td>
                    <td className="px-3 py-2.5 text-center text-rose-400">
                      {r.alpha}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-white">
                      {r.persentaseHadir}
                    </td>
                  </tr>
                ))}
                {!loadingRekap && rekapRows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-6 text-center text-slate-400">
                      Belum ada data rekap pada rentang ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'santri' && (
        <div className="space-y-4">
          {/* Import Excel & Template */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Import Database Santri dari Excel (.xlsx / .xls / .csv)
              </h3>
              <p className="text-xs text-slate-400">
                Kolom: <code>nis</code>, <code>nama</code>, <code>asrama</code>, <code>foto_url</code>, <code>aktif</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadTemplateSantriExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh Template Excel
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleExcelFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                {importing ? 'Mengimpor...' : 'Import Excel'}
              </button>
            </div>
          </div>

          {/* Input Manual Santri */}
          <form
            onSubmit={(e) => void handleSaveSantri(e)}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:grid-cols-5"
          >
            <input
              type="text"
              value={nis}
              onChange={(e) => setNis(e.target.value)}
              placeholder="NIS (wajib)"
              required
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              type="text"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Nama Santri (wajib)"
              required
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              type="text"
              value={asrama}
              onChange={(e) => setAsrama(e.target.value)}
              placeholder="Asrama"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              type="text"
              value={fotoUrl}
              onChange={(e) => setFotoUrl(e.target.value)}
              placeholder="URL Foto (opsional)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={aktif}
                  onChange={(e) => setAktif(e.target.checked)}
                />
                Aktif
              </label>
              <button
                type="submit"
                className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Simpan
              </button>
            </div>
          </form>

          {/* Tabel Santri */}
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-slate-950/70 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">NIS</th>
                  <th className="px-4 py-3">Nama</th>
                  <th className="px-4 py-3">Asrama</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {santriList.map((s) => (
                  <tr key={s.nis} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-300">
                      {s.nis}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-white">
                      {s.nama}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{s.asrama}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          s.aktif
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : 'bg-slate-800 text-slate-400 border border-slate-700'
                        }`}
                      >
                        {s.aktif ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleToggleAktif(s)}
                        className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                      >
                        {s.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
                {!loadingSantri && santriList.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                      Belum ada data santri.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'barcode' && <CetakBarcodeSantri santriList={santriList} />}
    </section>
  )
}