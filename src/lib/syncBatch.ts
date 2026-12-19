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
      .upsert(payload, { onConflict: 'client_uuid', ignoreDuplicates: true })

    if (error) {
      failed += chunk.length
      await Promise.all(chunk.map((item) => markScanError(item.client_uuid, error.message)))
    } else {
      synced += chunk.length
      await Promise.all(chunk.map((item) => markScanSynced(item.client_uuid)))
    }
  }

  return { synced, failed }
}