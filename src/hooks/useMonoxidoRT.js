import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

// Días límite
export const MONOXIDO_INTERVALO = 7
export const RT_INTERVALO = 30

function diasDesde(fechaISO) {
  if (!fechaISO) return null
  return (Date.now() - new Date(fechaISO).getTime()) / (1000 * 60 * 60 * 24)
}

export function estadoIntervalo(dias, intervalo) {
  if (dias === null) return 'sin_registro'
  if (dias > intervalo) return 'vencido'
  if (dias > intervalo - 3) return 'proximo'   // alerta 3 días antes
  return 'ok'
}

// Ordena equipos por cercanía a vencer (dir 1 = primero vencidos y próximos, -1 = al revés); sin registro siempre al final
export const porVencer = (ultimos, dir) => (a, b) => {
  const fa = ultimos[a.id]?.fecha, fb = ultimos[b.id]?.fecha
  if (!fa || !fb) return (fa ? 0 : 1) - (fb ? 0 : 1)
  return (new Date(fa) - new Date(fb)) * dir || a.codigo.localeCompare(b.codigo)
}

// ── Monóxido ─────────────────────────────────────────────────

export function useMonoxido() {
  const equiposQ = useQuery({
    queryKey: ['equipos_monoxido'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('equipos')
        .select('id, codigo, nombre, linea, estado, tipo, placa, anio')
        .order('codigo')
      if (error) throw error
      return data ?? []
    },
  })

  const registrosQ = useQuery({
    queryKey: ['monoxido_registros'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('monoxido_registros')
        .select('*')
        .order('fecha', { ascending: false })
      if (error) throw error
      // Último registro por equipo
      const ultimos = {}
      for (const r of data ?? []) {
        if (!ultimos[r.equipo_id]) ultimos[r.equipo_id] = r
      }
      return ultimos
    },
  })

  return {
    equipos: equiposQ.data ?? [],
    ultimos: registrosQ.data ?? {},
    isLoading: equiposQ.isLoading || registrosQ.isLoading,
    error: equiposQ.error || registrosQ.error,
  }
}

export function useHistorialMonoxido(equipoId) {
  return useQuery({
    queryKey: ['monoxido_historial', equipoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('monoxido_registros')
        .select('*')
        .eq('equipo_id', equipoId)
        .order('fecha', { ascending: false })
        .limit(20)
      if (error) throw error
      return data ?? []
    },
    enabled: !!equipoId,
  })
}

export function useRegistrarMonoxido() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, nivel_co, aprobado, tecnico, observaciones, fecha }) => {
      const { error } = await supabase.from('monoxido_registros').insert({
        equipo_id: equipoId,
        fecha: fecha ? new Date(fecha + 'T12:00:00').toISOString() : new Date().toISOString(),
        nivel_co: nivel_co !== '' ? Number(nivel_co) : null,
        aprobado,
        tecnico: tecnico || null,
        observaciones: observaciones || null,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['monoxido_registros'] }),
  })
}

export function useEditarFechaMonoxido() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, fecha }) => {
      const { data, error } = await supabase.from('monoxido_registros')
        .update({ fecha: new Date(fecha + 'T12:00:00').toISOString() }).eq('id', id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('la base no permitió editar el registro')
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['monoxido_registros'] })
      qc.invalidateQueries({ queryKey: ['monoxido_historial'] })
    },
  })
}

// ── Revisiones Técnicas ───────────────────────────────────────

export function useRevisionesTecnicas() {
  const equiposQ = useQuery({
    queryKey: ['equipos_rt'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('equipos')
        .select('id, codigo, nombre, linea, estado, tipo, marca, modelo, placa, serie, horas_uso, fecha_horometro')
        .order('codigo')
      if (error) throw error
      return data ?? []
    },
  })

  const registrosQ = useQuery({
    queryKey: ['rt_registros'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('revisiones_tecnicas')
        .select('*')
        .order('fecha', { ascending: false })
      if (error) throw error
      const ultimos = {}
      for (const r of data ?? []) {
        if (!ultimos[r.equipo_id]) ultimos[r.equipo_id] = r
      }
      return ultimos
    },
  })

  return {
    equipos: equiposQ.data ?? [],
    ultimos: registrosQ.data ?? {},
    isLoading: equiposQ.isLoading || registrosQ.isLoading,
    error: equiposQ.error || registrosQ.error,
  }
}

export function useHistorialRT(equipoId) {
  return useQuery({
    queryKey: ['rt_historial', equipoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('revisiones_tecnicas')
        .select('*')
        .eq('equipo_id', equipoId)
        .order('fecha', { ascending: false })
        .limit(20)
      if (error) throw error
      return data ?? []
    },
    enabled: !!equipoId,
  })
}

export function useRegistrarRT() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, resultado, tecnico, observaciones, fecha }) => {
      const { error } = await supabase.from('revisiones_tecnicas').insert({
        equipo_id: equipoId,
        fecha: fecha ? new Date(fecha + 'T12:00:00').toISOString() : new Date().toISOString(),
        resultado,
        tecnico: tecnico || null,
        observaciones: observaciones || null,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rt_registros'] }),
  })
}

export function useBorrarRT() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      const { data, error } = await supabase.from('revisiones_tecnicas').delete().eq('id', id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('la base no permitió borrar el registro')
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rt_registros'] })
      qc.invalidateQueries({ queryKey: ['rt_historial'] })
    },
  })
}

// ── Frenos ───────────────────────────────────────────────────
export const FRENOS_INTERVALO = 7

export function useFrenosData() {
  const equiposQ = useQuery({
    queryKey: ['equipos_frenos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('equipos')
        .select('id, codigo, nombre, linea, estado')
        .order('codigo')
      if (error) throw error
      return data ?? []
    },
  })

  const registrosQ = useQuery({
    queryKey: ['frenos_registros'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('frenos_registros')
        .select('*')
        .order('fecha', { ascending: false })
      if (error) throw error
      const ultimos = {}
      for (const r of data ?? []) {
        if (!ultimos[r.equipo_id]) ultimos[r.equipo_id] = r
      }
      return ultimos
    },
  })

  return {
    equipos: equiposQ.data ?? [],
    ultimos: registrosQ.data ?? {},
    isLoading: equiposQ.isLoading || registrosQ.isLoading,
    error: equiposQ.error || registrosQ.error,
  }
}

export function useHistorialFrenosData(equipoId) {
  return useQuery({
    queryKey: ['frenos_historial', equipoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('frenos_registros')
        .select('*')
        .eq('equipo_id', equipoId)
        .order('fecha', { ascending: false })
        .limit(20)
      if (error) throw error
      return data ?? []
    },
    enabled: !!equipoId,
  })
}

export function useRegistrarFrenosData() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, resultado, tecnico, observaciones, fecha }) => {
      const { error } = await supabase.from('frenos_registros').insert({
        equipo_id: equipoId,
        fecha: fecha ? new Date(fecha + 'T12:00:00').toISOString() : new Date().toISOString(),
        resultado,
        tecnico: tecnico || null,
        observaciones: observaciones || null,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['frenos_registros'] }),
  })
}

export { diasDesde }
