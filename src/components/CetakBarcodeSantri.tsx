import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { jsPDF } from 'jspdf'
import {
  Download,
  FileText,
  Image as ImageIcon,
  Search,
  Upload,
} from 'lucide-react'
import type { SantriRecord } from '../services/adminService'

const CARD_WIDTH_MM = 85.6
const CARD_HEIGHT_MM = 54
const CANVAS_W = 1011
const CANVAS_H = 638

const DEFAULT_LOGO_URL =
  (import.meta.env.VITE_PESANTREN_LOGO_URL as string | undefined)?.trim() || ''
const PESANTREN_NAME =
  (import.meta.env.VITE_PESANTREN_NAME as string | undefined)?.trim() ||
  'Pondok Pesantren Al Urwatul Wutsqaa'

async function drawIdCardCanvas(
  canvas: HTMLCanvasElement,
  santri: SantriRecord,
  options: {
    logoImg?: HTMLImageElement | null
    fotoImg?: HTMLImageElement | null
    pesantrenName: string
  }
): Promise<void> {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  canvas.width = CANVAS_W
  canvas.height = CANVAS_H

  const bg = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H)
  bg.addColorStop(0, '#061322')
  bg.addColorStop(0.6, '#0a2133')
  bg.addColorStop(1, '#063b2b')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  // Header logo pesantren
  const headerH = 106
  ctx.fillStyle = '#071b29'
  ctx.fillRect(0, 0, CANVAS_W, headerH)
  ctx.fillStyle = '#10b981'
  ctx.fillRect(0, 0, CANVAS_W, 8)
  ctx.fillStyle = 'rgba(251, 191, 36, 0.55)'
  ctx.fillRect(0, headerH - 3, CANVAS_W, 3)

  const logoSize = 68
  const logoX = 34
  const logoY = 23

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(logoX, logoY, logoSize, logoSize, 14)
  ctx.clip()
  if (
    options.logoImg &&
    options.logoImg.complete &&
    options.logoImg.naturalWidth > 0
  ) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(logoX, logoY, logoSize, logoSize)
    ctx.drawImage(options.logoImg, logoX, logoY, logoSize, logoSize)
  } else {
    ctx.fillStyle = '#065f46'
    ctx.fillRect(logoX, logoY, logoSize, logoSize)
    ctx.fillStyle = '#ecfdf5'
    ctx.font = '700 28px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('UW', logoX + logoSize / 2, logoY + logoSize / 2)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
  }
  ctx.restore()

  ctx.fillStyle = '#ffffff'
  ctx.font = '700 25px system-ui, -apple-system, sans-serif'
  const judulPendek =
    options.pesantrenName.length > 36
      ? `${options.pesantrenName.slice(0, 36)}…`
      : options.pesantrenName
  ctx.fillText(judulPendek, 118, 56)

  ctx.fillStyle = '#34d399'
  ctx.font = '600 17px system-ui, -apple-system, sans-serif'
  ctx.fillText('KARTU ABSEN SHALAT SANTRI', 118, 84)

  // Bagian tengah: foto + identitas santri
  const fotoX = 36
  const fotoY = 136
  const fotoW = 160
  const fotoH = 196

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(fotoX, fotoY, fotoW, fotoH, 16)
  ctx.clip()
  if (
    options.fotoImg &&
    options.fotoImg.complete &&
    options.fotoImg.naturalWidth > 0
  ) {
    ctx.drawImage(options.fotoImg, fotoX, fotoY, fotoW, fotoH)
  } else {
    ctx.fillStyle = '#132c42'
    ctx.fillRect(fotoX, fotoY, fotoW, fotoH)
    ctx.fillStyle = '#e2e8f0'
    ctx.font = '700 72px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      (santri.nama || 'S').charAt(0).toUpperCase(),
      fotoX + fotoW / 2,
      fotoY + fotoH / 2
    )
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
  }
  ctx.restore()

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(fotoX, fotoY, fotoW, fotoH, 16)
  ctx.stroke()

  const infoX = 224
  ctx.fillStyle = '#fbbf24'
  ctx.font = '700 20px monospace'
  ctx.fillText(`NIS: ${santri.nis}`, infoX, 174)

  ctx.fillStyle = '#ffffff'
  ctx.font = '700 40px system-ui, -apple-system, sans-serif'
  const namaPendek =
    santri.nama.length > 22 ? `${santri.nama.slice(0, 22)}…` : santri.nama
  ctx.fillText(namaPendek, infoX, 230)

  ctx.fillStyle = '#cbd5e1'
  ctx.font = '500 24px system-ui, -apple-system, sans-serif'
  ctx.fillText(`Asrama: ${santri.asrama || '-'}`, infoX, 276)

  ctx.fillStyle = '#94a3b8'
  ctx.font = '500 18px system-ui, -apple-system, sans-serif'
  ctx.fillText('Status: Aktif • Scan QR di Kiosk Shalat', infoX, 316)

  // Panel QR Code di sisi kanan bawah
  const qrBoxX = 720
  const qrBoxY = 342
  const qrBoxSize = 254

  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20)
  ctx.fill()

  const qrCanvas = document.createElement('canvas')
  try {
    await QRCode.toCanvas(qrCanvas, santri.nis, {
      width: 214,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
    ctx.drawImage(qrCanvas, qrBoxX + 20, qrBoxY + 14)
    ctx.fillStyle = '#0f172a'
    ctx.font = '700 18px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(santri.nis, qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize - 10)
    ctx.textAlign = 'left'
  } catch {
    ctx.fillStyle = '#dc2626'
    ctx.font = '600 18px monospace'
    ctx.fillText('QR Error', qrBoxX + 24, qrBoxY + 120)
  }

  // Catatan singkat di kiri bawah
  const noteX = 36
  const noteY = 362
  const noteW = 656
  const noteH = 234

  ctx.fillStyle = 'rgba(7, 27, 41, 0.72)'
  ctx.beginPath()
  ctx.roundRect(noteX, noteY, noteW, noteH, 18)
  ctx.fill()
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#34d399'
  ctx.font = '700 20px system-ui, -apple-system, sans-serif'
  ctx.fillText('PANDUAN ABSENSI SHALAT', noteX + 28, noteY + 46)

  ctx.fillStyle = '#e2e8f0'
  ctx.font = '500 20px system-ui, -apple-system, sans-serif'
  ctx.fillText('1. Arahkan QR Code ke kamera/scanner kiosk.', noteX + 28, noteY + 94)
  ctx.fillText('2. Tunggu bunyi konfirmasi & nama tampil.', noteX + 28, noteY + 136)
  ctx.fillText('3. Simpan kartu dengan baik di asrama.', noteX + 28, noteY + 178)
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) return resolve(null)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

function IdCardPreview({
  santri,
  logoUrl,
  pesantrenName,
}: {
  santri: SantriRecord
  logoUrl: string
  pesantrenName: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [dataUrl, setDataUrl] = useState<string>('')

  useEffect(() => {
    let active = true
    const canvas = canvasRef.current
    if (!canvas) return

    void Promise.all([
      loadImage(logoUrl),
      loadImage(santri.foto_url ?? ''),
    ]).then(async ([logoImg, fotoImg]) => {
      if (!active || !canvasRef.current) return
      await drawIdCardCanvas(canvasRef.current, santri, {
        logoImg,
        fotoImg,
        pesantrenName,
      })
      if (active && canvasRef.current) {
        setDataUrl(canvasRef.current.toDataURL('image/png'))
      }
    })

    return () => {
      active = false
    }
  }, [santri, logoUrl, pesantrenName])

  function handleDownloadPng() {
    if (!dataUrl) return
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = `id-card-qr-santri-${santri.nis}.png`
    link.click()
  }

  function handleDownloadPdf() {
    if (!dataUrl) return
    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: [CARD_WIDTH_MM, CARD_HEIGHT_MM],
    })
    pdf.addImage(dataUrl, 'PNG', 0, 0, CARD_WIDTH_MM, CARD_HEIGHT_MM)
    pdf.save(`id-card-qr-santri-${santri.nis}.pdf`)
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5">
      <canvas ref={canvasRef} className="hidden" />
      <div className="aspect-[85.6/54] w-full overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950">
        {dataUrl && (
          <img
            src={dataUrl}
            alt={`ID Card QR ${santri.nama}`}
            className="h-full w-full object-cover"
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white">
            {santri.nama}
          </p>
          <p className="font-mono text-[11px] text-slate-400">{santri.nis}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            PNG
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700"
          >
            <FileText className="h-3.5 w-3.5" />
            PDF
          </button>
        </div>
      </div>
    </div>
  )
}

export function CetakBarcodeSantri({
  santriList,
}: {
  santriList: SantriRecord[]
}) {
  const [query, setQuery] = useState<string>('')
  const [asrama, setAsrama] = useState<string>('ALL')
  const [logoUrl, setLogoUrl] = useState<string>(DEFAULT_LOGO_URL)
  const [exportingPdf, setExportingPdf] = useState<boolean>(false)
  const logoInputRef = useRef<HTMLInputElement | null>(null)

  const aktifList = santriList.filter((s) => s.aktif)
  const asramaOptions = [
    'ALL',
    ...Array.from(new Set(aktifList.map((s) => s.asrama).filter(Boolean))).sort(),
  ]

  const filtered = aktifList.filter((s) => {
    const matchAsrama = asrama === 'ALL' || s.asrama === asrama
    const q = query.trim().toLowerCase()
    const matchQuery =
      !q || s.nis.toLowerCase().includes(q) || s.nama.toLowerCase().includes(q)
    return matchAsrama && matchQuery
  })

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result)
      }
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  async function handleDownloadAllPdfCr80() {
    if (filtered.length === 0) return
    setExportingPdf(true)
    try {
      const logoImg = await loadImage(logoUrl)
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: [CARD_WIDTH_MM, CARD_HEIGHT_MM],
      })

      for (let i = 0; i < filtered.length; i += 1) {
        const santri = filtered[i]
        const fotoImg = await loadImage(santri.foto_url ?? '')
        const tempCanvas = document.createElement('canvas')
        await drawIdCardCanvas(tempCanvas, santri, {
          logoImg,
          fotoImg,
          pesantrenName: PESANTREN_NAME,
        })
        const imgData = tempCanvas.toDataURL('image/png')
        if (i > 0) {
          pdf.addPage([CARD_WIDTH_MM, CARD_HEIGHT_MM], 'landscape')
        }
        pdf.addImage(imgData, 'PNG', 0, 0, CARD_WIDTH_MM, CARD_HEIGHT_MM)
      }

      pdf.save(`id-card-qr-santri-${asrama === 'ALL' ? 'semua' : asrama}.pdf`)
    } finally {
      setExportingPdf(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Desain ID Card QR Code CR80 (85,6 × 54 mm) • {filtered.length} santri
          </h3>
          <p className="text-xs text-slate-400">
            Header logo pesantren di atas, data santri di tengah, dan QR Code berisi <code>nis</code> di bawah.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleLogoUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Logo Pesantren
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari NIS / Nama..."
              className="rounded-lg border border-slate-700 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-white"
            />
          </div>

          <select
            value={asrama}
            onChange={(e) => setAsrama(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
          >
            {asramaOptions.map((a) => (
              <option key={a} value={a}>
                {a === 'ALL' ? 'Semua Asrama' : a}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleDownloadAllPdfCr80()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingPdf ? 'Menyusun PDF...' : 'PDF Semua (CR80)'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((santri) => (
          <IdCardPreview
            key={santri.nis}
            santri={santri}
            logoUrl={logoUrl}
            pesantrenName={PESANTREN_NAME}
          />
        ))}
      </div>
    </div>
  )
}