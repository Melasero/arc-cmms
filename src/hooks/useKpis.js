import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

export const DM_META = 88
const H = 3600000
const FALLA = new Set(['correctivo', 'emergencia'])
const NO_OPERATIVO = new Set(['fuera_servicio', 'en_mantenimiento', 'inoperativo'])
const ABIERTAS = new Set(['abierta', 'en_proceso', 'pendiente'])

// PostgREST devuelve máx. 1000 filas por request: paginar hasta traer todo
export async function fetchAll(buildQuery) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await buildQuery().range(from, from + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) return out
  }
}

export const mesActual = (n = new Date()) => {
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`
}

// Horas cubiertas por la unión de intervalos [ini, fin] (ms) recortados a la ventana
// Nº de fallas = paradas por correctivo: intervalos que se cruzan o tocan cuentan como una sola (iniciada en [vIni, vFin))
export function contarFallas(intervalos, vIni, vFin) {
  let n = 0, finActual = -Infinity
  for (const [a, b] of [...intervalos].sort((p, q) => p[0] - q[0])) {
    if (a > finActual && a >= vIni && a < vFin) n++
    finActual = Math.max(finActual, b)
  }
  return n
}

export function horasUnion(intervalos, vIni, vFin) {
  const clip = []
  for (const [a0, b0] of intervalos) {
    const a = Math.max(a0, vIni), b = Math.min(b0, vFin)
    if (b > a) clip.push([a, b])
  }
  clip.sort((x, y) => x[0] - y[0])
  let total = 0, cur = null
  for (const [a, b] of clip) {
    if (cur && a <= cur[1]) cur[1] = Math.max(cur[1], b)
    else { if (cur) total += cur[1] - cur[0]; cur = [a, b] }
  }
  if (cur) total += cur[1] - cur[0]
  return total / H
}

export async function fetchDatos() {
  const [ordenes, equipos] = await Promise.all([
    fetchAll(() => supabase
      .from('ordenes_trabajo')
      .select('id,numero,equipo_id,tipo,estado,titulo,sistema,fecha_apertura,fecha_inicio,fecha_cierre,horas_trabajo,aplica_dm')
      .order('fecha_apertura', { ascending: false })
      .order('id')),
    fetchAll(() => supabase.from('equipos').select('id,codigo,nombre,tipo,linea,estado,inoperativo_desde').order('codigo')),
  ])
  return { ordenes, equipos }
}

const r1 = (x) => Math.round(x * 10) / 10
const fechaOT = (o) => o.fecha_inicio ?? o.fecha_apertura
// horas reales de la OT: el intervalo inicio→cierre manda (horas_trabajo puede venir corrupto del Excel)
const horasOT = (o) => (o.fecha_inicio && o.fecha_cierre ? Math.max(0, (new Date(o.fecha_cierre) - new Date(o.fecha_inicio)) / H) : o.horas_trabajo)

export function calcularKpis({ ordenes, equipos }, mes) {
  const now = Date.now()
  const [y, m] = mes.split('-').map(Number)
  const ini = new Date(y, m - 1, 1).getTime()
  const fin = Math.min(new Date(y, m, 1).getTime(), now)
  const horasCal = Math.max(0, (fin - ini) / H)
  const enPeriodo = (o) => { const t = +new Date(fechaOT(o)); return t >= ini && t < fin }
  const eqById = Object.fromEntries(equipos.map(e => [e.id, e]))

  // Intervalos de parada por equipo: toda intervención con inicio (abierta → hasta ahora) + inoperatividad
  const g = Object.fromEntries(equipos.map(e => [e.id, { paradas: [], fallas: [] }]))
  for (const o of ordenes) {
    const x = g[o.equipo_id]
    if (!x || o.estado === 'cancelada' || !o.fecha_inicio || o.aplica_dm === false) continue
    const a = +new Date(o.fecha_inicio)
    const b = o.fecha_cierre ? +new Date(o.fecha_cierre) : (ABIERTAS.has(o.estado) ? now : a)
    x.paradas.push([a, b])
    const e = eqById[o.equipo_id]
    // trabajos dentro de una parada larga (equipo fuera de servicio) son parte de esa misma parada, no fallas nuevas
    const enParadaLarga = NO_OPERATIVO.has(e.estado) && e.inoperativo_desde && a >= +new Date(e.inoperativo_desde)
    if (FALLA.has(o.tipo) && !enParadaLarga) {
      x.fallas.push([a, b])
    }
  }
  for (const e of equipos) {
    if (NO_OPERATIVO.has(e.estado)) {
      g[e.id].paradas.push([e.inoperativo_desde ? +new Date(e.inoperativo_desde) : ini, now])
    }
  }

  const equiposKpi = equipos.map(e => {
    const x = g[e.id]
    const inop = horasUnion(x.paradas, ini, fin)
    const op = Math.max(0, horasCal - inop)
    const hCorr = horasUnion(x.fallas, ini, fin)
    const nFallas = contarFallas(x.fallas, ini, fin)
    const dm = horasCal > 0 ? (op / horasCal) * 100 : 100
    return {
      equipo_id: e.id, equipo: e.codigo, nombre: e.nombre, linea: e.linea, tipo: e.tipo,
      estado: e.estado, inoperativo_desde: e.inoperativo_desde,
      dm_pct: r1(dm), cumple_meta: dm >= DM_META,
      horas_inop: r1(inop), horas_op: r1(op), horas_corr: r1(hCorr),
      fallas: nFallas,
      mtbf: nFallas ? r1(op / nFallas) : null,
      mttr: nFallas ? r1(hCorr / nFallas) : null,
    }
  }).sort((a, b) => a.dm_pct - b.dm_pct)

  const sum = (k) => equiposKpi.reduce((s, e) => s + e[k], 0)
  const tOp = sum('horas_op'), tInop = sum('horas_inop'), tCorr = sum('horas_corr'), tFallas = sum('fallas')
  const n = equipos.length
  const inoperativos = equipos.filter(e => NO_OPERATIVO.has(e.estado))
  const otsPeriodo = ordenes.filter(o => o.estado !== 'cancelada' && fechaOT(o) && enPeriodo(o))

  const globales = {
    dm_global: tOp + tInop > 0 ? r1(tOp / (tOp + tInop) * 100) : 100,
    dm_meta: DM_META,
    mtbf_global: tFallas ? r1(tOp / tFallas) : null,
    mttr_global: tFallas ? r1(tCorr / tFallas) : null,
    total_fallas: tFallas,
    horas_inop: r1(tInop),
    total_equipos: n,
    operativos: n - inoperativos.length,
    fuera_servicio: inoperativos.length,
    disponibilidad_flota: n ? Math.round((n - inoperativos.length) / n * 100) : 100,
    intervenciones: otsPeriodo.length,
    backlog: ordenes.filter(o => ABIERTAS.has(o.estado)).length,
    cumplen_meta: equiposKpi.filter(e => e.cumple_meta).length,
  }

  // Serie diaria: DM de flota del día + intervenciones por tipo
  const tendencia = []
  for (let d = new Date(ini); +d < fin; d.setDate(d.getDate() + 1)) {
    const a = +d, b = Math.min(+new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), fin)
    const inopDia = equipos.reduce((s, e) => s + horasUnion(g[e.id].paradas, a, b), 0)
    const cap = n * (b - a) / H
    tendencia.push({ dia: String(d.getDate()).padStart(2, '0'), dm_pct: cap ? r1((1 - inopDia / cap) * 100) : 100,
      preventivo: 0, correctivo: 0, inspeccion: 0, otros: 0, _a: a, _b: b })
  }
  for (const o of otsPeriodo) {
    const t = +new Date(fechaOT(o))
    const slot = tendencia.find(s => t >= s._a && t < s._b)
    if (!slot) continue
    const k = o.tipo === 'emergencia' ? 'correctivo' : (o.tipo in slot ? o.tipo : 'otros')
    slot[k]++
  }

  // Pareto por sistema (fallas del período)
  const porSistema = {}
  for (const o of otsPeriodo) {
    if (!FALLA.has(o.tipo)) continue
    const k = o.sistema || 'SIN SISTEMA'
    porSistema[k] ??= { sistema: k, fallas: 0, horas: 0 }
    porSistema[k].fallas++
    porSistema[k].horas += horasOT(o) ?? 0
  }
  const sistemas = Object.values(porSistema).map(s => ({ ...s, horas: r1(s.horas) })).sort((a, b) => b.fallas - a.fallas)

  const fila = (o) => ({
    id: o.id, numero: o.numero, equipo: eqById[o.equipo_id]?.codigo ?? '—', tipo: o.tipo, estado: o.estado,
    sistema: o.sistema, titulo: o.titulo, fecha: fechaOT(o),
    horas: horasOT(o) != null ? r1(horasOT(o)) : null,
  })
  const intervenciones = [...otsPeriodo].sort((a, b) => new Date(fechaOT(b)) - new Date(fechaOT(a))).slice(0, 15).map(fila)
  const backlog = ordenes.filter(o => ABIERTAS.has(o.estado)).map(fila)

  return {
    globales, equipos: equiposKpi, intervenciones, backlog, sistemas,
    tendencia: tendencia.map(({ _a, _b, ...s }) => s),
    inoperativos: inoperativos.map(e => ({
      equipo: e.codigo, nombre: e.nombre, estado: e.estado, desde: e.inoperativo_desde,
      dias: e.inoperativo_desde ? Math.floor((now - new Date(e.inoperativo_desde)) / 86400000) : null,
    })),
    periodo: { mes, ini: new Date(ini).toISOString(), fin: new Date(fin).toISOString(), horas: r1(horasCal) },
  }
}

export function useKpis(mes = mesActual()) {
  const q = useQuery({ queryKey: ['kpis'], queryFn: fetchDatos, staleTime: 1000 * 60 * 2, retry: 1 })
  const res = useMemo(() => (q.data ? calcularKpis(q.data, mes) : null), [q.data, mes])
  const meses = useMemo(() => {
    const s = new Set([mesActual()])
    for (const o of q.data?.ordenes ?? []) { const f = fechaOT(o); if (f) s.add(mesActual(new Date(f))) }
    return [...s].sort().reverse()
  }, [q.data])
  return {
    globales: res?.globales ?? {}, equipos: res?.equipos ?? [], intervenciones: res?.intervenciones ?? [],
    backlog: res?.backlog ?? [], sistemas: res?.sistemas ?? [], tendencia: res?.tendencia ?? [],
    inoperativos: res?.inoperativos ?? [], periodo: res?.periodo ?? {}, meses,
    isLoading: q.isLoading, error: q.error,
  }
}
