// Gasto de referencia por equipo y repuesto (puro). Precio = catálogo en USD por número de parte, no factura.
import { norm } from './fallasRecurrentes.js'
import { codigoEquipo } from './programaPM.js'
import { dif, sumar } from './predictivo.js'
import { normCodigo, plano, tipoLlanta } from './repuestos.js'

export const parte = (t) => String(t ?? '').match(/(?<!\d)\d{7,8}(?!\d)/)?.[0].replace(/^0+/, '') ?? null
// Un mismo número puede venir de dos proveedores: queda el precio mayor
export const preciosDe = (gds) => gds.reduce((m, g) => m.set(g.codigo_norm, Math.max(m.get(g.codigo_norm) ?? 0, Number(g.precio_usd) || 0)), new Map())
const nombre = (d) => String(d ?? '').replace(/(?<!\d)\d{7,8}(?!\d)/, '').replace(/^[^A-Za-zÁÉÍÓÚÑ]+/, '').trim()

// Lo recibido por SOLPED para los equipos activos: { monto, lineas, conPrecio, equipos: [[codigo, monto]], repuestos }
export function gasto(solped, precios, activos, desde) {
  const eqs = new Map(), reps = new Map()
  let monto = 0, lineas = 0, conPrecio = 0
  for (const x of solped) {
    const eq = codigoEquipo(x.equipo), cant = Number(x.cant_recibida)
    if (!(x.fecha >= desde) || !(cant > 0) || !activos.has(eq)) continue
    lineas++
    const n = parte(x.descripcion), precio = precios.get(n)
    if (!precio) continue
    conPrecio++
    const v = precio * cant, r = reps.get(n) ?? { n, desc: nombre(x.descripcion), precio, cant: 0, monto: 0, porEquipo: {} }
    monto += v; r.cant += cant; r.monto += v
    r.porEquipo[eq] = (r.porEquipo[eq] ?? 0) + cant
    reps.set(n, r); eqs.set(eq, (eqs.get(eq) ?? 0) + v)
  }
  const orden = (l) => l.sort((a, b) => b[1] - a[1])
  return { monto, lineas, conPrecio, equipos: orden([...eqs]), repuestos: [...reps.values()].map((r) => ({ ...r, equipos: orden(Object.entries(r.porEquipo)) })).sort((a, b) => b.monto - a.monto) }
}

// Pedidos sin llegar que el almacén ya cubre: hay stock para lo pedido y para lo que se usó en los últimos 90 días
export function yaHayStock(solped, items, precios, hoy) {
  const stock = new Map(), uso = new Map(), pend = new Map()
  for (const i of items) { const n = parte(i.codigo_norm); if (n) stock.set(n, (stock.get(n) ?? 0) + (Number(i.stock) || 0)) }
  for (const x of solped) {
    const n = parte(x.descripcion), rec = Number(x.cant_recibida) || 0, falta = (Number(x.cant_solicitada) || 0) - rec
    if (!n || !x.fecha) continue
    if (rec > 0 && x.fecha >= sumar(hoy, -90)) uso.set(n, (uso.get(n) ?? 0) + rec)
    if (x.status !== 'PENDIENTE' || falta <= 0 || dif(x.fecha, hoy) > 90) continue
    const p = pend.get(n) ?? { n, desc: nombre(x.descripcion), falta: 0, solpeds: [] }
    p.falta += falta
    if (!p.solpeds.includes(x.numero)) p.solpeds.push(x.numero)
    pend.set(n, p)
  }
  return [...pend.values()].map((p) => ({ ...p, stock: stock.get(p.n) ?? 0, monto: (precios.get(p.n) ?? 0) * p.falta }))
    .filter((p) => p.stock >= p.falta + (uso.get(p.n) ?? 0)).sort((a, b) => b.monto - a.monto)
}

// Qué hacer para gastar menos en los repuestos caros que se repiten
const AHORRO = [
  [/servo|caja (de )?direccion/, 'Cambiar aceite y filtro de dirección y lavar el depósito junto con el servo: uno nuevo con aceite sucio vuelve a fallar'],
  [/turbo/, 'Antes de montarlo revisar línea de aceite, filtro de aire y fugas de admisión; dejar enfriar en ralentí antes de apagar'],
  [/porta freno|freno|zapata|tambor|matraca/, 'Regular todo el eje en cada engrase y medir fajas: cambiar la faja a tiempo salva tambor y porta freno'],
  [/barra de reaccion|bocina|resorte|muelle|amortiguador/, 'Torquear en cada PM y medir juego: suelta, la barra gasta bocinas, muelles y soportes'],
  [/cardan|cruceta|semieje/, 'Engrasar crucetas en cada parada y medir juego: la cruceta se cambia antes de dañar el cardán'],
  [/soporte/, 'Cambiar el juego completo, no uno solo, y torquear en el siguiente engrase'],
  [/embrague/, 'Regular recorrido y probar patinamiento en cada PM; no sostener el volquete en subida con el embrague'],
  [/culatin|compresor|valvula|secador/, 'Cambiar el filtro secador a tiempo y buscar fugas: el aceite y la humedad malogran compresor y válvulas'],
  [/enfriador|radiador|termostato/, 'Usar solo refrigerante, nunca agua de mina, y lavar por fuera cada semana'],
  [/mangueta|rodaje|cojinete|esparrago/, 'Medir juego en cada PM y torquear a las 24 h del montaje'],
  [/bateria|alternador|arrancador|faro|sensor|camara|cable/, 'Medir carga, masas y conectores antes de pedir otro igual'],
]
export const ahorro = (desc) => AHORRO.find(([re]) => re.test(norm(desc)))?.[1] ?? 'Revisar por qué se repite antes de volver a pedirlo'

// --- Costo estimado de pedidos (Pedidos). Solo analítica: nunca toca stock ---

// Aceites, grasas y refrigerantes: se cuentan en galones y el catálogo pone precio por envase (1L, balde, 208L), muchas veces sin decir cuál
export function esFluido(cod, desc) {
  const t = plano(desc)
  if (/^\W*(BALDE (DE )?)?(CAMBIAR )?(ACEITE|GRASA|REFRIGERANTE)\b/.test(t)) return true
  if (/\b(FILT\w*|ELEMENTO|BOMBA|SENSOR|ENFRIADOR|TAPA|TAPON|MANGUERA|TUBO|TUBERIA|RADIADOR|SELLO|RETEN|EMPAQUE|JUNTA|VALVULA|TANQUE|DEPOSITO|VARILLA|MEDIDOR|INDICADOR|SWITCH|BULBO|KIT|SEPARADOR|FOCO|FARO|LAMPARA|LUZ|BOMBILLA|LED|PERNO|TUERCA|NIPLE|CONECTOR|ACOPLE|ABRAZADERA|COOLER)\b/.test(t)) return false
  return /(?<!\d)(\d{1,2} ?W ?-? ?\d{2,3}|(0|5|10|15|20|25|75|80)W)(?![0-9A-Z])|\bSAE ?\d{2}\b|\b(ATF|TDTO)\b|DELVA[CX]/.test(t)
    || /^AC(MO\d|THD\d|TS\d|H\d|\d{2}W)/.test(normCodigo(cod).toUpperCase())
}
// Grado con W sin guion ("15W-40" → "15W40"), del nombre o del código
const gradoW = (t) => { const m = plano(t).match(/(?<!\d)(\d{1,2}) ?W(?: ?-? ?(\d{2,3}))?(?!\d)/); return m && `${m[1]}W${m[2] ?? ''}` }
const claveAceite = (cod, desc) => { const g = gradoW(desc) || gradoW(cod); return g ? `ACEITE:${g}` : null }

// Clave con la que se guarda un precio escrito a mano: llantas por tipo, fluidos con grado W por grado, lo demás por código
export function clavePrecio(cod, desc) {
  const t = tipoLlanta(desc)
  if (t) return `LLANTA:${t}`
  return (esFluido(cod, desc) && claveAceite(cod, desc)) || normCodigo(cod).toUpperCase() || parte(desc)
}

// Familia de un FILTRO (solo filtros se estiman por parecido); accesorios, kits, respiradores y secadores quedan fuera
export function familiaFiltro(desc) {
  const t = plano(desc).replace(/^\W*(\S*\d\S*[\s-]+)?/, '')
  if (t.length > 60) return null // filas del catálogo mal importadas
  if (!/^((FUEL|OIL|AIR|PRIMARY|SAFETY|CABIN|HYDRAULIC) )?FILTER\b|^(PRE[ -]?)?(FILTROS?|FILT)\b|^ELEMENTO? (DE )?FILTR|^WATER SEPARATOR|^SEPARADOR (DE )?(AGUA|COMBUSTIBLE)/.test(t)) return null
  if (/PORTA|\bBASE\b|\bTAPA\b|CABEZAL|CUERPO|HOUSIN|\bHEAD\b|\bKIT\b|\bPACK\b|SELLO|SEAL|EMPAQUE|GASKET|RESPIRA|BREATHER|\b3M\b|PARTICUL|SECADOR|CEBADOR|COMPRESOR|TANQUE/.test(t)) return null
  if (/CABINA|\bCABIN\b|ACONDICIONAD|\bACOND\b|\bA\/C\b|POLEN/.test(t)) return 'cabina'
  if (/HIDRAUL|HYDRAUL|\bHYD\b|TRANSMIS|\bTRANS\b|RETORNO|DIRECCION/.test(t)) return 'hidraulico'
  if (/COMBUS|\bFUEL\b|PETROLEO|GASOLINA|DIESEL|SEPARAD|SEPARAT/.test(t)) return 'combustible'
  if (/\bAIRE?\b/.test(t)) return 'aire'
  return /ACEITE|\bOIL\b|\bLUBE\b/.test(t) ? 'aceite' : null
}

// pares [grupo, precio] → Map grupo → mediana (con 5 muestras o más)
function medianas(pares) {
  const g = new Map()
  for (const [k, p] of pares) if (k && p > 0) g.set(k, [...(g.get(k) ?? []), p])
  return new Map([...g].filter(([, l]) => l.length >= 5).map(([k, l]) => {
    l.sort((a, b) => a - b)
    const m = l.length >> 1
    return [k, l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2]
  }))
}
// Filas del catálogo { descripcion, precio_usd } → Map familia de filtro → mediana
export const medianasFiltros = (filas) => medianas(filas.map((f) => [familiaFiltro(f.descripcion), Number(f.precio_usd)]))

// Galones que dice traer el envase; null si no lo dice o pasa de 60 L (cilindros: la unidad del precio es ambigua)
function galonesDe(desc) {
  // fuera el grado ("15W40 GL" no son 40 galones) y la norma API GL-5
  const t = plano(desc).replace(/\d{1,2} ?W ?-? ?\d{0,3}/g, ' ').replace(/\bGL-?[1-6]\b/g, ' ')
  const gal = t.match(/(?:(\d+(?:\.\d+)?) ?|\b)(?:GALONES|GALON|GLNS|GLN|GAL|GL|GI)\b/)
  const lit = !gal && t.match(/(\d+(?:\.\d+)?) ?(?:LITROS|LITRO|LTS|LT|L)\b/)
  const n = gal ? Number(gal[1] ?? 1) : lit ? lit[1] / 3.785 : 0
  return n > 0 && n * 3.785 <= 60 ? n : null
}
// US$ por galón, mediana por grado → Map 'ACEITE:15W40' → precio
export const medianasAceite = (filas) => medianas(filas.map((f) => {
  const n = /^\W*(BALDE (DE )?)?ACEITE\b/.test(plano(f.descripcion)) && galonesDe(f.descripcion)
  return [n && claveAceite('', f.descripcion), Number(f.precio_usd) / n]
}))

// propios: clavePrecio → US$; catalogo: código en mayúsculas → US$; parecidos: familia de filtro o 'ACEITE:grado' → mediana
// Un fluido solo vale lo escrito a mano o la mediana por galón: nunca el precio de catálogo tal cual
export function hacerPrecioDe({ propios, catalogo, parecidos }) {
  return (cod, desc) => {
    const propio = propios.get(clavePrecio(cod, desc))
    if (propio > 0) return { precio: propio, de: 'propio' }
    const fluido = esFluido(cod, desc)
    const cat = !fluido && (catalogo.get(normCodigo(cod).toUpperCase()) || catalogo.get(parte(desc)))
    if (cat > 0) return { precio: cat, de: 'catalogo' }
    const med = parecidos?.get(fluido ? claveAceite(cod, desc) : familiaFiltro(desc))
    return med > 0 ? { precio: med, de: 'parecido' } : null
  }
}

// filas: [{ cod, desc, n, u? }]. Uno por clave: sin = repuestos sin precio que sí tienen dónde guardarlo; corregir = los estimados o escritos a mano, con su precio de ahora
export function costear(filas, precioDe) {
  let total = 0, conPrecio = 0, parecidos = 0
  const sin = new Map(), corregir = new Map()
  for (const { cod, desc, n, u } of filas) {
    const p = precioDe(cod, desc)
    if (p) { total += p.precio * (Number(n) || 0); conPrecio++; if (p.de === 'parecido') parecidos++ }
    const lista = !p ? sin : p.de !== 'catalogo' && corregir, clave = lista && clavePrecio(cod, desc)
    if (clave && !lista.has(clave)) lista.set(clave, { clave, cod, desc, u, ahora: p })
  }
  return { total, conPrecio, parecidos, sin: [...sin.values()], corregir: [...corregir.values()] }
}

// "≈ US$ X (N de M con precio)": M = filas sumadas
export const totalTxt = (c, m) => (c.conPrecio ? `≈ ${usdAprox(c.total)}${c.conPrecio < m ? ` (${c.conPrecio} de ${m} con precio)` : ''}` : 'sin precio')
export const usdAprox = (n) => `US$ ${Number(n).toLocaleString('en-US', n > 0 && n < 10 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`
