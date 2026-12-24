// Simulado de cocada a la fecha: última medición − desgaste por hora × horas trabajadas desde entonces (puro, solo lectura)
import { dia } from './predictivo.js'

const DIA = 864e5
const dif = (a, b) => (Date.parse(b) - Date.parse(a)) / DIA
export const CAMBIO = 5 // mm: si la cocada sube esto o más entre mediciones, fue cambio de llanta
const H_MIN = 40 // h mínimas entre mediciones: con menos, el error de medir pesa más que el desgaste
const PESO = 2 // la llanta pesa n/(n+2): con 2 tramos propios vale la mitad, el resto lo pone la flota

export const mediana = (a) => {
  if (!a.length) return null
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// Lecturas de horómetro de un equipo sin las mal tipeadas: la cadena más larga que sube y no pasa de 24 h por día
export function curva(puntos) {
  const ps = [...new Map(puntos.filter(([f, h]) => f && Number(h) > 0).map(([f, h]) => [`${f}|${Number(h)}`, [f, Number(h)]])).values()]
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1])
  const largo = ps.map(() => 1), prev = ps.map(() => -1)
  let fin = -1
  ps.forEach(([f, h], i) => {
    for (let j = 0; j < i; j++) {
      const d = dif(ps[j][0], f), dh = h - ps[j][1]
      if (d > 0 && dh >= 0 && dh <= 24 * (d + 1) && largo[j] + 1 >= largo[i]) { largo[i] = largo[j] + 1; prev[i] = j }
    }
    if (fin < 0 || largo[i] >= largo[fin]) fin = i
  })
  const out = []
  for (let i = fin; i >= 0; i = prev[i]) out.unshift(ps[i])
  return out
}

// Horas por día del equipo según sus lecturas de los últimos ~45 días
export function ritmo(c) {
  const fin = c.at(-1)
  const ini = c.find(([f]) => dif(f, fin?.[0]) <= 45 && dif(f, fin[0]) >= 7) ?? c.at(-2)
  return ini && dif(ini[0], fin[0]) >= 1 ? (fin[1] - ini[1]) / dif(ini[0], fin[0]) : null
}

// Horómetro en una fecha: entre dos lecturas se reparte parejo; fuera de ellas se sigue al ritmo del equipo
export function horometroEn(c, fecha) {
  if (!c.length) return null
  const i = c.findIndex(([f]) => f >= fecha)
  if (i >= 0 && c[i][0] === fecha) return c[i][1]
  if (i > 0) { const [f0, h0] = c[i - 1], [f1, h1] = c[i]; return h0 + ((h1 - h0) * dif(f0, fecha)) / dif(f0, f1) }
  const r = ritmo(c), [f, h] = i === 0 ? c[0] : c.at(-1)
  return r == null ? null : h + r * dif(f, fecha)
}

// Mediciones de un equipo, una por día (la última guardada ese día) y en orden
export const porFecha = (filas) => [...new Map([...filas].sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.created_at).localeCompare(String(b.created_at))).map((r) => [r.fecha, r])).values()]

const minDe = (r, n) => { const v = [r[`p${n}e`], r[`p${n}i`]].filter((x) => x != null); return v.length ? Math.min(...v) : null }

// Tramos entre mediciones seguidas de la misma llanta: { equipo, n, tipo, horas, mm, tasa (mm/h), desde, fecha }
// Las subidas chicas (error de medir) se dejan: quitarlas inflaría el desgaste
export function tramos(historial, curvas, tipoDe) {
  const out = [], g = {}
  for (const r of historial) (g[r.equipo_id] ??= []).push(r)
  for (const [id, filas] of Object.entries(g)) {
    const c = curvas[id], ms = porFecha(filas)
    if (!c?.length) continue
    for (let n = 1; n <= 10; n++) {
      const tipo = tipoDe(id, n)
      if (!tipo) continue
      let prev = null
      for (const r of ms) {
        const mm = minDe(r, n)
        if (mm == null) continue
        const h = horometroEn(c, r.fecha)
        if (prev && prev.mm - mm > -CAMBIO && h - prev.h >= H_MIN) out.push({ equipo: id, n, tipo, horas: h - prev.h, mm: prev.mm - mm, tasa: (prev.mm - mm) / (h - prev.h), desde: prev.fecha, fecha: r.fecha })
        else if (prev && prev.mm - mm <= -CAMBIO) for (let k = out.length - 1; k >= 0; k--) if (out[k].equipo === id && out[k].n === n) out[k].anterior = true // era de la llanta que salió
        prev = { mm, h, fecha: r.fecha }
      }
    }
  }
  return out
}

// Desgaste por hora de una llanta: mediana de la flota corregida con la mediana propia, que pesa más con cada medición
export function tasaDe(ts, equipo, n, tipo) {
  const flota = mediana(ts.filter((t) => t.tipo === tipo).map((t) => t.tasa))
  if (flota == null) return null
  const suyos = ts.filter((t) => t.equipo === equipo && t.n === n && !t.anterior).map((t) => t.tasa)
  const w = suyos.length / (suyos.length + PESO)
  return { mmh: Math.max(0, flota * (1 - w) + (mediana(suyos) ?? 0) * w), propios: suyos.length }
}

const N_SIMPLE = { motoniveladora: 6, minicargador: 4 } // una llanta por lado; el resto son volquetes de 10
export const tipoNeu = (tipo, n) => { const t = tipo?.toLowerCase().replace(/\s/g, ''); return N_SIMPLE[t] ? (n <= N_SIMPLE[t] ? t : null) : n < 3 ? 'delantero' : 'posterior' }

// Hasta qué día trabajó: hoy, o el día en que paró. Fuera de servicio o sin horómetro no se simula
const hastaCuando = (e, hoy) => {
  if (e.estado === 'fuera_servicio' || e.horas_uso == null || !e.fecha_horometro) return null
  if (e.estado === 'operativo') return hoy
  const lectura = e.fecha_horometro.slice(0, 10), paro = e.inoperativo_desde ? dia(e.inoperativo_desde) : lectura
  return paro > lectura ? paro : lectura
}

const suma = (a, k) => a.reduce((s, x) => s + x[k], 0)
// mm/h medido de un grupo de tramos (null si no hay desgaste que medir)
const medido = (xs) => (suma(xs, 'mm') > 0 ? suma(xs, 'mm') / suma(xs, 'horas') : null)

// Ideal: el ritmo que ya logra el mejor cuarto de la flota. Con menos de 3 equipos medidos no hay con qué comparar
function idealDe(xs) {
  const eqs = [...new Set(xs.map((t) => t.equipo))].map((id) => ({ equipo: id, mmh: medido(xs.filter((t) => t.equipo === id)) })).filter((x) => x.mmh)
  return eqs.length < 3 ? null : eqs.sort((a, b) => a.mmh - b.mmh)[Math.floor((eqs.length - 1) / 4)]
}

// historial: neu_cocada completo · ots: PM cerrados con horometro_cierre
// → { filas: { equipo_id: { hMed, hHoy, horas, hasta, real, mm: { p1e..p10i } } }, tasas: { tipo: { mmh, n, error, ideal } } } y la base para desgastePeriodo
export function simular(historial, equipos, ots, hoy) {
  const eq = Object.fromEntries(equipos.map((e) => [e.id, e])), curvas = {}
  for (const e of equipos) {
    curvas[e.id] = curva([
      ...ots.filter((o) => o.equipo_id === e.id && o.fecha_cierre).map((o) => [dia(o.fecha_cierre), o.horometro_cierre]),
      ...historial.filter((r) => r.equipo_id === e.id).map((r) => [r.fecha, r.horometro]),
      [e.fecha_horometro?.slice(0, 10), e.horas_uso],
    ])
  }
  const ts = tramos(historial, curvas, (id, n) => (eq[id] ? tipoNeu(eq[id].tipo, n) : null))
  const tasas = {}
  for (const tipo of new Set(ts.map((t) => t.tipo))) {
    const xs = ts.filter((t) => t.tipo === tipo), mmh = Math.max(0, mediana(xs.map((t) => t.tasa)))
    tasas[tipo] = { mmh, n: xs.length, error: mediana(xs.map((t) => Math.abs(t.mm - mmh * t.horas))), ideal: mmh > 0 ? idealDe(xs) : null }
  }
  const filas = {}
  for (const e of equipos) {
    const r = porFecha(historial.filter((x) => x.equipo_id === e.id)).at(-1), hasta = hastaCuando(e, hoy)
    if (!r || !hasta) continue
    const hMed = horometroEn(curvas[e.id], r.fecha), hHoy = horometroEn(curvas[e.id], hasta)
    if (hMed == null || hHoy == null) continue
    const horas = Math.max(0, hHoy - hMed), mm = {}
    let simuladas = 0
    for (let n = 1; n <= 10; n++) {
      const tipo = tipoNeu(e.tipo, n), t = tipo && tasaDe(ts, e.id, n, tipo)
      if (!t) continue
      simuladas++
      for (const k of [`p${n}e`, `p${n}i`]) if (r[k] != null) mm[k] = Math.max(0, Math.round((r[k] - t.mmh * horas) * 10) / 10)
    }
    if (simuladas) filas[e.id] = { hMed, hHoy, horas, hasta, real: r, mm }
  }
  return { filas, tasas, ts, curvas, equipos }
}

// Desgaste entre dos fechas. sim: lo que devuelve simular()
// → [{ equipo, codigo, tipo, dias, horas, mmh, medido, llantas: [{ n, mmh, medido }] }] · mmh = estimado, medido = solo mediciones dentro del periodo (mm/h)
export function desgastePeriodo({ ts, curvas, equipos }, desde, hasta) {
  const dias = dif(desde, hasta), out = []
  if (!(dias > 0)) return out
  for (const e of equipos) {
    const fin = hastaCuando(e, hasta), c = curvas[e.id]
    if (!fin) continue
    const h0 = horometroEn(c, desde), h1 = horometroEn(c, fin < hasta ? fin : hasta)
    if (h0 == null || h1 == null) continue
    const g = {}
    for (let n = 1; n <= 10; n++) {
      const tipo = tipoNeu(e.tipo, n), t = tipo && tasaDe(ts, e.id, n, tipo)
      if (t && ts.some((x) => x.equipo === e.id)) (g[tipo] ??= []).push({ n, mmh: t.mmh, medido: medido(ts.filter((x) => x.equipo === e.id && x.n === n && x.desde >= desde && x.fecha <= hasta)) })
    }
    for (const [tipo, llantas] of Object.entries(g)) {
      out.push({
        equipo: e.id, codigo: e.codigo, tipo, dias, horas: Math.max(0, h1 - h0), llantas,
        mmh: suma(llantas, 'mmh') / llantas.length,
        medido: medido(ts.filter((x) => x.equipo === e.id && x.tipo === tipo && x.desde >= desde && x.fecha <= hasta)),
      })
    }
  }
  return out.sort((a, b) => (a.codigo ?? '').localeCompare(b.codigo ?? ''))
}
