import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

const INTERVALO_PM = 300

export function pmTipo(n) {
  return ['PM1', 'PM2', 'PM1', 'PM3'][((n - 1) % 4)]
}

// Duración estándar de cada PM (h): define fecha_cierre y horas_trabajo de la OT
export const PM_HORAS = { PM1: 3.5, PM2: 5, PM3: 8 }
const finPM = (ts, tipo) => new Date(+new Date(ts) + (PM_HORAS[tipo] ?? 0) * 3600000).toISOString()

// Solo visual: el primer PM registrado con horómetro se muestra como #01. El número real sigue mandando el ciclo PM1/PM2/PM3.
export const pmVis = (n, base) => String(n - (base ? base - 1 : 0)).padStart(2, '0')

export function calcNextPM(horasActual, ultimaPmHoras, pmDone) {
  let nextHoras
  if (ultimaPmHoras != null) {
    nextHoras = ultimaPmHoras + INTERVALO_PM
  } else {
    nextHoras = Math.ceil((horasActual + 0.1) / INTERVALO_PM) * INTERVALO_PM
  }
  const horasRest = nextHoras - horasActual
  const nextNum = pmDone + 1
  const tipo = pmTipo(nextNum)
  return { nextHoras, horasRest, nextNum, tipo }
}

export function usePlanPM() {
  const equiposQ = useQuery({
    queryKey: ['equipos_pm'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('equipos')
        .select('id, codigo, nombre, tipo, linea, estado, horas_uso, fecha_horometro, ultima_hora_pm, fecha_ultima_pm, ultimo_pm_num, proxima_pm')
        .order('codigo')
      if (error) throw error
      return data ?? []
    },
  })

  const prevsQ = useQuery({
    queryKey: ['preventivos_cerrados'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .select('equipo_id, titulo, horometro_cierre')
        .eq('tipo', 'preventivo')
        .eq('estado', 'cerrada')
      if (error) throw error
      const counts = {}, base = {}
      for (const ot of data ?? []) {
        counts[ot.equipo_id] = (counts[ot.equipo_id] ?? 0) + 1
        const n = Number(ot.titulo?.match(/PM#(\d+)/)?.[1])
        if (n && ot.horometro_cierre != null) base[ot.equipo_id] = Math.min(base[ot.equipo_id] ?? n, n)
      }
      return { counts, base }
    },
  })

  return {
    equipos: equiposQ.data ?? [],
    pmCounts: prevsQ.data?.counts ?? {},
    pmBase: prevsQ.data?.base ?? {},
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
      const { error: e1 } = await supabase.from('ordenes_trabajo').insert({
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
    mutationFn: async ({ equipoId, pmNum }) => {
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
        const n = Math.max(1, viejo + delta), t = pmTipo(n)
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

export function useUpdateHorometro() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, horas, fecha }) => {
      const { error } = await supabase.from('equipos')
        .update({ horas_uso: Number(horas), fecha_horometro: fecha })
        .eq('id', equipoId)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['equipos_pm'] }),
  })
}
