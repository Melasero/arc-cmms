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
const guiasDeTexto = (t) => String(t ?? '').toUpperCase().match(/[A-Z]{1,2}\d{3}\s*-\s*\d+/g)?.map((g) => g.replace(/\s/g, '')) ?? []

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

// SOLPED de la app (los borradores no se han pedido: no entran)
export const solpedsApp = (rows) => rows.filter((x) => x.cabecera?.emitida !== false).map((x) => ({
  key: `a${x.id}`, fuente: 'app', numero: x.numero, fecha: x.fecha,
  items: x.filas.map((f) => ({ parte: f.parte, descripcion: f.descripcion, cantidad: Number(f.cantidad) || 0, um: f.um, equipo: f.categoria })),
}))

// Mismo N° en la app y en el Excel = la misma SOLPED: vale la del Excel (logística anota ahí lo recibido)
export const unirSolpeds = (app, excel) => {
  const enExcel = new Set(excel.map((s) => s.numero))
  return [...app.filter((s) => !enExcel.has(s.numero)), ...excel]
}

// ingresos: filas de ingresos_almacen { guia, fecha, created_at, items[{ codigo_norm, codigo, descripcion, cantidad }] }
export function lineasGuia(ingresos) {
  return ingresos.flatMap((g) => (g.items ?? []).map((l) => ({
    guia: String(g.guia ?? '').toUpperCase(), fecha: g.fecha ?? g.created_at?.slice(0, 10) ?? '', cantidad: Number(l.cantidad) || 0,
    cod: normCodigo(l.codigo_norm) || codigoDe(l), w: palabras(l.descripcion),
  }))).sort((a, b) => a.fecha.localeCompare(b.fecha))
}

// Reparte cada línea de guía UNA sola vez: primero a la SOLPED más antigua que la espera (FIFO),
// primero por código y luego por descripción. Así una guía nunca atiende dos pedidos con la misma unidad.
export function asignar(solpeds, lineas) {
  const ls = lineas.map((l) => ({ ...l, resto: l.cantidad }))
  const porGuia = new Map()
  for (const l of ls) porGuia.set(l.guia, [...(porGuia.get(l.guia) ?? []), l])
  const out = solpeds.map((s) => ({
    ...s, items: s.items.map((it) => ({
      ...it, cod: codigoDe(it), w: palabras(it.descripcion), recibido: it.recibidoExcel ?? 0, reservado: 0,
      guias: it.gr ? [{ guia: it.gr, cantidad: it.recibidoExcel ?? 0, origen: 'excel' }] : [],
    })),
  }))
  const orden = out.flatMap((s) => s.items.map((it) => ({ s, it })))
    .sort((a, b) => (a.s.fecha ?? '').localeCompare(b.s.fecha ?? '') || (Number(a.s.numero) || 0) - (Number(b.s.numero) || 0))
  const coincide = (it, l, porCod) => (porCod ? it.cod && l.cod === it.cod : parecido(it.w, l.w))

  for (const porCod of [true, false]) {
    // 1) Si la guía ya está anotada en el Excel (GR), esa línea es de ese ítem: no se le da a otra SOLPED
    for (const { it } of orden) {
      for (const g of guiasDeTexto(it.gr)) for (const l of porGuia.get(g) ?? []) {
        const c = Math.min(l.resto, it.recibidoExcel - it.reservado)
        if (c > 0 && coincide(it, l, porCod)) { l.resto -= c; it.reservado += c }
      }
    }
  }
  for (const porCod of [true, false]) {
    // 2) Lo que falta de cada SOLPED se cubre con guías cargadas en la app desde su fecha
    for (const { s, it } of orden) {
      if (it.status === 'ANULADO' || it.status === 'RECIBIDO') continue
      for (const l of ls) {
        const falta = it.cantidad - it.recibido
        if (falta <= 0) break
        if (l.resto <= 0 || l.fecha < (s.fecha ?? '') || !coincide(it, l, porCod)) continue
        const c = Math.min(l.resto, falta)
        l.resto -= c; it.recibido += c
        it.guias.push({ guia: l.guia, fecha: l.fecha, cantidad: c, origen: 'app', posible: !porCod })
      }
    }
  }
  for (const { it } of orden) {
    it.estado = it.status === 'ANULADO' ? 'anulado' : it.recibido >= it.cantidad && it.cantidad > 0 ? 'completo' : it.recibido > 0 ? 'parcial' : 'pendiente'
    it.porGuiaApp = it.guias.some((g) => g.origen === 'app')
  }
  return out
}

// stock: items del almacén { codigo_norm, descripcion, stock }. Se prepara una vez.
export const indiceStock = (stock) => ({ porNorm: new Map(stock.map((s) => [s.codigo_norm, s])), conW: stock.map((s) => ({ s, w: palabras(s.descripcion) })) })

export function conStock(items, idx) {
  return items.map((it) => {
    let st = it.cod ? idx.porNorm.get(it.cod) : null
    const stockPosible = !st
    if (!st) st = idx.conW.find((x) => parecido(it.w, x.w))?.s
    return { ...it, stock: st?.stock ?? 0, stockDe: st, stockPosible: stockPosible && !!st }
  })
}
