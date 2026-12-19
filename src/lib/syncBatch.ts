import { supabase } from './supabase'
import {
  getPendingScans,
  markScanError,
  markScanSynced,
  saveJadwalBatch,
  saveSantriBatch,
  type JadwalCache,
  type SantriCache,
} from '../db/offlineDb'

const CONFLICT_KEY = 'tanggal,nis,waktu_shalat'

type SyncErrorLike = {
  code?: string
  status?: number
  message?: string
  details?: string
}

function isConflictError(err: unknown): boolean {
  const e = err as SyncErrorLike | null
  if (!e) return false
  return (
    e.code === '23505' ||
    e.status === 409 ||
    /409|conflict|duplicate key|unique constraint/i.test(
      `${e.message ?? ''} ${e.details ?? ''}`
    )
  )
}

export async function pullMasterData() {
  const [{ data: santriData, error: santriErr }, { data: jadwalData, error: jadwalErr }] =
    await Promise.all([
      supabase.from('santri').select('nis, nama, asrama, foto_url').eq('aktif', true),
      supabase
        .from('jadwal_shalat')
        .select('waktu_shalat, jam_mulai, jam_batas_tepat_waktu, jam_tutup'),
    ])

  if (santriErr) throw santriErr
  if (jadwalErr) throw jadwalErr

  if (santriData?.length) {
    await saveSantriBatch(santriData as SantriCache[])
  }
  if (jadwalData?.length) {
    await saveJadwalBatch(jadwalData as JadwalCache[])
  }

  return {
    santriCount: santriData?.length ?? 0,
    jadwalCount: jadwalData?.length ?? 0,
  }
}

export async function pushPendingScans(chunkSize = 50) {
  const pending = await getPendingScans()
  if (pending.length === 0) {
    return { synced: 0, failed: 0 }
  }

  let synced = 0
  let failed = 0

  for (let i = 0; i < pending.length; i += chunkSize) {
    const chunk = pending.slice(i, i + chunkSize)
    const payload = chunk.map((item) => ({
      client_uuid: item.client_uuid,
      nis: item.nis,
      tanggal: item.tanggal,
      waktu_shalat: item.waktu_shalat,
      jam_scan: item.jam_scan,
      status: item.status,
      pos_id: item.pos_id,
      sumber: 'scanner' as const,
    }))

    const { error } = await supabase
      .from('absensi_shalat')
      .upsert(payload, {
        onConflict: CONFLICT_KEY,
        ignoreDuplicates: true,
      })

    if (!error) {
      synced += chunk.length
      await Promise.all(chunk.map((item) => markScanSynced(item.client_uuid)))
      continue
    }

    // Jika chunk gagal (umumnya 409/23505 akibat 1 baris duplikat), isolasi per baris
    for (let j = 0; j < chunk.length; j++) {
      const item = chunk[j]
      const row = payload[j]

      const { error: rowErr } = await supabase
        .from('absensi_shalat')
        .upsert(row, {
          onConflict: CONFLICT_KEY,
          ignoreDuplicates: true,
        })

      if (!rowErr) {
        synced += 1
        await markScanSynced(item.client_uuid)
      } else if (isConflictError(rowErr)) {
        // Sudah ada di server untuk (tanggal, nis, waktu_shalat) -> bersihkan antrean lokal
        synced += 1
        await markScanSynced(item.client_uuid)
      } else {
        failed += 1
        await markScanError(item.client_uuid, rowErr.message)
      }
    }
  }

  return { synced, failed }
}