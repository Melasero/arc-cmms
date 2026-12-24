// Calibración de motor y cambio de componentes por horas (puro). Se programan solo dentro de los PM que ya tocan.
import { norm } from './fallasRecurrentes.js'
import { dia, dif, sumar } from './predictivo.js'

// Horas de trabajo por día de cada equipo, medidas entre su primer y su último PM: { equipo_id: h/día }
export function usoDiario(pmHechos) {
  const g = {}
  for (const o of pmHechos) if (o.horometro_cierre != null && o.fecha_cierre) (g[o.equipo_id] ??= []).push([dia(o.fecha_cierre), Number(o.horometro_cierre)])
  const out = {}
  for (const [id, l] of Object.entries(g)) {
    l.sort((a, b) => a[0].localeCompare(b[0]))
    const [f0, h0] = l[0], [f1, h1] = l.at(-1), d = dif(f0, f1), v = (h1 - h0) / d
    if (d >= 30 && v > 2 && v <= 24) out[id] = v
  }
  return out
}

export const CALIBRA = 4000 // h entre calibraciones de motor (criterio del taller)
// "Calibrado" también se escribe de la barra sensible, el sensor de carga y el APM: aquí solo cuentan motor y válvulas
export const esCalibracion = (t) => /(calibr|regul)\w* (de |del |las |los |la |el )*(motor|valvulas? ?(de |del )?(motor|admision|escape)?)(?! (de|del) )\b/.test(t) && !/apm|barra sensible|sensor de carga/.test(t)
// maquinas: [{ codigo, horas, hDia }] → última calibración y horas que faltan (null = nunca registrada, vencida)
export function calibraciones(ordenes, maquinas, hoy) {
  const ult = new Map()
  for (const o of ordenes) {
    const ts = o.fecha_cierre
    if (!ts || o.estado !== 'cerrada' || !esCalibracion(norm([o.titulo, o.descripcion, o.trabajos_realizados].join(' | ')))) continue
    const c = o.equipo?.codigo, f = dia(ts)
    if (!(ult.get(c)?.fecha > f)) ult.set(c, { fecha: f, h: o.horometro_cierre })
  }
  return maquinas.filter((m) => m.horas != null).map((m) => {
    const u = ult.get(m.codigo)
    const h = u ? u.h ?? Math.round(m.horas - dif(u.fecha, hoy) * m.hDia) : null
    return { codigo: m.codigo, horas: m.horas, ultima: u?.fecha ?? null, faltan: u ? h + CALIBRA - m.horas : null }
  }).sort((a, b) => (a.faltan ?? -1e9) - (b.faltan ?? -1e9) || b.horas - a.horas)
}

// Último cambio de cadenas escrito en una OT, con las horas trabajadas desde entonces: { fecha, h } o null
export function cambioCadenas(ordenes, maquina, hoy) {
  const f = ordenes.filter((o) => o.equipo?.codigo === maquina.codigo && /cambi(o|a|aron) (de |las? |\d+ )*cadenas?/.test(norm(o.trabajos_realizados)))
    .map((o) => dia(o.fecha_inicio ?? o.fecha_apertura)).sort().at(-1)
  return f ? { fecha: f, h: Math.round(dif(f, hoy) * maquina.hDia) } : null
}

// Qué cuenta como cambio: s = SOLPED recibida para el equipo · o = "se cambió …" en una OT ("cambiar" es intención, no cuenta)
const K = (nombre, prueba, s, o = s) => ({ nombre, prueba, s, o: new RegExp(`(cambi|reemplaz|instal)(o|a|aron) (de |del |el |la |un |una |\\d+ )*(${o.source})`) })
export const CAMBIOS = {
  compresor: K('Compresor de aire (culatín)', 'Carbón en la línea de descarga y tiempo de carga', /culatin|compresora? de aire(?! acond)/),
  turbo: K('Turbo', 'Juego del eje y presión de admisión', /^\W*turbo/, /turbo\b/),
  direccion: K('Servo o caja de dirección', 'Juego, dureza y limaduras en el aceite', /(caja|servo) (de |de la )?direccion/),
  alternador: K('Alternador', 'Voltaje de carga y ruido de rodajes', /alternador(?! de camioneta)(?<!(faja|correa|tensor).{0,12}alternador)/, /alternador/),
  arrancador: K('Arrancador', 'Caída de voltaje al arrancar', /^\W*arrancador/, /arrancador/),
  baterias: K('Baterías', 'Prueba de carga', /^\W*baterias?\b(?! duracell)/, /baterias?\b/),
  embrague: K('Kit de embrague', 'Desgaste y patinamiento', /(disco|plato|kit) (de )?embrague/),
  radiador: K('Radiador', 'Prueba de presión y fugas', /^\W*radiador\b/, /radiador/),
}
export const DESDE_CAMBIOS = '2026-01-01' // antes, muchas SOLPED no dicen el equipo
const MIN_CAMBIOS = 3 // con menos no se calcula vida
export const codigoEquipo = (e) => { const n = String(e ?? '').match(/^ARC-?0*(\d+)$/i)?.[1]; return n ? `ARC-${n.padStart(3, '0')}` : null }

// Vida aproximada = horas trabajadas por los volquetes ÷ cambios registrados.
// volquetes: [{ codigo, activo, hDia, hasta }] (hasta = último día trabajado si está fuera de servicio)
// shortcut: cuenta lo recibido por SOLPED y lo escrito en OT; con fecha y horómetro de instalación por componente, usar eso
export function cambiosPorHoras(solped, ordenes, volquetes, hoy) {
  const vs = new Map(volquetes.map((v) => [v.codigo, v]))
  const horas = volquetes.reduce((s, v) => s + Math.max(0, dif(DESDE_CAMBIOS, v.activo ? hoy : v.hasta ?? DESDE_CAMBIOS)) * v.hDia, 0)
  const ot = ordenes.filter((o) => ['correctivo', 'emergencia', 'predictivo'].includes(o.tipo) && o.estado !== 'cancelada').map((o) => [o.equipo?.codigo, dia(o.fecha_inicio ?? o.fecha_apertura), norm(o.trabajos_realizados)])
  const sp = solped.filter((x) => Number(x.cant_recibida) > 0).map((x) => [codigoEquipo(x.equipo), x.fecha, norm(x.descripcion).replace(/^[\d\s-]+/, '')])
  return Object.entries(CAMBIOS).map(([id, C]) => {
    const porEq = new Map()
    for (const [l, re] of [[sp, C.s], [ot, C.o]]) for (const [c, f, t] of l) if (f >= DESDE_CAMBIOS && vs.has(c) && re.test(t)) porEq.set(c, [...(porEq.get(c) ?? []), f])
    let n = 0
    const ultimo = {}
    for (const [c, fs] of porEq) {
      fs.sort()
      // Pedido y montaje a menos de 45 días son el mismo cambio
      fs.forEach((f, i) => { if (!i || dif(fs[i - 1], f) > 45) n++ })
      ultimo[c] = fs.at(-1)
    }
    const vida = n >= MIN_CAMBIOS ? Math.max(500, Math.round(horas / n / 500) * 500) : null
    const equipos = volquetes.filter((v) => v.activo).map((v) => {
      const h = Math.round(dif(ultimo[v.codigo] ?? DESDE_CAMBIOS, hoy) * v.hDia)
      return { codigo: v.codigo, ultimo: ultimo[v.codigo] ?? null, h, uso: vida ? h / vida : 0 }
    }).sort((a, b) => b.uso - a.uso || a.codigo.localeCompare(b.codigo))
    return { id, nombre: C.nombre, prueba: C.prueba, n, vida, equipos }
  })
}

// Reparte en los próximos PM: un solo trabajo mayor por PM, máximo CAL_SEMANA calibraciones cada 7 días y nunca 2 el mismo día.
// maquinas: [{ codigo, pms: [{ fecha, tipo }] }]
export const CAL_SEMANA = 3
export function programar(maquinas, cals, cambios, hoy, dias = 90) {
  const cupos = maquinas.flatMap((m) => m.pms.map((p) => ({ ...p, equipo: m.codigo, trabajo: null }))).sort((a, b) => a.fecha.localeCompare(b.fecha))
  for (const c of cals.filter((x) => x.faltan == null || x.faltan <= 300)) {
    const puestas = cupos.filter((x) => x.trabajo?.cal)
    const p = cupos.find((x) => x.equipo === c.codigo && !puestas.some((y) => y.fecha === x.fecha) && puestas.filter((y) => Math.abs(dif(x.fecha, y.fecha)) < 7).length < CAL_SEMANA)
    if (p) p.trabajo = { cal: true, texto: 'Calibración de motor' }
  }
  const cola = cambios.filter((c) => c.vida).flatMap((c) => c.equipos.filter((e) => e.uso >= 0.8).map((e) => ({ ...e, comp: c }))).sort((a, b) => b.uso - a.uso)
  for (const e of cola) {
    const p = cupos.find((x) => x.equipo === e.codigo && !x.trabajo)
    if (p) p.trabajo = { texto: `${e.uso >= 1 ? 'Cambiar o probar' : 'Probar'}: ${e.comp.nombre}`, detalle: e.comp.prueba }
  }
  return cupos.filter((x) => x.trabajo && x.fecha <= sumar(hoy, dias))
}
