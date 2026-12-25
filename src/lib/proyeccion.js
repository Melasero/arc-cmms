// Proyección de repuestos de PM: qué preventivos vienen, cuándo, y qué repuesto se acaba primero. Puro, solo lectura.
import { cartillaDe } from '../data/cartillasPM'
import { horasDia, intervaloPM, tipoPM } from '../hooks/useMantenimiento'
import { costear } from './costos.js'
import { dif, sumar } from './predictivo'

export const HORIZONTE = 90 // días que se miran hacia adelante
export const CUBRE = 30 // días de PM que cubre cada pedido desde el primero que no alcanza: así no se compra de golpe lo de tres meses
// Días de SOLPED a almacén. shortcut: es la entrega más lenta de solo 4 medibles (0, 2, 4 y 17 días); con más guías que citen su SOLPED, medirlo
export const ENTREGA_DIAS = 17

// Fecha estimada de un PM con las h/día del equipo; desde/hasta = el mismo ± que usa su línea.
// Un equipo parado no suma horas: se cuenta como si volviera hoy, o sea "no antes de". Una fecha ya pasada se cuenta hoy.
export function fechasPM(e, horasRest, hDia, hoy) {
  const parado = e.estado !== 'operativo', base = !parado && e.fecha_horometro ? String(e.fecha_horometro).slice(0, 10) : hoy, H = horasDia(e.linea)
  const f = (hd) => { const d = sumar(base, Math.ceil(Math.max(0, horasRest) / hd)); return d < hoy ? hoy : d }
  return { prom: f(hDia), desde: f(hDia * H.max / H.prom), hasta: f(hDia * H.min / H.prom), parado }
}

// prox = conProximoPM(...) → [{ e, p, reps, k, fecha, parado }] por fecha. k = 0 es el próximo PM y siempre sale; los demás, hasta el horizonte.
// Un equipo parado (taller o inoperativo) solo aparta los repuestos de su próximo PM: no se le proyectan más.
export function proyectarPM(prox, hDia, hoy, dias = HORIZONTE) {
  const fin = sumar(hoy, dias)
  return prox.filter((x) => x.p).flatMap(({ e, p }) => {
    const iv = intervaloPM(e.linea), v = hDia(e), { prom, parado } = fechasPM(e, p.horasRest, v, hoy), out = []
    for (let k = 0, fecha = prom; k === 0 || (!parado && fecha <= fin); fecha = sumar(prom, Math.ceil(++k * iv / v))) {
      const nextNum = p.nextNum + k, nextHoras = p.nextHoras + k * iv, tipo = tipoPM(nextNum, nextHoras, e.linea, e.codigo)
      const reps = cartillaDe(e, tipo)?.repuestos
      if (reps) out.push({ e, p: { tipo, nextNum, nextHoras, horasRest: p.horasRest + k * iv }, reps, k, fecha, parado })
    }
    return out
  }).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.p.horasRest - b.p.horasRest)
}

// lista = preparacionPM(proyectarPM(...)): el stock y las SOLPED ya vienen repartidos por fecha.
// → { pedir: lo que no alcanza, del más urgente al menos (pedir = para CUBRE días, total = para todo el horizonte); vienen: cuántos se acaban pero ya están cubiertos con SOLPED }
export function loQueSeAcaba(lista, hoy, dias = HORIZONTE) {
  const fin = sumar(hoy, dias), g = new Map()
  for (const y of lista) if (y.fecha <= fin) for (const f of y.filas) {
    const r = g.get(f.norm) ?? { norm: f.norm, cod: f.cod, desc: f.desc, u: f.u, stock: f.stock, acaba: null, falta: null, sin: 0, total: 0, viene: new Map(), viejas: f.viejas, pms: [] }
    if (f.queda <= 0 && f.antes > 0) r.acaba = y
    if (f.sin > 0) {
      r.falta ??= y; r.total += f.sin; r.viejas = f.viejas
      if (y.fecha <= sumar(r.falta.fecha, CUBRE)) { r.sin += f.sin; r.pms.push(y) }
    }
    for (const d of f.de) r.viene.set(d.numero, (r.viene.get(d.numero) ?? 0) + d.n)
    g.set(f.norm, r)
  }
  const todos = [...g.values()], entero = (n) => Math.ceil(Math.round(n * 10) / 10)
  return {
    pedir: todos.filter((r) => r.falta).map((r) => {
      const antes = sumar(r.falta.fecha, -ENTREGA_DIAS)
      return { ...r, viene: [...r.viene], pedir: entero(r.sin), total: entero(r.total), antes, atraso: Math.max(0, dif(antes, hoy)) }
    }).sort((a, b) => a.antes.localeCompare(b.antes) || b.pms.length - a.pms.length),
    vienen: todos.filter((r) => !r.falta && r.viene.size).length,
  }
}

// Costo de lo que CONSUMEN los PM (cartilla entera, haya o no stock), no de lo que falta comprar.
// pms = proyectarPM(...) (un parado ya trae solo su próximo PM) · item = repuesto de cartilla → { cod, desc, n }
export function costoPM(pms, precioDe, hoy, item = (r) => ({ cod: r.c, desc: r.d, n: r.n })) {
  const hasta = (dias) => pms.filter((y) => y.fecha <= sumar(hoy, dias))
  const suma = (l) => ({ pms: l.length, ...costear(l.flatMap((y) => y.reps.map(item)), precioDe) })
  return { mes: suma(hasta(30)), todo: suma(hasta(HORIZONTE)), lista: hasta(HORIZONTE).map((y) => ({ ...y, costo: suma([y]) })) }
}
