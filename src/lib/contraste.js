import { normCodigo, tipoLlanta } from './repuestos.js'
import { claveAlterna, palabras } from './stockAlmacen.js'

// Contraste SOLPED ↔ guías (ingresos) ↔ stock. Solo lectura: no modifica nada.
// Código: N. parte o, si no hay, el primer token con dígitos de la descripción ("353-3478 - EMPAQUETADURA").
export const codigoDe = (f) => normCodigo(f.parte ?? f.codigo) || claveAlterna(f)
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
    s.items.push({ descripcion: r.descripcion, cantidad: Number(r.cant_solicitada) || 0, um: r.um, equipo: r.equipo || r.observacion, categoria: r.categoria, recibidoExcel: Number(r.cant_recibida) || 0, gr: r.gr, status: r.status })
    m.set(r.numero, s)
  }
  return [...m.values()]
}

// SOLPED de la app (los borradores no se han pedido: no entran)
export const solpedsApp = (rows) => rows.filter((x) => x.cabecera?.emitida !== false).map((x) => ({
  key: `a${x.id}`, fuente: 'app', numero: x.numero, fecha: x.fecha,
  items: x.filas.map((f) => ({ parte: f.parte, descripcion: f.descripcion, cantidad: Number(f.cantidad) || 0, um: f.um, equipo: f.categoria, categoria: f.categoria })),
}))

// Mismo N° en la app y en el Excel = la misma SOLPED: vale la del Excel (logística anota ahí lo recibido)
export const unirSolpeds = (app, excel) => {
  const enExcel = new Set(excel.map((s) => s.numero))
  return [...app.filter((s) => !enExcel.has(s.numero)), ...excel]
}

// ingresos: filas de ingresos_almacen { guia, fecha, created_at, archivo, items[{ codigo_norm, codigo, descripcion, cantidad }] }
export function lineasGuia(ingresos) {
  return ingresos.flatMap((g) => (g.items ?? []).map((l) => ({
    guia: String(g.guia ?? '').toUpperCase(), fecha: g.fecha ?? g.created_at?.slice(0, 10) ?? '', cantidad: Number(l.cantidad) || 0,
    cod: normCodigo(l.codigo_norm) || codigoDe(l), w: palabras(l.descripcion), ll: tipoLlanta(l.descripcion),
    solped: /SOLPED\D{0,4}(\d+)/i.exec(g.archivo ?? '')?.[1], // "T001-7296 ENVIO ANDAYCHAGUA SOLPED 365.pdf"
  }))).sort((a, b) => a.fecha.localeCompare(b.fecha))
}

// Reparte cada línea de guía UNA sola vez: primero a la SOLPED que nombra el archivo de la guía, luego a la más antigua que la espera (FIFO),
// primero por código y luego por descripción. Así una guía nunca atiende dos pedidos con la misma unidad.
// control: filas de solped_control { numero, cerrada, manual: { "<n° ítem>": { cantidad, guia, fecha } } }
export function asignar(solpeds, lineas, control = []) {
  const ctl = new Map(control.map((c) => [String(c.numero), c]))
  const ls = lineas.map((l) => ({ ...l, resto: l.cantidad }))
  const porGuia = new Map()
  for (const l of ls) porGuia.set(l.guia, [...(porGuia.get(l.guia) ?? []), l])
  const out = solpeds.map((s) => {
    const c = ctl.get(String(s.numero))
    return {
      ...s, cerrada: !!c?.cerrada, cerradaAt: c?.cerrada_at, items: s.items.map((it, i) => {
        // shortcut: lo manual se guarda por posición del ítem; si la SOLPED cambia de orden, revisar
        const m = c?.manual?.[i]
        const man = Number(m?.cantidad) || 0
        return {
          ...it, cod: codigoDe(it), w: palabras(it.descripcion), ll: tipoLlanta(it.descripcion), recibido: (it.recibidoExcel ?? 0) + man, reservado: 0, manual: m ?? null,
          guias: [...(it.gr ? [{ guia: it.gr, cantidad: it.recibidoExcel ?? 0, origen: 'excel' }] : []),
            ...(m ? [{ guia: m.guia || '', fecha: m.fecha || '', cantidad: man, origen: 'manual' }] : [])],
        }
      }),
    }
  })
  const orden = out.flatMap((s) => s.items.map((it) => ({ s, it })))
    .sort((a, b) => (a.s.fecha ?? '').localeCompare(b.s.fecha ?? '') || (Number(a.s.numero) || 0) - (Number(b.s.numero) || 0))
  // Llantas: manda el tipo, no las palabras (una posterior no atiende un pedido de delanteras)
  const coincide = (it, l, porCod) => (porCod ? it.cod && l.cod === it.cod : it.ll && l.ll ? it.ll === l.ll : parecido(it.w, l.w))

  for (const porCod of [true, false]) {
    // 1) Si la guía ya está anotada en el Excel (GR), esa línea es de ese ítem: no se le da a otra SOLPED
    for (const { it } of orden) {
      for (const g of guiasDeTexto(it.gr)) for (const l of porGuia.get(g) ?? []) {
        const c = Math.min(l.resto, it.recibidoExcel - it.reservado)
        if (c > 0 && coincide(it, l, porCod)) { l.resto -= c; it.reservado += c }
      }
    }
  }
  for (const [porCod, suya] of [[true, true], [false, true], [true, false], [false, false]]) {
    // 2) Lo que falta de cada SOLPED se cubre con guías cargadas en la app desde su fecha
    for (const { s, it } of orden) {
      if (it.status === 'ANULADO' || it.status === 'RECIBIDO') continue
      for (const l of ls) {
        const falta = it.cantidad - it.recibido
        if (falta <= 0) break
        if (l.resto <= 0 || (suya && l.solped !== String(s.numero)) || l.fecha < (s.fecha ?? '') || !coincide(it, l, porCod)) continue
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

// ── Seguimiento de repuestos de backlog (solo lectura) ─────────────────
// "ARC-019", "ARC-19", "ARC-06 / ARC-07" → números de equipo {19} / {6, 7}
export const numsEquipo = (t) => new Set((String(t ?? '').toUpperCase().match(/ARC\s*-?\s*\d+/g) ?? []).map((x) => Number(x.replace(/\D/g, ''))))
const menosDias = (f, d) => { const x = new Date(f + 'T00:00:00'); x.setDate(x.getDate() - d); return x.toLocaleDateString('sv-SE') }
export const DISPONIBLE = new Set(['llego', 'parcial', 'almacen'])

// reps: [{ id, codigo, descripcion, equipo: 'ARC-019', fecha }] (equipo y fecha del backlog) · solpeds: salida de asignar()
// stock: Map codigo_norm → stock · salidas: filas de salidas_almacen
// Busca el ítem de SOLPED del mismo equipo y mismo N. parte (o descripción → posible) pedido desde la fecha del backlog,
// y si almacén ya le dio salida a ese código para ese equipo. Devuelve Map id → seguimiento.
// vigente: resuelve alias (código viejo → nuevo) para que la SOLPED con el código nuevo cuente para el backlog con el viejo
export function seguimiento(reps, solpeds, stock, salidas, vigente = (c) => c) {
  const V = (c) => (c ? vigente(c) : c)
  const its = solpeds.flatMap((s) => s.items.filter((it) => it.estado !== 'anulado').map((it) => ({ s, it, eq: numsEquipo(it.equipo), cod: V(it.cod) })))
    .sort((a, b) => (a.s.fecha ?? '').localeCompare(b.s.fecha ?? ''))
  const sal = salidas.flatMap((v) => (v.items ?? []).map((l) => ({
    vale: v.vale, fecha: v.fecha ?? v.created_at?.slice(0, 10) ?? '', cod: V(normCodigo(l.codigo_norm)),
    cantidad: (Number(l.despachado) || 0) - (Number(l.devuelto) || 0), eq: numsEquipo(l.equipo),
  })))
  return new Map(reps.map((r) => {
    const eq = [...numsEquipo(r.equipo)][0]
    const cod = V(codigoDe(r)), w = palabras(r.descripcion)
    // shortcut: acepta SOLPED hasta 15 días antes del backlog (a veces se registra después de pedir); ajustar si hay cruces falsos
    const desde = r.fecha ? menosDias(r.fecha, 15) : ''
    const entregas = cod ? sal.filter((x) => x.cod === cod && x.eq.has(eq) && x.fecha >= (r.fecha ?? '') && x.cantidad > 0) : []
    const cand = its.filter((x) => x.eq.has(eq) && (x.s.fecha ?? '') >= desde)
    let m = cod ? cand.find((x) => x.cod === cod) : null
    const posible = !m
    if (!m) m = cand.find((x) => parecido(w, x.it.w))
    const st = cod ? stock.get(cod) ?? 0 : 0
    const e = m?.it.estado
    const estado = entregas.length ? 'entregado' : e === 'completo' ? 'llego' : e === 'parcial' ? 'parcial' : m ? 'pedido' : st > 0 ? 'almacen' : 'sin'
    return [r.id, { estado, solped: m && { numero: m.s.numero, fecha: m.s.fecha, fuente: m.s.fuente }, it: m?.it, posible: !!m && posible, stock: st, entregas }]
  }))
}
