import { openDB, type DBSchema } from 'idb'

export type WaktuShalat = 'Subuh' | 'Dzuhur' | 'Ashar' | 'Maghrib' | 'Isya'
export type StatusAbsen = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit' | 'Udzur'

export interface SantriCache {
  nis: string
  nama: string
  asrama: string
  foto_url?: string | null
}

export interface JadwalCache {
  waktu_shalat: WaktuShalat
  jam_mulai: string            // "04:00:00"
  jam_batas_tepat_waktu: string
  jam_tutup: string
}

export interface ScanQueueItem {
  client_uuid: string
  nis: string
  tanggal: string              // "YYYY-MM-DD"
  waktu_shalat: WaktuShalat
  jam_scan: string             // ISO timestamp
  status: StatusAbsen
  pos_id: string
  sync_status: 'pending' | 'synced' | 'error'
  needs_review?: boolean
  last_error?: string
}

interface AbsenShalatDB extends DBSchema {
  santri_cache: {
    key: string
    value: SantriCache
  }
  jadwal_cache: {
    key: WaktuShalat
    value: JadwalCache
  }
  scan_queue: {
    key: string
    value: ScanQueueItem
  }
}

const DB_NAME = 'absen-shalat-db'
const DB_VERSION = 1

export function getDb() {
  return openDB<AbsenShalatDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('santri_cache')) {
        db.createObjectStore('santri_cache', { keyPath: 'nis' })
      }
      if (!db.objectStoreNames.contains('jadwal_cache')) {
        db.createObjectStore('jadwal_cache', { keyPath: 'waktu_shalat' })
      }
      if (!db.objectStoreNames.contains('scan_queue')) {
        db.createObjectStore('scan_queue', { keyPath: 'client_uuid' })
      }
    },
  })
}

export async function saveSantriBatch(list: SantriCache[]) {
  const db = await getDb()
  const tx = db.transaction('santri_cache', 'readwrite')
  await Promise.all(list.map((s) => tx.store.put(s)))
  await tx.done
}

export async function findSantriByNis(nis: string) {
  const db = await getDb()
  return db.get('santri_cache', nis)
}

export async function saveJadwalBatch(list: JadwalCache[]) {
  const db = await getDb()
  const tx = db.transaction('jadwal_cache', 'readwrite')
  await Promise.all(list.map((j) => tx.store.put(j)))
  await tx.done
}

export async function getAllJadwal() {
  const db = await getDb()
  return db.getAll('jadwal_cache')
}

export async function enqueueScan(item: ScanQueueItem) {
  const db = await getDb()
  await db.put('scan_queue', item)
}

export async function getPendingScans() {
  const db = await getDb()
  const all = await db.getAll('scan_queue')
  return all.filter((item) => item.sync_status === 'pending' || item.sync_status === 'error')
}

export async function markScanSynced(client_uuid: string) {
  const db = await getDb()
  const existing = await db.get('scan_queue', client_uuid)
  if (!existing) return
  existing.sync_status = 'synced'
  existing.last_error = undefined
  await db.put('scan_queue', existing)
}

export async function markScanError(client_uuid: string, errorMsg: string) {
  const db = await getDb()
  const existing = await db.get('scan_queue', client_uuid)
  if (!existing) return
  existing.sync_status = 'error'
  existing.last_error = errorMsg
  await db.put('scan_queue', existing)
}