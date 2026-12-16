import { normCodigo } from './repuestos.js'
import { claveAlterna, palabras } from './stockAlmacen.js'

// Contraste SOLPED ↔ guías (ingresos) ↔ stock. Solo lectura: no modifica nada.
// Código: N. parte o, si no hay, el primer token con dígitos de la descripción ("353-3478 - EMPAQUETADURA").
const codigoDe = (f) => normCodigo(f.parte ?? f.codigo) || claveAlterna(f)
// Sin código: coincidencia por palabras (marcada "posible" para que el usuario la confirme)
const parecido = (a, b) => {
  const comun = [...a].filter((w) => b.has(w)).length
  const min = Math.min(a.size, b.size)
  return min > 0 && comun >= Math.min(2, min) && comun >= 0.6 * min
}

// Agrupa las filas del Excel histórico por N° de SOLPED (sin "SIN SOLPED")
export function solpedsHistoricas(filas) {
  const m = new Map()
  for (const r of filas) {
    if (!r.numero || r.numero === 'SIN SOLPED') continue
    const s = m.get(r.numero) ?? { key: `x${r.numero}`, fuente: 'excel', numero: r.numero, fecha: r.fecha, items: [] }
    if (r.fecha && (!s.fecha || r.fecha < s.fecha)) s.fecha = r.fecha
    s.items.push({ descripcion: r.descripcion, cantidad: Number(r.cant_solicitada) || 0, um: r.um, equipo: r.equipo || r.observacion, recibidoExcel: Number(r.cant_recibida) || 0, gr: r.gr, status: r.status })
    m.set(r.numero, s)
  }
  return [...m.values()]
}

export const solpedsApp = (rows) => rows.map((x) => ({
  key: `a${x.id}`, fuente: 'app', numero: x.numero, fecha: x.fecha,
  items: x.filas.map((f) => ({ parte: f.parte, descripcion: f.descripcion, cantidad: Number(f.cantidad) || 0, um: f.um, equipo: f.categoria })),
}))

// ingresos: filas de ingresos_almacen { guia, fecha, created_at, items[{ codigo_norm, codigo, descripcion, cantidad }] }
export function lineasGuia(ingresos) {
  return ingresos.flatMap((g) => (g.items ?? []).map((l) => ({
    guia: g.guia, fecha: g.fecha ?? g.created_at?.slice(0, 10) ?? '', cantidad: Number(l.cantidad) || 0,
    cod: normCodigo(l.codigo_norm) || codigoDe(l), w: palabras(l.descripcion),
  })))
}

// stock: items del almacén { codigo_norm, descripcion, stock }. Se prepara una vez para todas las SOLPED.
export const indiceStock = (stock) => ({ porNorm: new Map(stock.map((s) => [s.codigo_norm, s])), conW: stock.map((s) => ({ s, w: palabras(s.descripcion) })) })

// idx = indiceStock(...) o null (la lista de SOLPED no necesita el stock)
export function contrastar(solped, lineas, idx) {
  const desde = solped.fecha ?? ''
  return solped.items.map((it) => {
    const cod = codigoDe(it), w = palabras(it.descripcion)
    const anulado = it.status === 'ANULADO'
    // El Excel ya dice si llegó; solo lo PENDIENTE (o lo de la app) se busca en las guías cargadas
    const buscar = !anulado && it.status !== 'RECIBIDO'
    const yaGr = String(it.gr ?? '').toUpperCase()
    const cand = !buscar ? [] : lineas.filter((l) => l.fecha >= desde && !yaGr.includes(l.guia))
    const porCod = cod ? cand.filter((l) => l.cod === cod) : []
    // la guía puede no traer el código que se pidió: entonces por palabras
    const hits = porCod.length ? porCod : cand.filter((l) => parecido(w, l.w))
    const recibido = (it.recibidoExcel ?? 0) + hits.reduce((a, l) => a + l.cantidad, 0)
    const guias = [...(it.gr ? [it.gr] : []), ...new Set(hits.map((l) => `${l.guia} (${l.fecha.split('-').reverse().join('/')})`))]
    let st = cod && idx ? idx.porNorm.get(cod) : null
    let stockPosible = false
    if (!st && idx) {
      const p = idx.conW.find((x) => parecido(w, x.w))
      if (p) { st = p.s; stockPosible = true }
    }
    const estado = anulado ? 'anulado' : recibido >= it.cantidad && it.cantidad > 0 ? 'completo' : recibido > 0 ? 'parcial' : 'pendiente'
    return { ...it, cod, recibido, guias, posible: !porCod.length && hits.length > 0, stock: st?.stock ?? 0, stockDe: st, stockPosible, estado }
  })
}
