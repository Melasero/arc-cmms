// Clasifica las OT por lo que de verdad pasó (síntoma + trabajo hecho), no por el código del título:
// "4012 PERDIDA DE POTENCIA" y "ANOMALIA EN RENDIMIENTO DE MOTOR" se usan para casi todo lo de motor.
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ')

export const REGLAS = {
  faros: (t) => /\b(faros?|focos?|neblineros?|luz|luces)\b/.test(t),
  camara: (t) => /\bcamaras?\b/.test(t.replace(/camaras? (de |del )?(llanta|freno|aire|neumatico)s?/g, '')),
  abs: (t) => /\babs\b|aro dentado|rueda (dentada|sensora)/.test(t),
  potencia: (t) => /(perdida|falta|baja) de (potencia|fuerza)|motor sin fuerza|\bturbo|intercooler|radiador|catalizador|exceso de humo|temperatura de(l)? motor|presion de combustible|inyector/.test(t)
    || (/recalent/.test(t) && !/rueda|freno|tambor/.test(t))
    || (/filtros? (de |del )?(aire|admision)/.test(t) && !/acondicionado|cabina/.test(t)),
  llantas: (t) => /\bllantas?\b|\bneumaticos?\b/.test(t),
  suspension: (t) => /\bmuelles?\b|\babrazaderas? de muelle|\bamortiguador|\btemplador|\bbarra (estabilizadora|tensora)|\bgrillete/.test(t),
  estructura: (t) => /\bfisura/.test(t),
}

export function textoOT(o) {
  const titulo = norm(o.titulo)
  return [/^\d{4}\b/.test(titulo) ? '' : titulo, norm(o.descripcion).split('|')[0], norm(o.trabajos_realizados)]
    .map((s) => s.split(/observaciones/)[0].replace(/anomalia en rendimiento de motor/g, ''))
    .join(' . ')
}

export const familiasDe = (o) => { const t = textoOT(o); return Object.keys(REGLAS).filter((f) => REGLAS[f](t)) }

// "sensor abs p6", "rueda 6", "posicion 3 y 6" → [6] / [3, 6]. Los volquetes tienen 6 ruedas con sensor.
export function posicionesDe(texto) {
  const out = new Set()
  for (const m of texto.matchAll(/\b(?:p|pos|posicion|posiciones|rueda|ruedas)\.? ?[#(]?0?([1-6])\b((?: ?(?:,|y|-) ?(?:p|pos)?\.? ?0?[1-6]\b)*)/g)) {
    out.add(Number(m[1]))
    for (const n of m[2].matchAll(/[1-6]/g)) out.add(Number(n[0]))
  }
  return [...out].sort()
}

const dia = (ts) => new Date(ts).toLocaleDateString('sv')
const dif = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
export const VENTANA = 14 // días: si vuelve antes, la reparación anterior no fue definitiva

// Eventos únicos por equipo + familia + posición + día. Una OT que toca 2 familias cuenta en las dos.
export function eventosFalla(ordenes, desde, activos) {
  const vistos = new Map()
  for (const o of ordenes) {
    const cod = o.equipo?.codigo
    if (!activos.has(cod) || !['correctivo', 'emergencia'].includes(o.tipo) || o.estado === 'cancelada') continue
    const ts = o.fecha_inicio ?? o.fecha_apertura
    if (!ts || dia(ts) < desde) continue
    const t = textoOT(o)
    for (const familia of Object.keys(REGLAS)) {
      if (!REGLAS[familia](t)) continue
      // En una OT con varios trabajos solo vale la posición de la frase que habla de ABS
      const pos = familia === 'abs' ? posicionesDe(t.split(/;|\/| \. |,(?! ?[p\d])/).filter(REGLAS.abs).join(' ; ')) : []
      for (const p of pos.length ? pos : [null]) {
        const k = [cod, familia, p, dia(ts)].join('|')
        const texto = (o.trabajos_realizados || o.descripcion || '').trim()
        const prev = vistos.get(k)
        if (!prev) vistos.set(k, { equipo: cod, familia, pos: p, fecha: dia(ts), texto })
        else if (texto && !prev.texto.includes(texto)) prev.texto += ` · ${texto}`
      }
    }
  }
  return [...vistos.values()].sort((a, b) => a.fecha.localeCompare(b.fecha))
}

// Agrupa por equipo + familia + posición y cuenta cuántas veces volvió dentro de la ventana.
export function reincidencias(eventos) {
  const g = new Map()
  for (const e of eventos) {
    const k = `${e.equipo}|${e.familia}|${e.pos ?? ''}`
    if (!g.has(k)) g.set(k, { key: k, equipo: e.equipo, familia: e.familia, pos: e.pos, fechas: [], textos: [], repite: 0 })
    const x = g.get(k)
    if (x.fechas.length && dif(x.fechas.at(-1), e.fecha) <= VENTANA) x.repite++
    x.fechas.push(e.fecha); x.textos.push(e.texto)
  }
  return [...g.values()].map((x) => ({ ...x, veces: x.fechas.length, ultima: x.fechas.at(-1) }))
    .sort((a, b) => b.repite - a.repite || b.veces - a.veces || b.ultima.localeCompare(a.ultima))
}
