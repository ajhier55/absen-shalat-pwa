import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { supabase } from '../lib/supabase'

export type PeriodeRekap = 'harian' | 'pekanan' | 'bulanan'

export interface SantriRecord {
  nis: string
  nama: string
  asrama: string
  foto_url: string | null
  aktif: boolean
}

export interface RekapPeriodeRow {
  nis: string
  nama: string
  asrama: string
  hadir: number
  terlambat: number
  sakit: number
  izin: number
  udzur: number
  alpha: number
  persentaseHadir: string
}

interface AbsensiRaw {
  nis: string
  tanggal: string
  waktu_shalat: string
  status: string
}

export function hitungRentangTanggal(
  periode: PeriodeRekap,
  tanggalAcuan: string
): { mulai: string; selesai: string } {
  const base = new Date(`${tanggalAcuan}T00:00:00+08:00`)
  const fmt = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d)

  if (periode === 'harian') {
    return { mulai: tanggalAcuan, selesai: tanggalAcuan }
  }

  if (periode === 'pekanan') {
    const start = new Date(base)
    start.setDate(base.getDate() - 6)
    return { mulai: fmt(start), selesai: tanggalAcuan }
  }

  const [y, m] = tanggalAcuan.split('-').map(Number)
  const firstDay = new Date(Date.UTC(y, m - 1, 1))
  const lastDay = new Date(Date.UTC(y, m, 0))
  return {
    mulai: firstDay.toISOString().slice(0, 10),
    selesai: lastDay.toISOString().slice(0, 10),
  }
}

export async function fetchSantriList(): Promise<SantriRecord[]> {
  const { data, error } = await supabase
    .from('santri')
    .select('nis, nama, asrama, foto_url, aktif')
    .order('nis', { ascending: true })

  if (error) throw error
  return (data ?? []) as SantriRecord[]
}

export async function upsertSantriManual(record: SantriRecord): Promise<void> {
  const { error } = await supabase.from('santri').upsert(
    {
      nis: record.nis.trim(),
      nama: record.nama.trim(),
      asrama: record.asrama.trim() || '-',
      foto_url: record.foto_url?.trim() || null,
      aktif: record.aktif,
    },
    { onConflict: 'nis' }
  )
  if (error) throw error
}

export async function parseSantriExcel(file: File): Promise<SantriRecord[]> {
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, { type: 'array' })
  const firstSheet = wb.SheetNames[0]
  if (!firstSheet) return []

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    wb.Sheets[firstSheet],
    { defval: '' }
  )

  const normalized: SantriRecord[] = []
  for (const row of rawRows) {
    const nis = String(row.nis ?? row.NIS ?? row.Nis ?? '').trim()
    const nama = String(row.nama ?? row.Nama ?? row.NAMA ?? '').trim()
    if (!nis || !nama) continue

    const asrama = String(
      row.asrama ?? row.Asrama ?? row.ASRAMA ?? '-'
    ).trim()
    const fotoRaw = String(row.foto_url ?? row.foto ?? '').trim()
    const aktifRaw = String(row.aktif ?? row.status ?? 'true')
      .trim()
      .toLowerCase()

    const aktif = !['false', '0', 'nonaktif', 'tidak', 'no'].includes(aktifRaw)

    normalized.push({
      nis,
      nama,
      asrama: asrama || '-',
      foto_url: fotoRaw || null,
      aktif,
    })
  }

  return normalized
}

export async function importSantriBatch(records: SantriRecord[]): Promise<number> {
  if (records.length === 0) return 0

  const chunkSize = 100
  let total = 0

  for (let i = 0; i < records.length; i += chunkSize) {
    const chunk = records.slice(i, i + chunkSize)
    const { error } = await supabase
      .from('santri')
      .upsert(chunk, { onConflict: 'nis' })
    if (error) throw error
    total += chunk.length
  }

  return total
}

export function downloadTemplateSantriExcel(): void {
  const templateData = [
    {
      nis: '2026003',
      nama: 'Contoh Santri',
      asrama: 'Asrama Al-Fatah',
      foto_url: '',
      aktif: 'true',
    },
  ]
  const ws = XLSX.utils.json_to_sheet(templateData)
  ws['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 22 },
    { wch: 30 },
    { wch: 10 },
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Santri')
  XLSX.writeFile(wb, 'template-import-santri.xlsx')
}

export async function fetchRekapPeriode(params: {
  periode: PeriodeRekap
  tanggalAcuan: string
  waktuShalat?: string
  asrama?: string
}): Promise<{
  mulai: string
  selesai: string
  rows: RekapPeriodeRow[]
}> {
  const { mulai, selesai } = hitungRentangTanggal(
    params.periode,
    params.tanggalAcuan
  )

  let santriQuery = supabase
    .from('santri')
    .select('nis, nama, asrama')
    .eq('aktif', true)
    .order('nama', { ascending: true })

  if (params.asrama && params.asrama !== 'ALL') {
    santriQuery = santriQuery.eq('asrama', params.asrama)
  }

  let absenQuery = supabase
    .from('absensi_shalat')
    .select('nis, tanggal, waktu_shalat, status')
    .gte('tanggal', mulai)
    .lte('tanggal', selesai)

  if (params.waktuShalat && params.waktuShalat !== 'ALL') {
    absenQuery = absenQuery.eq('waktu_shalat', params.waktuShalat)
  }

  const [{ data: santriData, error: errSantri }, { data: absenData, error: errAbsen }] =
    await Promise.all([santriQuery, absenQuery])

  if (errSantri) throw errSantri
  if (errAbsen) throw errAbsen

  const jumlahHari =
    Math.round(
      (new Date(`${selesai}T00:00:00Z`).getTime() -
        new Date(`${mulai}T00:00:00Z`).getTime()) /
        86400000
    ) + 1
  const pengaliWaktu =
    params.waktuShalat && params.waktuShalat !== 'ALL' ? 1 : 5
  const totalSesi = jumlahHari * pengaliWaktu

  const countMap = new Map<
    string,
    { hadir: number; terlambat: number; sakit: number; izin: number; udzur: number }
  >()

  for (const row of (absenData ?? []) as AbsensiRaw[]) {
    const cur = countMap.get(row.nis) ?? {
      hadir: 0,
      terlambat: 0,
      sakit: 0,
      izin: 0,
      udzur: 0,
    }
    const st = row.status.toLowerCase()
    if (st === 'hadir') cur.hadir += 1
    else if (st === 'terlambat') cur.terlambat += 1
    else if (st === 'sakit') cur.sakit += 1
    else if (st === 'izin') cur.izin += 1
    else if (st === 'udzur') cur.udzur += 1
    countMap.set(row.nis, cur)
  }

  const rows: RekapPeriodeRow[] = (santriData ?? []).map((s) => {
    const c = countMap.get(s.nis) ?? {
      hadir: 0,
      terlambat: 0,
      sakit: 0,
      izin: 0,
      udzur: 0,
    }
    const tercatat = c.hadir + c.terlambat + c.sakit + c.izin + c.udzur
    const alpha = Math.max(0, totalSesi - tercatat)
    const efektifHadir = c.hadir + c.terlambat
    const pct =
      totalSesi > 0 ? ((efektifHadir / totalSesi) * 100).toFixed(1) : '0.0'

    return {
      nis: s.nis,
      nama: s.nama,
      asrama: s.asrama ?? '-',
      hadir: c.hadir,
      terlambat: c.terlambat,
      sakit: c.sakit,
      izin: c.izin,
      udzur: c.udzur,
      alpha,
      persentaseHadir: `${pct}%`,
    }
  })

  return { mulai, selesai, rows }
}

export function exportRekapExcel(params: {
  filename: string
  judul: string
  periodeLabel: string
  rows: RekapPeriodeRow[]
}): void {
  const sheetRows = [
    [params.judul],
    [`Periode: ${params.periodeLabel}`],
    [],
    [
      'No',
      'NIS',
      'Nama Santri',
      'Asrama',
      'Hadir',
      'Terlambat',
      'Sakit',
      'Izin',
      'Udzur',
      'Alpha',
      '% Hadir',
    ],
    ...params.rows.map((r, idx) => [
      idx + 1,
      r.nis,
      r.nama,
      r.asrama,
      r.hadir,
      r.terlambat,
      r.sakit,
      r.izin,
      r.udzur,
      r.alpha,
      r.persentaseHadir,
    ]),
  ]

  const ws = XLSX.utils.aoa_to_sheet(sheetRows)
  const lastRow = sheetRows.length

  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },
  ]
  ws['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 28 },
    { wch: 22 },
    { wch: 9 },
    { wch: 11 },
    { wch: 9 },
    { wch: 9 },
    { wch: 9 },
    { wch: 9 },
    { wch: 11 },
  ]
  ws['!autofilter'] = { ref: `A4:K${Math.max(4, lastRow)}` }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Absensi')
  XLSX.writeFile(wb, params.filename)
}

export function exportRekapPdf(params: {
  filename: string
  judul: string
  periodeLabel: string
  rows: RekapPeriodeRow[]
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })

  doc.setFontSize(14)
  doc.text(params.judul, 14, 15)
  doc.setFontSize(10)
  doc.text(`Periode: ${params.periodeLabel}`, 14, 22)

  autoTable(doc, {
    startY: 27,
    head: [
      [
        'No',
        'NIS',
        'Nama Santri',
        'Asrama',
        'Hadir',
        'Terlambat',
        'Sakit',
        'Izin',
        'Udzur',
        'Alpha',
        '% Hadir',
      ],
    ],
    body: params.rows.map((r, idx) => [
      String(idx + 1),
      r.nis,
      r.nama,
      r.asrama,
      String(r.hadir),
      String(r.terlambat),
      String(r.sakit),
      String(r.izin),
      String(r.udzur),
      String(r.alpha),
      r.persentaseHadir,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2 },
    headStyles: { fillColor: [5, 150, 105] },
  })

  doc.save(params.filename)
}