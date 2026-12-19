import { supabase } from '../lib/supabase'

export type WaktuShalat = 'Subuh' | 'Dzuhur' | 'Ashar' | 'Maghrib' | 'Isya'
export type StatusManual = 'Hadir' | 'Sakit' | 'Izin' | 'Udzur'
export type StatusRekap = StatusManual | 'Alpha'

export interface RekapRow {
  nis: string
  nama: string
  asrama: string
  status: StatusRekap
  jam_scan: string
  pos_id: string
  sumber: 'scanner' | 'pembina' | '-'
}

interface SantriDB {
  nis: string
  nama: string
  asrama: string | null
}

interface AbsensiDB {
  nis: string
  status: StatusManual
  jam_scan: string | null
  pos_id: string | null
  sumber: 'scanner' | 'pembina' | null
}

export async function fetchRekapShalat(params: {
  tanggal: string
  waktuShalat: WaktuShalat
  asrama?: string
}): Promise<RekapRow[]> {
  let santriQuery = supabase
    .from('santri')
    .select('nis, nama, asrama')
    .eq('aktif', true)
    .order('nama', { ascending: true })

  if (params.asrama && params.asrama !== 'ALL') {
    santriQuery = santriQuery.eq('asrama', params.asrama)
  }

  const [{ data: santriData, error: santriErr }, { data: absenData, error: absenErr }] =
    await Promise.all([
      santriQuery,
      supabase
        .from('absensi_shalat')
        .select('nis, status, jam_scan, pos_id, sumber')
        .eq('tanggal', params.tanggal)
        .eq('waktu_shalat', params.waktuShalat),
    ])

  if (santriErr) throw santriErr
  if (absenErr) throw absenErr

  const absenMap = new Map<string, AbsensiDB>()
  for (const row of (absenData ?? []) as AbsensiDB[]) {
    absenMap.set(row.nis, row)
  }

  return ((santriData ?? []) as SantriDB[]).map((s) => {
    const found = absenMap.get(s.nis)
    return {
      nis: s.nis,
      nama: s.nama,
      asrama: s.asrama ?? '-',
      status: found?.status ?? 'Alpha',
      jam_scan: found?.jam_scan ?? '-',
      pos_id: found?.pos_id ?? '-',
      sumber: found?.sumber ?? '-',
    }
  })
}

export async function simpanStatusManual(params: {
  nis: string
  tanggal: string
  waktuShalat: WaktuShalat
  status: StatusManual
  posId?: string
}): Promise<void> {
  const { error } = await supabase.from('absensi_shalat').upsert(
    {
      client_uuid: crypto.randomUUID(),
      nis: params.nis,
      tanggal: params.tanggal,
      waktu_shalat: params.waktuShalat,
      jam_scan: new Date().toISOString(),
      status: params.status,
      pos_id: params.posId ?? 'dashboard_pembina',
      sumber: 'pembina',
    },
    { onConflict: 'tanggal,nis,waktu_shalat' }
  )

  if (error) throw error
}

export function exportRekapCsv(filename: string, rows: RekapRow[]): void {
  const headers = ['NIS', 'Nama', 'Asrama', 'Status', 'Jam Scan', 'Pos', 'Sumber']
  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`

  const csvContent = [
    headers.map(esc).join(','),
    ...rows.map((r) =>
      [r.nis, r.nama, r.asrama, r.status, r.jam_scan, r.pos_id, r.sumber]
        .map(esc)
        .join(',')
    ),
  ].join('\r\n')

  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}