import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

// Parámetros del Excel NEU_PARAMETROS
export const NEU_PARAMS = {
  retiro: 8,    // mm — retirar neumático
  alerta: 14,   // mm — alerta, próximo a vencer
  nuevo: 33,    // mm — neumático nuevo
}

// Clasifica una medida en mm
export function cocadaStatus(mm) {
  if (mm == null) return 'sin_dato'
  if (mm <= NEU_PARAMS.retiro) return 'retiro'
  if (mm <= NEU_PARAMS.alerta) return 'alerta'
  return 'ok'
}

// Retorna el mínimo entre externo e interno (ignora null); si ambos null retorna null
export function minCocada(externo, interno) {
  const vals = [externo, interno].filter(v => v != null)
  if (vals.length === 0) return null
  return Math.min(...vals)
}

export function useNeuCocada() {
  return useQuery({
    queryKey: ['neu_cocada'],
    queryFn: async () => {
      // Última medición por equipo
      const { data, error } = await supabase
        .from('neu_cocada')
        .select(`*, equipo:equipos(id,codigo,nombre,placa,linea,horas_uso,fecha_horometro)`)
        .order('fecha', { ascending: false })
      if (error) throw error
      // Keep only the latest entry per equipo
      const seen = new Set()
      const latest = []
      for (const row of data ?? []) {
        const key = row.equipo_id
        if (!seen.has(key)) { seen.add(key); latest.push(row) }
      }
      return latest
    },
  })
}

export function useNeuHistorial(equipoId) {
  return useQuery({
    queryKey: ['neu_historial', equipoId],
    enabled: !!equipoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('neu_cocada')
        .select('*')
        .eq('equipo_id', equipoId)
        .order('fecha', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

export function useEditarHorometroNeu() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, horometro }) => {
      const { data, error } = await supabase.from('neu_cocada').update({ horometro }).eq('id', id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('No se pudo guardar (sin permiso de edición)')
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['neu_cocada'] }); qc.invalidateQueries({ queryKey: ['neu_historial'] }) },
  })
}

export function useRegistrarCocada() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload) => {
      const { error } = await supabase.from('neu_cocada').insert(payload)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['neu_cocada'] }),
  })
}
