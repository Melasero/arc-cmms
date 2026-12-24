import { esLlanta, normCodigo, plano } from './repuestos.js'
import { codigoDe, numsEquipo } from './contraste.js'
import { esKitDe } from './kitsPM.js'
export { esLlanta, plano, TIPOS_LLANTA } from './repuestos.js'

// Pestaña Pedidos: qué falta pedir y qué está en camino, por área. Cálculo puro, solo lectura.
// cat = categoría con la que sale en la SOLPED cuando el pedido no es de un equipo
export const AREAS = [
  { k: 'volquetes', nombre: 'Volquetes', cat: 'REPUESTO VOLQUETES' },
  { k: 'amarilla', nombre: 'Línea amarilla', cat: 'REPUESTOS LINEA AMARILLA' },
  { k: 'camionetas', nombre: 'Camionetas', cat: 'REPUESTOS CAMIONETA' },
  { k: 'pm', nombre: 'Mantenimiento PM', cat: 'MANTENIMIENTO PROGRAMADO' },
  { k: 'llanteria', nombre: 'Llantería', cat: 'LLANTERIA' },
  { k: 'consumibles', nombre: 'Consumibles', cat: 'CONSUMIBLE' },
  { k: 'lubricantes', nombre: 'Lubricantes', cat: 'LUBRICANTE' },
  { k: 'herramientas', nombre: 'Herramientas', cat: 'HERRAMIENTA PARA TALLER' },
  { k: 'epp', nombre: 'EPP y uniformes', cat: 'EPP' },
  { k: 'seguridad', nombre: 'Seguridad', cat: 'SEGURIDAD' },
  { k: 'admin', nombre: 'Oficina y bienestar', cat: 'ADMINISTRACION' },
  { k: 'otros', nombre: 'Sin clasificar', cat: '' },
]

// La categoría la escribe una persona ("REPUESTO VOVLO", "EPP´S"): se reconoce por partes. El orden importa.
const POR_CATEGORIA = [
  ['pm', /PROGRAMADO/], ['llanteria', /LLANT|NEUMATIC/], ['herramientas', /HERRAMIENTA/], ['epp', /EPP|UNIFORME/], ['seguridad', /SEGURIDAD/],
  ['lubricantes', /LUBRIC|GRASA|ACEITE|LIQUIDO/], ['consumibles', /CONSUMIBLE/], ['camionetas', /CAMIONETA/], ['amarilla', /AMARILLA/],
  ['volquetes', /VOLQUETE|VOLVO|VOVLO/], ['admin', /ADMINISTRA|BIENESTAR|OFICINA|COSTOS|RESIDENCIA|FORMATERIA|PRESTAMO/],
]
// Sin categoría (texto libre del taller, código nunca pedido): por la descripción
const POR_TEXTO = [
  ['seguridad', /\bCONOS?\b|EXTINTOR|SENALIZ|LETRERO|CINTA (DE )?PELIGRO/],
  ['epp', /GUANTE|\bLENTES?\b|CASCO|RESPIRADOR|OVEROL|CHALECO|ZAPATO|\bBOTAS?\b|TAPON(ES)? AUDIT|BARBIQUEJO|ARNES/],
  ['llanteria', /^\W*(\d+ JUEGOS? DE )?(LLANTA|NEUMATICO)S?\b|CAMARAS? DE LLANTA|GUARDA ?CAMARA|^PARCHE |VIPAL|PITON DE LLANTA|CACHETES? DE NEUMATIC/],
  ['herramientas', /\bGATAS?\b|BARRETILLA|CARRETILLA|SACA ?FILTRO|GRASERA|TECLE|\bLLAVE (MIXTA|DE IMPACTO|INGLESA|FRANCESA)|DESARMADOR|ALICATE|TALADRO|AMOLADORA|MULTIMETRO|^LIMAS? /],
  ['lubricantes', /^\W*(\S+ - )?(ACEITE|GRASA|REFRIGERANTE|LIQUIDO DE FRENO|HIDROLINA|ATF|UREA|ADBLUE)\b/],
  ['consumibles', /\bFOCO\b|OXIGENO|ACETILENO|BORNE DE BATERIA|HOJA DE SIERRA|\bCABLE (AUTOMOTRIZ|VULCANIZADO)|TRAPO|WAYPE|CINTILLO|CINTA AISLANTE|SOLDADURA|ELECTRODO|SILICONA|LIMPIA ?CONTACTO|AFLOJATODO|\bDISCO DE (CORTE|DESBASTE)|PLANCHAS? DE ACERO|ESCOBILLAS? DE ACERO/],
  ['volquetes', /TOLVA|COMPUERTA|BALLESTA|\bF(H|M|MX) ?\d*\b/],
]
const buscar = (reglas, t) => reglas.find(([, re]) => re.test(t))?.[0]

// lineas: Map n° de equipo → 'blanca' | 'amarilla'
const deEquipo = (t, lineas) => {
  for (const n of numsEquipo(t)) { const l = lineas.get(n); if (l) return l === 'amarilla' ? 'amarilla' : 'volquetes' }
}
export const areaDe = ({ categoria, descripcion }, lineas = new Map()) => {
  const c = plano(categoria)
  return buscar(POR_CATEGORIA, c) ?? deEquipo(c, lineas) ?? buscar(POR_TEXTO, plano(descripcion)) ?? 'otros'
}
// Muchos repuestos repiten su código al inicio de la descripción ("24931032 SERVO", "KNORR22223805" → "22223805 FILTRO")
const sinCodigo = (cod, desc) => { const [w, ...resto] = desc.trim().split(/[\s-]+/); return w.length > 4 && resto.length && cod.endsWith(w) ? desc.trim().slice(w.length).replace(/^[\s-]+/, '') : desc }
export const lineasDe = (equipos) => new Map(equipos.flatMap((e) => [...numsEquipo(e.codigo)].map((n) => [n, e.linea])))

// Código → área con la que se pidió la última vez (los repuestos del almacén no traen área propia)
export function areasPorCodigo(solpeds, vigente, lineas) {
  const m = new Map()
  for (const s of [...solpeds].sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? ''))) for (const it of s.items) {
    const a = it.cod && areaDe(it, lineas)
    if (a && a !== 'otros') m.set(vigente(it.cod), a)
  }
  return m
}

// demandas: [{ id, origen, codigo?, desc, n, u?, area, urgente?, eq?, nota, porAprobar?, ps? }] en orden de prioridad (la primera da el área).
// Une todo lo que pide el mismo código vigente en UNA fila: el stock, el mínimo y lo que está en tránsito se descuentan una sola vez.
// El consumo de 45 días (ALMACEN) ya incluye lo que gastan PM y backlogs: se toma el mayor, no la suma.
// Una SOLPED con más de 60 días sin llegar NO se descuenta (taparía una falta real): la fila sale avisando que la confirmen (viejas).
export function consolidar(demandas, { stockDe, pend }, hoy) {
  const g = new Map()
  for (const d of demandas) {
    const cn = normCodigo(d.codigo), s = cn ? stockDe(d.codigo) : null, k = s ? s.cod : `x${d.id}`
    const r = g.get(k) ?? { k, s, cod: s ? s.codigo : '', desc: sinCodigo(s?.codigo ?? '', s?.descripcion || d.desc || ''), u: d.u || 'UND', area: d.area, uso: 0, consumo: 0, porAprobar: 0, ps: s ? pend.get(s.cod) ?? [] : d.ps ?? [], dem: [] }
    if (d.origen === 'ALMACEN') r.consumo += d.n
    else if (d.porAprobar) r.porAprobar += d.n
    else r.uso += d.n
    r.dem.push(d)
    g.set(k, r)
  }
  return [...g.values()].map(({ s, uso, consumo, porAprobar, ...r }) => {
    const firme = Math.max(uso, consumo), minimo = s?.minimo ?? 0, stock = s ? s.stock : null
    const viejas = r.ps.filter((p) => tramoDe(diasDe(p.fecha, hoy)) === 3), tr = r.ps.reduce((a, p) => a + (viejas.includes(p) ? 0 : p.falta), 0)
    // sin necesidad firme pero bajo mínimo (ALMACEN con consumo 0) también cuenta como firme
    const soloAprobar = !firme && r.dem.every((d) => d.porAprobar)
    const necesita = Math.round(((soloAprobar ? porAprobar : firme) + minimo) * 10) / 10
    return { ...r, stock, minimo, tr, viejas, necesita, falta: Math.max(0, Math.ceil(necesita - (stock ?? 0) - tr)), soloAprobar,
      urgente: r.dem.some((d) => d.urgente), eqs: [...new Set(r.dem.flatMap((d) => (d.eq && !d.porAprobar) || (d.eq && soloAprobar) ? [d.eq] : []))] }
  }).filter((r) => r.falta > 0)
}

export const TRAMOS = [['0 a 15 días', 15], ['16 a 30', 30], ['31 a 60', 60], ['más de 60', Infinity]]
export const tramoDe = (dias) => TRAMOS.findIndex(([, max]) => (dias ?? Infinity) <= max)
const diasDe = (f, hoy) => (f ? Math.max(0, Math.round((new Date(hoy + 'T00:00:00') - new Date(String(f).slice(0, 10) + 'T00:00:00')) / 864e5)) : null)

// SOLPED emitidas con algo sin llegar, cada ítem con su área. solpeds: salida de asignar()
export function enCamino(solpeds, lineas, hoy) {
  return solpeds.flatMap((s) => {
    if (s.cerrada) return []
    const vivos = s.items.filter((it) => it.estado !== 'anulado' && it.cantidad > 0)
    const items = vivos.filter((it) => it.cantidad > it.recibido).map((it) => ({ desc: it.descripcion ?? '', cod: it.cod, cantidad: it.cantidad, recibido: it.recibido, falta: it.cantidad - it.recibido, equipo: it.equipo ?? '', area: areaDe(it, lineas) }))
    if (!items.length) return []
    const dias = diasDe(s.fecha, hoy)
    return [{ key: s.key, numero: s.numero, fecha: s.fecha, dias, tramo: tramoDe(dias), total: vivos.length, items }]
  }).sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '') || (Number(b.numero) || 0) - (Number(a.numero) || 0))
}

// Llantas en camino por tipo, para descontarlas de lo que falta pedir
// shortcut: solo SOLPED de los últimos 60 días y con la palabra que dice el tipo; si se piden con código, usar el código
export const llantasEnCamino = (camino, tipo) => camino.filter((s) => s.tramo < 3).flatMap((s) => s.items
  .filter((it) => esLlanta(it.desc, tipo))
  .map((it) => ({ numero: s.numero, fecha: s.fecha, falta: it.falta })))

// ¿Ya se pidió este tipo de llanta? estado: 'pedido' (falta llegar) | 'llego' (el último pedido llegó completo) | 'sin'
// shortcut: solo SOLPED de los últimos 60 días, igual que Pedidos; una más vieja ya no cuenta como pedido
export function pedidoLlanta(solpeds, tipo, hoy) {
  const ps = solpeds.flatMap((s) => {
    const its = s.items.filter((it) => it.estado !== 'anulado' && it.cantidad > 0 && esLlanta(it.descripcion, tipo)), dias = diasDe(s.fecha, hoy)
    if (s.cerrada || !its.length || tramoDe(dias) === 3) return []
    const suma = (f) => its.reduce((a, it) => a + f(it), 0)
    return [{ numero: s.numero, fecha: s.fecha, dias, pedido: suma((it) => it.cantidad), llego: suma((it) => Math.min(it.recibido, it.cantidad)),
      equipos: [...new Set(its.flatMap((it) => [...numsEquipo(it.equipo)]))].sort((a, b) => a - b), guias: [...new Set(its.flatMap((it) => it.guias ?? []).map((g) => g.guia).filter(Boolean))] }]
  }).sort((a, b) => b.fecha.localeCompare(a.fecha))
  const abiertos = ps.filter((p) => p.llego < p.pedido)
  return abiertos.length ? { estado: 'pedido', solpeds: abiertos } : ps.length ? { estado: 'llego', solpeds: ps.slice(0, 1) } : { estado: 'sin', solpeds: [] }
}

// ¿Cada PM que viene ya tiene sus repuestos? pms: [{ e, p, reps }] del más cercano al más lejano (reps = cartilla).
// El stock y lo que viene en SOLPED se reparten en ese orden: dos equipos no cuentan el mismo filtro.
// Cada fila dice cuánto sale del almacén (hay), con cuánto se llega a ese PM (antes) y cuánto queda después (queda),
// cuánto trae cada SOLPED (de) y cuánto falta pedir (sin). Un kit armado sirve para un solo PM.
// estado: 'listo' (kit armado o todo en almacén) | 'pedido' (lo que falta ya viene en SOLPED) | 'falta' (hay algo sin pedir)
// shortcut: cruza por código y solo SOLPED de los últimos 60 días, igual que Pedidos; un ítem pedido sin código no se reconoce
export function preparacionPM(pms, kits, { stockDe, pend }, hoy) {
  const libre = new Map() // código → lo que queda sin repartir
  const kitsLibres = new Map(kits.map((k) => [k, k.stock_gds]))
  const r1 = (n) => Math.round(n * 10) / 10
  return pms.map(({ reps, ...x }) => {
    const kit = kits.find((k) => kitsLibres.get(k) > 0 && esKitDe(k.descripcion, x.e, x.p.tipo))
    if (kit) { kitsLibres.set(kit, kitsLibres.get(kit) - 1); return { ...x, estado: 'listo', kit, filas: [], solpeds: [] } }
    const solpeds = new Map()
    const filas = reps.filter((r) => r.c).map((r) => {
      const s = stockDe(r.c)
      const l = libre.get(s.cod) ?? { stock: Math.max(0, s.stock), ps: (pend.get(s.cod) ?? []).map((x) => ({ ...x, dias: diasDe(x.fecha, hoy) })) }
      libre.set(s.cod, l)
      const antes = l.stock, hay = Math.min(r.n, antes)
      l.stock = r1(antes - hay)
      let sin = r1(r.n - hay)
      const de = []
      for (const x of l.ps) {
        const n = tramoDe(x.dias) === 3 ? 0 : Math.min(sin, x.falta)
        if (n <= 0) continue
        x.falta = r1(x.falta - n); sin = r1(sin - n); solpeds.set(x.numero, x); de.push({ numero: x.numero, n })
      }
      return { norm: s.cod, cod: s.codigo, desc: s.descripcion || r.d, n: r.n, u: r.u, stock: Math.max(0, s.stock), antes, hay, queda: l.stock, de, sin, viejas: sin > 0 ? l.ps.filter((x) => tramoDe(x.dias) === 3) : [] }
    })
    const estado = filas.some((f) => f.sin > 0) ? 'falta' : filas.some((f) => f.hay < f.n) ? 'pedido' : 'listo'
    return { ...x, estado, filas, solpeds: [...solpeds.values()] }
  })
}

// Lo pendiente si la SOLPED s = { numero, fecha, items } se guardara con estas filas (las del editor), menos lo que ya llegó de ella
export function pendCon(pend, s, filas, vigente) {
  const falta = new Map()
  const sumar = (c, n) => falta.set(c, Math.round(((falta.get(c) ?? 0) + n) * 10) / 10)
  for (const f of filas) if (codigoDe(f)) sumar(vigente(codigoDe(f)), Number(f.cantidad) || 0)
  for (const it of s.items) if (it.cod && falta.has(vigente(it.cod))) sumar(vigente(it.cod), -it.recibido)
  const out = new Map()
  for (const c of new Set([...pend.keys(), ...falta.keys()])) {
    const ps = pend.get(c) ?? [], i = ps.findIndex((p) => p.numero === s.numero), n = falta.get(c) ?? 0
    const otras = ps.filter((p) => p.numero !== s.numero)
    if (n > 0) otras.splice(i < 0 ? otras.length : i, 0, { numero: s.numero, fecha: s.fecha, falta: n })
    out.set(c, otras)
  }
  return out
}

// Agrega a las filas de una SOLPED lo que falta (filas de preparacionPM con sin > 0): si el código ya está, sube su cantidad.
// Lo nuevo va siempre al final: lo recibido a mano se guarda por posición del ítem
export function completarFilas(filas, faltan, vigente, nueva) {
  const out = filas.filter((f) => f.parte?.trim() || f.descripcion?.trim())
  for (const f of faltan) {
    const i = out.findIndex((r) => codigoDe(r) && vigente(codigoDe(r)) === f.norm)
    if (i < 0) out.push(nueva(f))
    else out[i] = { ...out[i], cantidad: String(Math.ceil((Number(out[i].cantidad) || 0) + f.sin)) }
  }
  return out
}
