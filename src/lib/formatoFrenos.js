// Llena la plantilla "FRENOS SEMANAL.xlsx" (public/plantillas) sin cambiar su formato: solo valores y fotos.
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Reemplaza el valor de una celda existente conservando su estilo (s="…").
export function setCell(xml, ref, valor, formula) {
  const re = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>(.*?)</c>)`)
  const m = xml.match(re)
  if (!m) throw new Error(`Plantilla sin celda ${ref}`)
  const s = m[1].match(/ s="\d+"/)?.[0] ?? ''
  let c
  if (valor === null || valor === undefined || valor === '') c = `<c r="${ref}"${s}/>`
  else if (typeof valor === 'number') c = `<c r="${ref}"${s}>${formula ? `<f>${formula}</f>` : ''}<v>${valor}</v></c>`
  else c = `<c r="${ref}"${s} t="inlineStr"><is><t>${esc(valor)}</t></is></c>`
  return xml.replace(re, c)
}

// Fecha 'AAAA-MM-DD' → número de serie de Excel; 'HH:MM' → fracción del día.
export const serialFecha = iso => { const [y, m, d] = iso.split('-').map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000 }
export const serialHora = hm => { const [h, m] = hm.split(':').map(Number); return (h * 60 + m) / 1440 }

// Cocada por posición: el menor entre exterior e interior de la última medición.
export const cocadaDe = med => Array.from({ length: 10 }, (_, i) => {
  const v = [med?.[`p${i + 1}e`], med?.[`p${i + 1}i`]].filter(x => x != null)
  return v.length ? Math.min(...v) : null
})

// Casillas de foto: rId del dibujo de la hoja 1 (ver plantilla).
export const FOTOS = [
  { rid: 'rId4', label: 'Frente del volquete' },
  { rid: 'rId5', label: 'Lateral del volquete' },
  { rid: 'rId6', label: 'Scanner: lectura sensor de carga' },
  { rid: 'rId2', label: 'Inspección sensor de carga' },
  { rid: 'rId3', label: 'Calibración sensor de carga' },
]

// Foto → JPEG con su tamaño, para encajarla en la casilla. Con `ratio` (ancho/alto) sale en esa proporción:
// si llenar la casilla pierde hasta 15 %, se recorta abajo a la izquierda (ahí va la marca de agua); si no, entra entera sobre blanco.
export async function fotoJpeg(file, max = 1280, ratio) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const llena = ratio && Math.min(bmp.width / bmp.height / ratio, (ratio * bmp.height) / bmp.width) >= 0.85
  const w = llena ? Math.min(bmp.width, bmp.height * ratio) : bmp.width, h = llena ? w / ratio : bmp.height
  const W = ratio ? Math.max(w, h * ratio) : w, H = ratio ? W / ratio : h
  const k = Math.min(1, max / Math.max(W, H))
  const cv = document.createElement('canvas')
  cv.width = Math.round(W * k); cv.height = Math.round(H * k)
  const ctx = cv.getContext('2d')
  if (ratio) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height) }
  const dw = cv.width * (w / W), dh = cv.height * (h / H)
  ctx.drawImage(bmp, 0, bmp.height - h, w, h, (cv.width - dw) / 2, (cv.height - dh) / 2, dw, dh)
  const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.8))
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height }
}

// Mete la foto en la casilla rid: la encaja en el tamaño original sin deformarla.
function ponerFoto(files, rid, foto) {
  const relsP = 'xl/drawings/_rels/drawing1.xml.rels', drawP = 'xl/drawings/drawing1.xml'
  const nombre = `foto_${rid}.jpeg`
  files[`xl/media/${nombre}`] = foto.bytes
  files[relsP] = strToU8(strFromU8(files[relsP]).replace(new RegExp(`(Id="${rid}"[^>]*Target=")[^"]*"`), `$1../media/${nombre}"`))
  let d = strFromU8(files[drawP])
  d = d.replace(/<xdr:oneCellAnchor>.*?<\/xdr:oneCellAnchor>/gs, a => {
    if (!a.includes(`r:embed="${rid}"`)) return a
    const [, cx, cy] = a.match(/<xdr:ext cx="(\d+)" cy="(\d+)"\/>/).map(Number)
    const k = Math.min(cx / foto.w, cy / foto.h)
    const nx = Math.round(foto.w * k), ny = Math.round(foto.h * k)
    return a.replace(/<xdr:ext cx="\d+" cy="\d+"\/>/, `<xdr:ext cx="${nx}" cy="${ny}"/>`)
            .replace(/<a:ext cx="\d+" cy="\d+"\/>/, `<a:ext cx="${nx}" cy="${ny}"/>`)
  })
  files[drawP] = strToU8(d)
}

// d: { codigo, placa, horometro, fecha 'AAAA-MM-DD', horaIni, horaFin, cocada[10], zapatas[6], operativo, fotos: {rid: {bytes,w,h}} }
export function llenarFormatoFrenos(plantilla, d) {
  const files = unzipSync(plantilla)
  const f = serialFecha(d.fecha), hi = serialHora(d.horaIni), hf = serialHora(d.horaFin)
  const horas = Math.max(0, Math.round((hf - hi) * 24 * 10) / 10)
  const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v))
  const [zd1, zd2, zp1, zp2, zp3, zp4] = d.zapatas.map(num)
  const X = 'X'

  let s1 = strFromU8(files['xl/worksheets/sheet1.xml'])
  const v1 = {
    C5: d.codigo, N5: num(d.horometro), N6: f, C8: d.placa ?? '', N8: hi, N9: hf,
    I32: zd1, J32: zd2, K33: zp1, L33: zp2, M33: zp3, N33: zp4,
    Q41: d.operativo ? X : null, Q42: d.operativo ? null : X,
  }
  for (const [ref, v] of Object.entries(v1)) s1 = setCell(s1, ref, v)
  s1 = setCell(s1, 'N7', f + 7, 'N6+7') // renovación = fecha + 7 días
  files['xl/worksheets/sheet1.xml'] = strToU8(s1)

  let s2 = strFromU8(files['xl/worksheets/sheet2.xml'])
  const v2 = {
    C6: d.codigo, N8: f, C9: d.placa ?? '', N9: d.horaIni, N10: d.horaFin,
    N7: num(d.horometro) == null ? null : String(num(d.horometro)), // como número no cabe (formato 0.00 → ###)
    C11: !horas ? null : Number.isInteger(horas) ? horas : `${horas} HRS`, // la celda usa formato 00" HRS" y redondearía 1.5
    I37: zd1, J37: zd2, K38: zp1, L38: zp2, M38: zp3, N38: zp4,
    Q66: d.operativo ? X : null, Q67: d.operativo ? null : X,
  }
  'IJKLMNOPQR'.split('').forEach((col, i) => { v2[`${col}31`] = num(d.cocada[i]) })
  for (const [ref, v] of Object.entries(v2)) s2 = setCell(s2, ref, v)
  files['xl/worksheets/sheet2.xml'] = strToU8(s2)

  for (const [rid, foto] of Object.entries(d.fotos ?? {})) if (foto) ponerFoto(files, rid, foto)
  return zipSync(files, { level: 6 })
}

// ── PDF (2 hojas A4 por equipo) ─────────────────────────────────────────────
// Fondos = plantilla vacía renderizada (public/plantillas/frenos_p1/p2.jpg).
// Coordenadas en puntos A4 medidas sobre el render de LibreOffice de la misma plantilla.
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export function fechaCorta(iso, masDias = 0) { // formato de la celda: d-mmm-yy
  const [y, m, d] = iso.split('-').map(Number)
  const f = new Date(Date.UTC(y, m - 1, d + masDias))
  return `${f.getUTCDate()}-${MESES[f.getUTCMonth()]}-${String(f.getUTCFullYear()).slice(2)}`
}
export function horaLarga(hm) { // formato de la celda: h:mm:ss AM/PM
  const [h, m] = hm.split(':').map(Number)
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')}:00 ${h < 12 ? 'a. m.' : 'p. m.'}`
}
const FOTO_CAJA = { rId4: [54.7, 153.5, 191.8, 294.9], rId5: [205.6, 152.7, 344.6, 297.2], rId6: [360.8, 152.7, 571.1, 296.9], rId2: [106.9, 353.7, 256.6, 519.2], rId3: [341.7, 349.0, 577.8, 515.1] }
const XZ = [378.0, 401.3, 424.6, 448.0, 471.3, 485.3, 508.7, 532.0, 555.3, 578.7] // borde derecho PS1…PS10

export function pdfFormatoFrenos(jsPDF, fondos, lista) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' })
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight()
  const t = (txt, x, y, size, { bold = false, align = 'left', font = 'helvetica', color = 0 } = {}) => {
    if (txt == null || txt === '') return
    pdf.setFont(font, bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color).text(String(txt), x, y, { align })
  }
  const n = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v))
  lista.forEach((d, i) => {
    const horas = Math.max(0, Math.round((serialHora(d.horaFin) - serialHora(d.horaIni)) * 24 * 10) / 10)
    const z = d.zapatas.map(n), hor = n(d.horometro)
    // Hoja 1
    if (i > 0) pdf.addPage()
    pdf.addImage(fondos[0], 'JPEG', 0, 0, W, H, 'fondo1')
    t(d.codigo, 208.4, 89.9, 7.6, { bold: true, align: 'center' })
    t(hor == null ? '' : hor.toFixed(2), 502.4, 89.9, 7.6, { bold: true, align: 'center' })
    t(fechaCorta(d.fecha), 502.4, 99.6, 7.6, { bold: true, align: 'center' })
    t(fechaCorta(d.fecha, 7), 502.4, 109.3, 7.6, { bold: true, align: 'center' })
    t(d.placa, 174.0, 118.9, 7.6)
    t(horaLarga(d.horaIni), 502.4, 118.9, 7.6, { bold: true, align: 'center' })
    t(horaLarga(d.horaFin), 502.4, 128.6, 7.6, { bold: true, align: 'center' })
    z.forEach((v, k) => t(v, XZ[k], k < 2 ? 579.8 : 588.9, 6.9, { align: 'right' }))
    t('X', 556.1, d.operativo ? 665.8 : 676.6, 6.1, { align: 'center' })
    for (const [rid, foto] of Object.entries(d.fotos ?? {})) {
      if (!foto || !FOTO_CAJA[rid]) continue
      const [x0, y0, x1, y1] = FOTO_CAJA[rid]
      const k = Math.min((x1 - x0) / foto.w, (y1 - y0) / foto.h) // encaja sin deformar, arriba a la izquierda como en el Excel
      pdf.addImage(foto.bytes, 'JPEG', x0, y0, foto.w * k, foto.h * k)
    }
    // Hoja 2
    pdf.addPage()
    pdf.addImage(fondos[1], 'JPEG', 0, 0, W, H, 'fondo2')
    t(d.codigo, 174.0, 77.0, 8.4, { bold: true, color: '#ff0000' })
    t(hor ?? '', 472.8, 86.5, 7.6, { bold: true })
    t(fechaCorta(d.fecha), 502.4, 96.1, 7.6, { bold: true, align: 'center' })
    t(d.placa, 174.0, 105.8, 7.6)
    t(d.horaIni, 472.8, 105.8, 7.6, { bold: true })
    t(d.horaFin, 472.8, 115.5, 7.6, { bold: true })
    t(horas ? `${horas} HRS` : '', 174.0, 125.3, 7.6, { font: 'times' })
    d.cocada.forEach((v, k) => t(n(v), XZ[k], 307.4, 6.9, { align: 'right' }))
    z.forEach((v, k) => t(v, XZ[k], k < 2 ? 362.1 : 371.2, 6.9, { align: 'right' }))
    t('X', 533.5, d.operativo ? 630.4 : 641.2, 6.1)
  })
  return pdf.output('arraybuffer')
}
