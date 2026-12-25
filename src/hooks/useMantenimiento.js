import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

// Horas entre PM: amarilla cada 250 h, blanca cada 300 h
export const intervaloPM = (linea) => linea === 'amarilla' ? 250 : 300

// Línea amarilla tiene ciclo de 8 con PM4; blanca (y sin línea) ciclo de 4
const CICLO = { blanca: ['PM1', 'PM2', 'PM1', 'PM3'], amarilla: ['PM1', 'PM2', 'PM1', 'PM3', 'PM1', 'PM2', 'PM1', 'PM4'] }
export const cicloPM = (linea) => CICLO[linea] ?? CICLO.blanca
// Equipos que siguen el ciclo por contador y no por hora máquina: cuántos puestos va adelantado su contador.
// ARC-017: su PM#4 es PM4 (decisión del taller, 24/12/2026) y de ahí sigue PM1, PM2, PM1, PM3…
const ADELANTO = { 'ARC-017': 4 }
export function pmTipo(n, linea, codigo) {
  const c = cicloPM(linea)
  return c[(Number(n) - 1 + (ADELANTO[codigo] ?? 0)) % c.length]
}

// Línea amarilla: el tipo lo manda la hora máquina objetivo (múltiplo de 250 h más cercano: 500→PM2, 1000→PM3, 2000→PM4).
// Línea blanca: sigue el contador de PM hechos.
export const tipoPM = (num, horas, linea, codigo) => linea === 'amarilla' && horas != null && !(codigo in ADELANTO)
  ? pmTipo(Math.max(1, Math.round(horas / intervaloPM(linea))), linea) : pmTipo(num, linea, codigo)

// Duración estándar de cada PM (h): define fecha_cierre y horas_trabajo de la OT
export const PM_HORAS = { PM1: 3.5, PM2: 5, PM3: 8, PM4: 10 }

// Engrase proyectado (solo informativo: no hay registros de engrase). Blanca 1 vez por semana, amarilla cada 3 días,
// escalonado por equipo (operativos de su línea ordenados por código) para que toque ~1 por día.
export const ENGRASE_DIAS = { blanca: 7, amarilla: 3 }
export function tocaEngrase(equipo, equipos) {
  if (equipo.estado !== 'operativo') return () => false
  const i = equipos.filter(e => e.estado === 'operativo' && e.linea === equipo.linea).map(e => e.codigo).sort().indexOf(equipo.codigo)
  const n = ENGRASE_DIAS[equipo.linea] ?? 7
  // +3: el día 0 de 1970 fue jueves, así el primer equipo de línea blanca cae lunes
  return (iso) => ((Date.parse(iso + 'T00:00:00Z') / 864e5 + 3 - i) % n + n) % n === 0
}
// Próxima fecha de engrase desde `desde` (incluido), YYYY-MM-DD
export function proxEngrase(equipo, equipos, desde = new Date().toLocaleDateString('sv')) {
  const toca = tocaEngrase(equipo, equipos)
  for (let k = 0, t = new Date(desde + 'T12:00:00'); k < 7; k++, t.setDate(t.getDate() + 1)) {
    const iso = t.toLocaleDateString('sv')
    if (toca(iso)) return iso
  }
  return null
}
// Engrase real: OT "ENGRASE GENERAL" (botón de /campo). En línea amarilla el PM también cuenta: su cartilla trae engrase.
export const OT_ENGRASE = 'ENGRASE GENERAL'
export const esEngraseOT = (o) => (o?.titulo ?? '').startsWith(OT_ENGRASE)
const diaLocal = (ts) => new Date(ts).toLocaleDateString('sv')
const difDias = (a, b) => Math.round((Date.parse(a + 'T12:00:00') - Date.parse(b + 'T12:00:00')) / 864e5)
// hechos: OTs preventivas cerradas (usePlanPM().pmHechos) → { [equipo_id]: 'YYYY-MM-DD' del último engrase real }
export function ultimosEngrases(hechos, equipos) {
  const linea = new Map(equipos.map(e => [e.id, e.linea]))
  const ult = {}
  for (const o of hechos) {
    if (!o.fecha_cierre || !(esEngraseOT(o) || (linea.get(o.equipo_id) === 'amarilla' && /^PM#\d+/.test(o.titulo ?? '')))) continue
    const f = diaLocal(o.fecha_cierre)
    if (!(ult[o.equipo_id] >= f)) ult[o.equipo_id] = f
  }
  return ult
}
// Con registro real: próximo = último + 7 d (blanca) / 3 d (amarilla). Sin registro: el calendario proyectado de siempre.
// dias = días hasta el próximo (0 hoy, negativo = atrasado)
export function estadoEngrase(equipo, equipos, ultimo, hoy = new Date().toLocaleDateString('sv')) {
  if (!ultimo) {
    const prox = proxEngrase(equipo, equipos, hoy)
    return { real: false, prox, dias: prox ? difDias(prox, hoy) : null }
  }
  const t = new Date(ultimo + 'T12:00:00'); t.setDate(t.getDate() + (ENGRASE_DIAS[equipo.linea] ?? 7))
  const prox = t.toLocaleDateString('sv')
  return { real: true, ultimo, hace: difDias(hoy, ultimo), prox, dias: difDias(prox, hoy) }
}
const finPM = (ts, tipo) => new Date(+new Date(ts) + (PM_HORAS[tipo] ?? 0) * 3600000).toISOString()

// Solo visual: el primer PM registrado con horómetro se muestra como #01. El número real sigue mandando el ciclo PM1/PM2/PM3.
export const pmVis = (n, base) => String(n - (base ? base - 1 : 0)).padStart(2, '0')

export function calcNextPM(horasActual, ultimaPmHoras, pmDone, linea, codigo) {
  let nextHoras
  if (ultimaPmHoras != null) {
    nextHoras = ultimaPmHoras + intervaloPM(linea)
  } else {
    nextHoras = Math.ceil((horasActual + 0.1) / intervaloPM(linea)) * intervaloPM(linea)
  }
  const horasRest = nextHoras - horasActual
  const nextNum = pmDone + 1
  const tipo = tipoPM(nextNum, nextHoras, linea, codigo)
  return { nextHoras, horasRest, nextNum, tipo }
}

// Horas de trabajo por día para estimar fechas: blanca 8–14 h (prom. 11), amarilla 6–10 h (prom. 8)
export const horasDia = (linea) => linea === 'amarilla' ? { min: 6, prom: 8, max: 10 } : { min: 8, prom: 11, max: 14 }

// Plan del mes: PM hechos (OT cerradas en el mes) + PM que faltan, proyectados con el promedio de horas/día de su línea desde el último horómetro.
// Un PM pendiente cuya fecha estimada ya pasó se cuenta hoy (atrasado). ym = 'AAAA-MM'.
export function planMes(equipos, hechos, pmCounts, pmBase, ym, hoy = new Date().toLocaleDateString('sv')) {
  const ids = new Map(equipos.map(e => [e.id, e]))
  const fin = ym + '-31'
  const filas = hechos
    .filter(o => ids.has(o.equipo_id) && /PM#\d+/.test(o.titulo ?? '') && String(o.fecha_cierre ?? '').slice(0, 7) === ym)
    .map(o => ({ equipo: ids.get(o.equipo_id), tipo: o.titulo.match(/PM#\d+\D+(PM\d)/)?.[1] ?? '', num: pmVis(Number(o.titulo?.match(/PM#(\d+)/)?.[1]), pmBase[o.equipo_id]),
      fecha: String(o.fecha_cierre).slice(0, 10), horometro: o.horometro_cierre, estado: 'hecho' }))
  for (const e of equipos) {
    if (e.horas_uso == null) continue
    const { nextHoras, horasRest, nextNum } = calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, e.ultimo_pm_num ?? pmCounts[e.id] ?? 0, e.linea)
    const base = e.fecha_horometro ? String(e.fecha_horometro).slice(0, 10) : hoy
    let atrasado = false
    for (let k = 0; k < 40; k++) {
      const d = new Date(base + 'T12:00:00')
      d.setDate(d.getDate() + Math.ceil(Math.max(0, horasRest + k * intervaloPM(e.linea)) / horasDia(e.linea).prom))
      const est = d.toISOString().slice(0, 10)
      // con fecha de horómetro vieja varios PM caen en el pasado: solo uno se cuenta hoy, no se apilan
      if (est < hoy) { if (atrasado) continue; atrasado = true }
      const f = est < hoy ? hoy : est
      if (f > fin) break
      if (f.slice(0, 7) === ym) filas.push({ equipo: e, tipo: tipoPM(nextNum + k, nextHoras + k * intervaloPM(e.linea), e.linea, e.codigo), num: pmVis(nextNum + k, pmBase[e.id]),
        fecha: f, horometro: nextHoras + k * intervaloPM(e.linea), estado: k === 0 && horasRest < 0 ? 'vencido' : 'pendiente' })
    }
  }
  return filas.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0))
}

// Repuestos de PM editados: filas de config 'cartilla:<id equipo>:<PM>' → equipo.cartillas (lo lee cartillaDe)
export function conCartillas(equipos, filas) {
  const ed = {}
  for (const { clave, valor } of filas) { const [, id, tipo] = clave.split(':'); (ed[id] ??= {})[tipo] = JSON.parse(valor) }
  return equipos.map((e) => (ed[e.id] ? { ...e, cartillas: ed[e.id] } : e))
}

// repuestos: null = volver a la lista original
export function useGuardarCartilla() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, tipo, repuestos }) => {
      const clave = `cartilla:${equipoId}:${tipo}`, t = supabase.from('config')
      const { error } = await (repuestos ? t.upsert({ clave, valor: JSON.stringify(repuestos) }) : t.delete().eq('clave', clave))
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['equipos_pm'] }),
  })
}

export function usePlanPM() {
  const equiposQ = useQuery({
    queryKey: ['equipos_pm'],
    queryFn: async () => {
      const [{ data, error }, ed] = await Promise.all([
        supabase.from('equipos')
          .select('id, codigo, nombre, tipo, linea, estado, serie, placa, horas_uso, fecha_horometro, ultima_hora_pm, fecha_ultima_pm, ultimo_pm_num, proxima_pm, prox_engrase, obs_pm')
          .order('codigo'),
        supabase.from('config').select('clave,valor').like('clave', 'cartilla:%'),
      ])
      if (error || ed.error) throw error || ed.error
      return conCartillas(data ?? [], ed.data ?? [])
    },
  })

  const prevsQ = useQuery({
    queryKey: ['preventivos_cerrados'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .select('equipo_id, titulo, horometro_cierre, fecha_cierre')
        .eq('tipo', 'preventivo')
        .eq('estado', 'cerrada')
      if (error) throw error
      const counts = {}, base = {}, fechas = {}
      for (const ot of data ?? []) {
        if (esEngraseOT(ot)) continue // el engrase no es un PM: no corre el ciclo
        counts[ot.equipo_id] = (counts[ot.equipo_id] ?? 0) + 1
        const n = Number(ot.titulo?.match(/PM#(\d+)/)?.[1])
        if (n && ot.horometro_cierre != null) base[ot.equipo_id] = Math.min(base[ot.equipo_id] ?? n, n)
        if (n) (fechas[ot.equipo_id] ??= {})[n] = { f: ot.fecha_cierre ? String(ot.fecha_cierre).slice(0, 10) : '', t: ot.titulo.match(/PM#\d+\D+(PM\d)/)?.[1] }
      }
      return { counts, base, fechas, lista: data ?? [] }
    },
  })

  return {
    equipos: equiposQ.data ?? [],
    pmCounts: prevsQ.data?.counts ?? {},
    pmBase: prevsQ.data?.base ?? {},
    pmFechas: prevsQ.data?.fechas ?? {},
    pmHechos: prevsQ.data?.lista ?? [],
    isLoading: equiposQ.isLoading || prevsQ.isLoading,
    error: equiposQ.error || prevsQ.error,
  }
}

export function useHistorialPM(equipoId) {
  return useQuery({
    queryKey: ['historial_pm', equipoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .select('id, titulo, fecha_cierre, horometro_cierre, descripcion')
        .eq('equipo_id', equipoId)
        .eq('tipo', 'preventivo')
        .eq('estado', 'cerrada')
        .not('horometro_cierre', 'is', null)
        .order('horometro_cierre', { ascending: false })
      if (error) throw error
      return data ?? []
    },
    enabled: !!equipoId,
  })
}

export function useRegistrarPM() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, pmNum, tipo, horometro, fecha, horasActual }) => {
      const ts = fecha ? new Date(fecha + 'T12:00:00').toISOString() : new Date().toISOString()
      // Reintento: si la OT ya entró y solo falló actualizar el equipo, no se duplica
      const { data: ya, error: e0 } = await supabase.from('ordenes_trabajo').select('id')
        .eq('equipo_id', equipoId).eq('tipo', 'preventivo').eq('titulo', `PM#${pmNum} — ${tipo}`).eq('horometro_cierre', Number(horometro)).limit(1)
      if (e0) throw e0
      const { error: e1 } = ya.length ? {} : await supabase.from('ordenes_trabajo').insert({
        equipo_id: equipoId,
        tipo: 'preventivo',
        estado: 'cerrada',
        titulo: `PM#${pmNum} — ${tipo}`,
        descripcion: `Ejecutado a las ${horometro} h`,
        sistema: 'PREVENTIVO',
        trabajos_realizados: `Mantenimiento preventivo PM#${pmNum} (${tipo}) ejecutado a las ${horometro} h`,
        horometro_cierre: Number(horometro),
        fecha_apertura: ts,
        fecha_inicio: ts,
        fecha_cierre: finPM(ts, tipo),
        horas_trabajo: PM_HORAS[tipo] ?? 0,
      })
      if (e1) throw e1
      const { error: e2 } = await supabase.from('equipos')
        .update({
          ...(Number(horometro) >= Number(horasActual ?? 0) && { horas_uso: Number(horometro), fecha_horometro: fecha }),
          ultima_hora_pm: Number(horometro),
          fecha_ultima_pm: fecha,
          ultimo_pm_num: pmNum,
        })
        .eq('id', equipoId)
      if (e2) throw e2
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['equipos_pm'] })
      qc.invalidateQueries({ queryKey: ['preventivos_cerrados'] })
      qc.invalidateQueries({ queryKey: ['historial_pm'] })
      qc.invalidateQueries({ queryKey: ['ordenes'] })
      qc.invalidateQueries({ queryKey: ['ordenes_equipo'] })
      qc.invalidateQueries({ queryKey: ['kpis'] })
    },
  })
}

// Corrige horómetro/fecha de un PM ya registrado
export function useEditarPM() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, equipoId, horometro, fecha }) => {
      const h = Number(horometro)
      const ts = new Date(fecha + 'T12:00:00').toISOString()
      const { data: ot, error: e0 } = await supabase.from('ordenes_trabajo')
        .select('titulo, descripcion, trabajos_realizados').eq('id', id).single()
      if (e0) throw e0
      const fix = s => s?.replace(/a las [\d.,]+ h/, `a las ${h} h`)
      const { data, error } = await supabase.from('ordenes_trabajo')
        .update({ horometro_cierre: h, fecha_apertura: ts, fecha_inicio: ts, fecha_cierre: finPM(ts, ot.titulo?.match(/—\s*(PM\d)/)?.[1]),
          descripcion: fix(ot.descripcion), trabajos_realizados: fix(ot.trabajos_realizados) })
        .eq('id', id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('No se pudo guardar (sin permiso de edición)')
      // El plan calcula el próximo PM desde el último registrado: lo resincroniza
      const { data: ult, error: e1 } = await supabase.from('ordenes_trabajo')
        .select('horometro_cierre, fecha_cierre')
        .eq('equipo_id', equipoId).eq('tipo', 'preventivo').eq('estado', 'cerrada')
        .not('horometro_cierre', 'is', null)
        .order('horometro_cierre', { ascending: false }).limit(1)
      if (e1) throw e1
      if (ult?.[0]) {
        const { error: e2 } = await supabase.from('equipos')
          .update({ ultima_hora_pm: ult[0].horometro_cierre, fecha_ultima_pm: ult[0].fecha_cierre.slice(0, 10) })
          .eq('id', equipoId)
        if (e2) throw e2
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['equipos_pm'] })
      qc.invalidateQueries({ queryKey: ['preventivos_cerrados'] })
      qc.invalidateQueries({ queryKey: ['historial_pm'] })
      qc.invalidateQueries({ queryKey: ['ordenes'] })
      qc.invalidateQueries({ queryKey: ['kpis'] })
    },
  })
}

// Corrige la posición en el ciclo cuando el equipo quedó desfasado:
// renumera todos sus PM registrados con el mismo salto para que el historial siga la secuencia
export function useCorregirCicloPM() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, pmNum, linea, codigo }) => {
      const { data, error: e0 } = await supabase.from('ordenes_trabajo')
        .select('id, titulo, trabajos_realizados')
        .eq('equipo_id', equipoId).eq('tipo', 'preventivo').like('titulo', 'PM#%')
      if (e0) throw e0
      const num = (ot) => Number(ot.titulo.match(/^PM#(\d+)/)?.[1]) || 0
      // el PM más alto del historial pasa a ser el "último ejecutado" elegido; el resto se corre igual
      const delta = pmNum - Math.max(0, ...(data ?? []).map(num))
      for (const ot of delta ? data ?? [] : []) {
        const viejo = num(ot)
        if (!viejo) continue
        const n = Math.max(1, viejo + delta), t = pmTipo(n, linea, codigo)
        const { error } = await supabase.from('ordenes_trabajo').update({
          titulo: `PM#${n} — ${t}`,
          trabajos_realizados: (ot.trabajos_realizados ?? '').replace(/PM#\d+ \(PM\d\)/, `PM#${n} (${t})`),
        }).eq('id', ot.id)
        if (error) throw error
      }
      const { error } = await supabase.from('equipos').update({ ultimo_pm_num: pmNum }).eq('id', equipoId)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['equipos_pm'] })
      qc.invalidateQueries({ queryKey: ['historial_pm'] })
      qc.invalidateQueries({ queryKey: ['ordenes'] })
    },
  })
}

// Observación de un PM (clave = número real del ciclo). Texto vacío la borra.
export function useGuardarObsPM() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, n, texto }) => {
      const { data, error: e1 } = await supabase.from('equipos').select('obs_pm').eq('id', equipoId).single()
      if (e1) throw e1
      const obs = { ...(data?.obs_pm ?? {}) }
      if (texto.trim()) obs[n] = texto.trim(); else delete obs[n]
      const { error } = await supabase.from('equipos').update({ obs_pm: obs }).eq('id', equipoId)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['equipos_pm'] }),
  })
}

export function useUpdateHorometro() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, horas, fecha }) => {
      const { error } = await supabase.from('equipos')
        .update({ horas_uso: Number(horas), fecha_horometro: fecha })
        .eq('id', equipoId)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries(), // el horómetro se usa en muchas pestañas: refrescar todo
  })
}
