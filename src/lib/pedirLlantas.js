// Cuándo le toca cambio a cada equipo, qué llantas ya lo cubren y cuántas falta pedir (puro, solo lectura)
import { curva, tipoNeu } from './desgaste.js'
import { esLlanta } from './pedidos.js'
import { dia, sumar } from './predictivo.js'

const RETIRO = 8 // mm
const ALERTA = 14 // mm
const SUELTA = 5 // mm por debajo de su juego: es una llanta sola (corte, presión o mal medida), no el juego
const UTIL = { delantero: 24 - RETIRO, posterior: 34.5 - RETIRO } // mm que se gastan de nueva a retiro (nuevas: 23–25 y 33–36)
const MIN_TRAMOS = 10 // con menos comparaciones no se da fecha
// shortcut: 17 días es la entrega más lenta vista y hay pocas guías que nombran su SOLPED; medirla por tipo cuando haya 10 o más
export const ENTREGA = 17
const JUNTAR = 7 // días: lo que haya que pedir en la misma semana va en un solo pedido

// Llegaron − quedan = instaladas. null si no llegó nada o si se contó más de lo que llegó
export const cuentaLlantas = (solpeds, stock) => {
  const llego = solpeds.reduce((a, s) => a + s.llego, 0)
  return stock != null && llego > 0 && stock <= llego ? { llego, quedan: stock, instaladas: llego - stock } : null
}

// Horas que trabajaron los volquetes desde una fecha, según sus horómetros
export function horasFlota(ots, equipos, desde) {
  return equipos.filter((e) => tipoNeu(e.tipo, 1) === 'delantero' && /volquete/i.test(e.tipo ?? '')).reduce((a, e) => {
    const c = curva([...ots.filter((o) => o.equipo_id === e.id && o.fecha_cierre).map((o) => [dia(o.fecha_cierre), o.horometro_cierre]), [e.fecha_horometro?.slice(0, 10), e.horas_uso]]).filter(([f]) => f >= desde)
    return c.length > 1 ? a + c.at(-1)[1] - c[0][1] : a
  }, 0)
}

// mm/h de un tipo: lo medido (total de mm entre total de horas) o lo que dicen las compras del año; manda el que gasta más, para no quedarse parado
export function gastoLlanta({ ts, solpeds, stock, horas, tipo, desde }) {
  const xs = ts.filter((t) => t.tipo === tipo), h = xs.reduce((a, t) => a + t.horas, 0)
  const medido = h > 0 ? Math.max(0, xs.reduce((a, t) => a + t.mm, 0) / h) : 0
  const compradas = solpeds.filter((s) => (s.fecha ?? '') >= desde).flatMap((s) => s.items)
    .filter((it) => it.estado !== 'anulado' && esLlanta(it.descripcion, tipo)).reduce((a, it) => a + Math.min(it.recibido, it.cantidad), 0)
  const n = { delantero: 2, posterior: 8 }[tipo]
  const compras = n && horas > 0 ? (Math.max(0, compradas - (stock ?? 0)) * UTIL[tipo]) / (horas * n) : 0
  return { mmh: Math.max(medido, compras), medido, compras, n: xs.length }
}

// sim: simular() · hDia: (equipo) => h/día · pedido: pedidoLlanta() · mmh y n: gastoLlanta()
// → null si faltan mediciones; si no { mes: llantas que se gastan al mes, equipos: [{ codigo, fecha, faltan, de: ['almacén' | N° SOLPED] }] por fecha, sueltas, pedir: { cantidad, codigos, antes, ya, cambio } | null, luego }
export function proyectarLlantas({ sim, hDia, mmh, n, stock, pedido, tipo, hoy }) {
  if (!(mmh > 0) || n < MIN_TRAMOS || stock == null) return null
  const sueltas = [], lista = []
  let mes = 0
  for (const e of sim.equipos) {
    const f = sim.filas[e.id]
    if (!f) continue
    const pos = Array.from({ length: 10 }, (_, i) => i + 1).filter((k) => tipoNeu(e.tipo, k) === tipo).map((k) => {
      const v = [f.real[`p${k}e`], f.real[`p${k}i`]].filter((x) => x != null)
      return v.length ? { k, mm: Math.min(...v) } : null
    }).filter(Boolean).sort((a, b) => a.mm - b.mm)
    if (!pos.length) continue
    // Juego de 8: manda la tercera más gastada, así una o dos raras no piden el juego entero. Par delantero: manda la más gastada
    const ref = pos.length > 4 ? pos[2].mm : pos[0].mm, gastado = mmh * f.horas
    for (const p of pos) if (ref - p.mm >= SUELTA && p.mm - gastado <= ALERTA) sueltas.push({ codigo: e.codigo, pos: p.k, mm: p.mm })
    mes += (hDia(e) * 30.4 * mmh * pos.length) / UTIL[tipo]
    lista.push({ codigo: e.codigo, llantas: pos.length, fecha: sumar(hoy, Math.floor(Math.max(0, ref - gastado - RETIRO) / mmh / hDia(e))) })
  }
  lista.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo))
  // Primero lo que hay en almacén, después lo que viene en SOLPED (la más antigua antes)
  const libres = [{ de: 'almacén', n: stock }, ...(pedido.estado === 'pedido' ? [...pedido.solpeds].reverse().map((s) => ({ de: s.numero, n: s.pedido - s.llego })) : [])]
  const equipos = lista.map((x) => {
    let faltan = x.llantas
    const de = []
    for (const l of libres) {
      const toma = Math.min(l.n, faltan)
      if (toma > 0) { l.n -= toma; faltan -= toma; de.push(l.de) }
    }
    return { ...x, faltan, de }
  })
  const sin = equipos.filter((x) => x.faltan > 0), junto = sin.filter((x) => x.fecha <= sumar(sin[0].fecha, JUNTAR)), antes = sin[0] && sumar(sin[0].fecha, -ENTREGA)
  return {
    equipos, sueltas, mes: Math.round(mes), luego: sin[junto.length]?.fecha ?? null,
    pedir: sin.length ? { cantidad: junto.reduce((a, x) => a + x.faltan, 0), codigos: junto.map((x) => x.codigo), cambio: sin[0].fecha, antes, ya: antes <= hoy } : null,
  }
}
