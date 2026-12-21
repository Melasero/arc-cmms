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

// Foto → JPEG (máx. 1280 px) con su tamaño, para encajarla en la casilla.
export async function fotoJpeg(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k)
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height)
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
