// Gasto de referencia por equipo y repuesto (puro). Precio = catálogo en USD por número de parte, no factura.
import { norm } from './fallasRecurrentes.js'
import { codigoEquipo } from './programaPM.js'
import { dif, sumar } from './predictivo.js'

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
