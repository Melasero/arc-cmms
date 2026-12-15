import { normCodigo } from './repuestos.js'

// Cargas de almacén (PDF o Excel): cada fila → { codigo, descripcion, cantidad, ubicacion }
// Las columnas se detectan por el nombre del encabezado (sto_nparte, Código, Cantidad, Saldo…)
const COLUMNAS = {
  codigo: /nparte|n_parte|c[oó]digo|referencia|part ?n|^p\/?n$|^parte$/i,
  descripcion: /descri/i,
  cantidad: /saldo|cantidad|^cant\.?$|ingreso|stock/i,
  ubicacion: /ubica/i,
  unidad: /unidad/i,
}
export const GAL_CILINDRO = 55
// Aceites y grasas vienen por cilindro en la guía; el stock se lleva en galones.
// Por la unidad, o por la descripción solo si es un lubricante ("CILINDRO HIDRAULICO" es un repuesto, no un envase)
const esCilindro = (f) => /^cil/i.test(String(f.unidad ?? '').trim())
  || (/\bcil(indro)?\b/i.test(f.descripcion ?? '') && /aceite|grasa|refrig|coolant|oil|lubric|hidraul/i.test(f.descripcion ?? '') && !/cilindro (hidr|maestro|de freno|neum)/i.test(f.descripcion ?? ''))
const detectar = (txt) => Object.keys(COLUMNAS).find(k => COLUMNAS[k].test(String(txt ?? '').trim()))

const num = (v) => {
  if (typeof v === 'number') return v
  const n = parseFloat(String(v ?? '').trim().replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}

// Une las filas repetidas (mismo código) sumando la cantidad; descarta las sin código o sin cantidad numérica
function juntar(filas) {
  const m = new Map()
  for (const f of filas) {
    let cantidad = num(f.cantidad)
    const cilindro = esCilindro(f)
    if (cilindro && cantidad != null) cantidad *= GAL_CILINDRO
    const codigo = String(f.codigo ?? '').trim()
    const descripcion = String(f.descripcion ?? '').trim()
    if (cantidad == null || (!codigo && !descripcion)) continue
    const k = claveCodigo({ codigo, descripcion })
    const prev = m.get(k)
    if (prev) { prev.cantidad += cantidad; prev.cilindro ||= cilindro }
    else m.set(k, { codigo, descripcion, cantidad, cilindro, ubicacion: String(f.ubicacion ?? '').trim() })
  }
  return [...m.values()]
}

// Excel / matriz de celdas: busca el encabezado en las primeras 15 filas
export function filasDeTabla(matriz) {
  const h = matriz.slice(0, 15).findIndex(r => {
    const cols = r.map(detectar)
    return cols.includes('codigo') && cols.includes('cantidad')
  })
  if (h < 0) throw new Error('No encontré las columnas de código y cantidad en el Excel')
  const cols = matriz[h].map(detectar)
  return juntar(matriz.slice(h + 1).map(r => Object.fromEntries(cols.map((c, i) => [c, r[i]]).filter(([c]) => c))))
}

// PDF: paginas = [[{ str, x, y }]] (texto con su posición). Sin líneas de tabla: las columnas
// salen de la posición x de cada encabezado y se repiten por página si la página no lo trae.
export function filasDePaginas(paginas) {
  let cols = null
  const filas = []
  for (const items of paginas) {
    const lineas = []
    for (const it of [...items].sort((a, b) => b.y - a.y)) {
      const l = lineas.find(l => Math.abs(l.y - it.y) <= 2.5)
      if (l) l.items.push(it)
      else lineas.push({ y: it.y, items: [it] })
    }
    let yEnc = null
    const enc = (l) => l.items.map(i => ({ campo: detectar(i.str), x: i.x })).filter(e => e.campo)
    for (const l of lineas) {
      l.items.sort((a, b) => a.x - b.x)
      const e = enc(l)
      if (e.some(c => c.campo === 'codigo') && e.some(c => c.campo === 'cantidad')) {
        // encabezados en 2 renglones ("Unidad de / Medida"): suma los de las líneas pegadas
        cols = lineas.filter(o => Math.abs(o.y - l.y) <= 8).flatMap(enc).sort((a, b) => a.x - b.x)
        yEnc = l.y
        continue
      }
      if (!cols || (yEnc != null && Math.abs(l.y - yEnc) <= 8)) continue
      const fila = {}
      for (const it of l.items) {
        // última columna cuyo encabezado empieza antes (8 px de holgura: los datos no siempre alinean con el título)
        let campo = cols[0].campo
        for (const c of cols) if (it.x >= c.x - 8) campo = c.campo
        fila[campo] = fila[campo] ? `${fila[campo]} ${it.str.trim()}` : it.str.trim()
      }
      filas.push(fila)
    }
  }
  if (!cols) throw new Error('No encontré las columnas de código y cantidad en el PDF')
  return juntar(filas)
}

export async function leerArchivo(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'pdf') {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
    const paginas = []
    for (let p = 1; p <= pdf.numPages; p++) {
      const { items } = await (await pdf.getPage(p)).getTextContent()
      paginas.push(items.filter(i => i.str.trim()).map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5] })))
    }
    return { filas: filasDePaginas(paginas), texto: paginas.flat().map(i => i.str).join(' ') }
  }
  if (ext === 'xlsx') {
    const { default: readXlsx } = await import('read-excel-file/browser')
    const hojas = await readXlsx(file)
    const matriz = Array.isArray(hojas[0]?.data) ? hojas[0].data : hojas
    return { filas: filasDeTabla(matriz), texto: matriz.flat().filter(v => v != null).join(' ') }
  }
  throw new Error('Formato no soportado: sube un PDF o un Excel (.xlsx)')
}

// Sin código ni número al inicio (ej. "CINTA AISLANTE NEGRO"): la descripción completa hace de código
export function claveCodigo(f) { return normCodigo(f.codigo) || claveAlterna(f) || normCodigo(f.descripcion).toUpperCase() }
// Si el nparte no existe en el catálogo, muchos PDFs traen el número Volvo al inicio de la descripción
// Solo si lleva algún dígito: "CINTA" o "ROLLO" cruzarían con cualquier código parecido del catálogo
export function claveAlterna(f) { const t = normCodigo(String(f.descripcion ?? '').split(/\s+/)[0]); return /\d/.test(t) ? t : '' }

// modo 'reemplazo': stock = cantidad del archivo y lo que no está en el archivo pasa a 0
// modo 'ingreso': stock actual + cantidad
// existentes: filas de repuestos_gds { franquicia, codigo, codigo_norm, descripcion, stock_gds }
export function planificar(filas, existentes, modo) {
  const porNorm = new Map()
  for (const e of existentes) {
    const prev = porNorm.get(e.codigo_norm)
    if (!prev || e.stock_gds > prev.stock_gds) porNorm.set(e.codigo_norm, e)
  }
  const porFila = new Map(), nuevosPorNorm = new Map()
  for (const f of filas) {
    // sin código: la descripción normalizada (así la cinta aislante de la 2ª guía suma a la de la 1ª, no la pisa)
    const e = porNorm.get(normCodigo(f.codigo) || '\0') ?? porNorm.get(claveAlterna(f) || '\0') ?? porNorm.get(claveCodigo(f))
    if (e) {
      // dos filas del archivo pueden caer en el mismo repuesto: se juntan (un upsert no admite la misma clave dos veces)
      const prev = porFila.get(e)
      if (prev) { prev.cantidad += f.cantidad; prev.cilindro ||= f.cilindro; prev.stock_gds = modo === 'ingreso' ? prev.antes + prev.cantidad : prev.cantidad }
      else porFila.set(e, { ...e, antes: e.stock_gds ?? 0, cantidad: f.cantidad, cilindro: f.cilindro, stock_gds: modo === 'ingreso' ? (e.stock_gds ?? 0) + f.cantidad : f.cantidad })
    } else {
      const k = claveCodigo(f)
      const prev = nuevosPorNorm.get(k)
      if (prev) { prev.cantidad += f.cantidad; prev.cilindro ||= f.cilindro; prev.stock_gds = prev.cantidad }
      else nuevosPorNorm.set(k, { franquicia: '', codigo: f.codigo || k, codigo_norm: k, descripcion: f.descripcion, stock_gds: f.cantidad, ubicacion: f.ubicacion || null, cantidad: f.cantidad, cilindro: f.cilindro })
    }
  }
  const actualizar = [...porFila.values()], nuevos = [...nuevosPorNorm.values()], usados = new Set(porFila.keys())
  const aCero = modo === 'reemplazo'
    ? existentes.filter(e => !usados.has(e) && e.stock_gds !== 0).map(e => ({ ...e, stock_gds: 0, antes: e.stock_gds }))
    : []
  return { actualizar, nuevos, aCero }
}

// N° de guía (T001-7287) y fecha de emisión que traen las guías de remisión electrónicas
export function datosGuia(texto) {
  const guia = texto.match(/\b([A-Z]{1,2}\d{3})\s*-\s*(\d{1,8})\b/)
  // el texto del PDF no siempre deja la fecha pegada a su etiqueta: si no, la primera fecha del documento (la de emisión)
  const fecha = texto.match(/Fecha de Emisi[oó]n:?\s*(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/i) ?? texto.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/)
  const f = fecha?.[1]
  return {
    guia: guia ? `${guia[1]}-${guia[2]}` : '',
    fecha: f?.includes('/') ? f.split('/').reverse().join('-') : (f ?? ''),
  }
}
