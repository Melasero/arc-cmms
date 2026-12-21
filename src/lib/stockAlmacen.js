import { normCodigo } from './repuestos.js'

// Stock por código como lo muestra Almacén: filas visibles (en_almacen), la de más stock por codigo_norm.
// Un código viejo (alias_de) se lleva a su código vigente; si no calza exacto, se prueba sin guiones ni espacios.
// almacen: [{ codigo_norm, codigo, descripcion, stock_gds, stock_minimo }] · alias: [{ codigo_norm, alias_de }]
export function resolverCodigos(almacen, alias = []) {
  const ali = new Map(alias.map((a) => [a.codigo_norm, a.alias_de]))
  const fila = new Map()
  for (const g of almacen) {
    const p = fila.get(g.codigo_norm)
    if (!p || (g.stock_gds ?? 0) > (p.stock_gds ?? 0)) fila.set(g.codigo_norm, g)
  }
  const clave = (c) => normCodigo(c).replace(/-/g, '').toUpperCase()
  const porClave = new Map()
  for (const k of [...ali.keys(), ...fila.keys()]) porClave.set(clave(k), k) // a igual clave gana la fila del almacén
  const vigente = (c) => {
    let k = normCodigo(c)
    if (!fila.has(k) && !ali.has(k)) k = porClave.get(clave(k)) ?? k
    const vistos = new Set([k])
    while (ali.has(k) && !vistos.has(ali.get(k))) { k = ali.get(k); vistos.add(k) } // corta si hay un bucle de alias
    return k
  }
  const stockDe = (c) => {
    const cod = vigente(c), g = fila.get(cod)
    return { cod, codigo: g?.codigo ?? cod, descripcion: g?.descripcion, stock: g?.stock_gds ?? 0, minimo: g?.stock_minimo > 0 ? g.stock_minimo : 0 }
  }
  return { fila, vigente, stockDe }
}

// Cargas de almacén (PDF o Excel): cada fila → { codigo, descripcion, cantidad, ubicacion }
// Las columnas se detectan por el nombre del encabezado (sto_nparte, Código, Cantidad, Saldo…)
const COLUMNAS = {
  codigo: /nparte|n_parte|c[oó]digo|referencia|part ?n|^p\/?n$|^parte$/i,
  descripcion: /descri/i,
  cantidad: /saldo|cantid|^cant\.?$|ingreso|stock/i,
  ubicacion: /ubica/i,
  unidad: /unidad/i,
  fecha: /^(sto_)?fecha$/i, // columna propia: si no, la fecha a la izquierda del código se pegaría al código
}
const NOMBRE = { codigo: 'código', cantidad: 'cantidad', ubicacion: 'ubicación' }
const faltan = (req) => `No encontré las columnas de ${req.map(c => NOMBRE[c]).join(' y ')}`
export const GAL_CILINDRO = 55
// Aceites y grasas vienen por cilindro en la guía; el stock se lleva en galones.
// Por la unidad, o si la descripción EMPIEZA con un lubricante y dice cilindro
// ("BUJE ... CILINDRO DE INCLINACION HIDRAULICO" es un repuesto, no un envase)
const esCilindro = (f) => /^cil/i.test(String(f.unidad ?? '').trim())
  || (/^\s*(aceite|grasa|refrigerante|coolant|lubricante)/i.test(f.descripcion ?? '') && /\bcil(indro)?\b/i.test(f.descripcion ?? ''))
const detectar = (txt) => Object.keys(COLUMNAS).find(k => COLUMNAS[k].test(String(txt ?? '').trim()))

const num = (v) => {
  if (typeof v === 'number') return v
  const n = parseFloat(String(v ?? '').trim().replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}

// Une las filas repetidas (mismo código) sumando la cantidad; descarta las sin código o sin cantidad numérica
export function juntar(filas) {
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

// Excel / matriz de celdas: busca el encabezado en las primeras 15 filas. req: columnas obligatorias
export function filasDeTabla(matriz, req = ['codigo', 'cantidad']) {
  const h = matriz.slice(0, 15).findIndex(r => {
    const cols = r.map(detectar)
    return req.every(c => cols.includes(c))
  })
  if (h < 0) throw new Error(faltan(req) + ' en el Excel')
  const cols = matriz[h].map(detectar)
  return matriz.slice(h + 1).map(r => Object.fromEntries(cols.map((c, i) => [c, r[i]]).filter(([c]) => c)))
}

// PDF: paginas = [[{ str, x, y }]] (texto con su posición). Sin líneas de tabla: las columnas
// salen de la posición x de cada encabezado y se repiten por página si la página no lo trae.
export function filasDePaginas(paginas, req = ['codigo', 'cantidad']) {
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
      if (req.every(r => e.some(c => c.campo === r))) {
        // encabezados en 2 renglones ("Unidad de / Medida"): suma los de las líneas pegadas
        cols = lineas.filter(o => Math.abs(o.y - l.y) <= 8 && !o.items.some(i => /\d/.test(i.str))).flatMap(enc).sort((a, b) => a.x - b.x)
        yEnc = l.y
        continue
      }
      // 2º renglón del encabezado: pegado a él y sin números (en PDFs de letra chica la 1ª fila de datos está a 6 px)
      if (!cols || (yEnc != null && Math.abs(l.y - yEnc) <= 8 && !l.items.some(i => /\d/.test(i.str)))) continue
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
  if (!cols) throw new Error(faltan(req) + ' en el PDF')
  return filas
}

// Filas tal cual vienen en el archivo (sin juntar)
export async function leerArchivo(file, req) {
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
    return { filas: filasDePaginas(paginas, req), texto: paginas.flat().map(i => i.str).join(' ') }
  }
  if (ext === 'xlsx') {
    const { default: readXlsx } = await import('read-excel-file/browser')
    const hojas = await readXlsx(file)
    const matriz = Array.isArray(hojas[0]?.data) ? hojas[0].data : hojas
    return { filas: filasDeTabla(matriz, req), texto: matriz.flat().filter(v => v != null).join(' ') }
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
// alias: codigo_norm de un duplicado ya unido → codigo_norm del repuesto correcto
export function planificar(filas, existentes, modo, alias = new Map()) {
  const porNorm = new Map()
  for (const e of existentes) {
    const prev = porNorm.get(e.codigo_norm)
    if (!prev || e.stock_gds > prev.stock_gds) porNorm.set(e.codigo_norm, e)
  }
  const buscar = (k) => k ? porNorm.get(alias.get(k) ?? k) : undefined
  const porFila = new Map(), nuevosPorNorm = new Map()
  for (const f of filas) {
    // sin código: la descripción normalizada (así la cinta aislante de la 2ª guía suma a la de la 1ª, no la pisa)
    const e = buscar(normCodigo(f.codigo)) ?? buscar(claveAlterna(f)) ?? buscar(claveCodigo(f))
    if (e) {
      // dos filas del archivo pueden caer en el mismo repuesto: se juntan (un upsert no admite la misma clave dos veces)
      const prev = porFila.get(e)
      if (prev) { prev.cantidad += f.cantidad; prev.cilindro ||= f.cilindro; prev.stock_gds = modo === 'ingreso' ? prev.antes + prev.cantidad : prev.cantidad }
      else porFila.set(e, { ...e, antes: e.stock_gds ?? 0, cantidad: f.cantidad, cilindro: f.cilindro, stock_gds: modo === 'ingreso' ? (e.stock_gds ?? 0) + f.cantidad : f.cantidad })
    } else {
      const k = claveCodigo(f)
      const prev = nuevosPorNorm.get(k)
      if (prev) { prev.cantidad += f.cantidad; prev.cilindro ||= f.cilindro; prev.stock_gds = prev.cantidad }
      else nuevosPorNorm.set(k, { sinCodigo: !f.codigo, franquicia: '', codigo: f.codigo || k, codigo_norm: k, descripcion: f.descripcion, stock_gds: f.cantidad, ubicacion: f.ubicacion || null, cantidad: f.cantidad, cilindro: f.cilindro })
    }
  }
  const actualizar = [...porFila.values()], nuevos = [...nuevosPorNorm.values()], usados = new Set(porFila.keys())
  const aCero = modo === 'reemplazo'
    ? existentes.filter(e => !usados.has(e) && e.stock_gds !== 0).map(e => ({ ...e, stock_gds: 0, antes: e.stock_gds }))
    : []
  return { actualizar, nuevos, aCero }
}

// Código corto sugerido para un repuesto sin código: 2 letras de hasta 3 palabras + el primer número
// "FARO PIRATA" → FAPI · "LUNA RECTANGULAR OSCURA N.13" → LUREOS13. Si choca con `usados`, se agrega -2, -3…
const RELLENO = new Set(['PARA', 'CON', 'DEL', 'LOS', 'LAS', 'TIPO', 'INCLUYE', 'MEDIANA', 'COMPLETO', 'COMPLETA'])
export function codigoCorto(descripcion, usados = new Set()) {
  const t = String(descripcion ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)
  const letras = t.filter(w => /^[A-Z]{3,}$/.test(w) && !RELLENO.has(w)).slice(0, 2).map(w => w.slice(0, 2)).join('')
  const num = (t.find(w => /\d/.test(w)) ?? '').replace(/\D/g, '').slice(0, 3)
  const base = (letras + num) || 'REP'
  let c = base
  for (let i = 2; usados.has(c); i++) c = `${base}-${i}`
  return c
}

// Busca en el stock por palabras (todas deben estar en código o descripción): "faro" o "pirata" → FARO PIRATA
export function buscarStock(lista, texto, max = 6) {
  const ws = String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/\s+/).filter(Boolean)
  if (!ws.length) return []
  const sin = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  return lista.filter(r => { const h = sin(r.codigo) + ' ' + sin(r.descripcion); return ws.every(w => h.includes(w)) }).slice(0, max)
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

// "Similares": repuestos con código inventado desde la descripción (creados por una guía sin código),
// seguidos de los que comparten ≥2 palabras (≥60% de la descripción más corta) → candidatos a "Unir con…".
// shortcut: comparación por palabras, no detecta sinónimos ni abreviaturas; mejorar si quedan duplicados sin listar.
export const palabras = (s) => new Set(String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length >= 3))
// palabras en común si se parecen (≥2 y ≥60% de la más corta), si no 0
const comunes = (a, b) => { const c = [...a].filter(w => b.has(w)).length; return c >= 2 && c >= 0.6 * Math.min(a.size, b.size) ? c : 0 }
export function similares(items) {
  const conFila = items.filter(f => f.fila).map(f => ({ f, w: palabras(f.descripcion) }))
  const out = new Map()
  for (const s of conFila) {
    if (normCodigo(s.f.codigo).toUpperCase() !== normCodigo(s.f.descripcion).toUpperCase()) continue
    const pares = conFila.filter(o => o.f.key !== s.f.key && comunes(s.w, o.w))
    if (!pares.length) continue
    out.set(s.f.key, s.f)
    for (const o of pares) out.set(o.f.key, o.f)
  }
  return [...out.values()]
}

// Aviso de posible duplicado: los repuestos de `indice` (de indexar) que se parecen a `desc`, más parecidos primero
export const indexar = (lista) => lista.map(r => ({ r, w: palabras(r.descripcion) }))
export function parecidos(indice, desc, max = 3) {
  const w = palabras(desc)
  if (w.size < 2) return []
  return indice.map(x => ({ r: x.r, c: comunes(w, x.w) })).filter(x => x.c)
    .sort((a, b) => b.c - a.c).slice(0, max).map(x => x.r)
}
