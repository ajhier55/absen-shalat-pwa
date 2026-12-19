import type { JadwalCache, StatusAbsen, WaktuShalat } from '../db/offlineDb'

const WITA_TZ = 'Asia/Makassar'

export function getWitaParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: WITA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((p) => [p.type, p.value])
  )
  const tanggal = `${parts.year}-${parts.month}-${parts.day}`
  const jam = `${parts.hour}:${parts.minute}:${parts.second}`
  return { tanggal, jam }
}

function toSeconds(hms: string) {
  const [h = '0', m = '0', s = '0'] = hms.split(':')
  return Number(h) * 3600 + Number(m) * 60 + Number(s)
}

export const JADWAL_DEFAULT: JadwalCache[] = [
  { waktu_shalat: 'Subuh',   jam_mulai: '04:00:00', jam_batas_tepat_waktu: '05:00:00', jam_tutup: '06:00:00' },
  { waktu_shalat: 'Dzuhur',  jam_mulai: '11:30:00', jam_batas_tepat_waktu: '12:30:00', jam_tutup: '14:00:00' },
  { waktu_shalat: 'Ashar',   jam_mulai: '14:45:00', jam_batas_tepat_waktu: '15:45:00', jam_tutup: '17:15:00' },
  { waktu_shalat: 'Maghrib', jam_mulai: '17:45:00', jam_batas_tepat_waktu: '18:30:00', jam_tutup: '19:15:00' },
  { waktu_shalat: 'Isya',    jam_mulai: '19:00:00', jam_batas_tepat_waktu: '20:00:00', jam_tutup: '21:30:00' },
]

export function detectWaktuShalat(
  jadwalList: JadwalCache[],
  now = new Date()
): { waktu_shalat: WaktuShalat; status: StatusAbsen; tanggal: string } | null {
  const { tanggal, jam } = getWitaParts(now)
  const nowSec = toSeconds(jam)
  const list = jadwalList.length > 0 ? jadwalList : JADWAL_DEFAULT

  for (const j of list) {
    const start = toSeconds(j.jam_mulai)
    const batas = toSeconds(j.jam_batas_tepat_waktu)
    const tutup = toSeconds(j.jam_tutup)
    if (nowSec >= start && nowSec <= tutup) {
      return {
        waktu_shalat: j.waktu_shalat,
        status: nowSec <= batas ? 'Hadir' : 'Terlambat',
        tanggal,
      }
    }
  }
  return null
}