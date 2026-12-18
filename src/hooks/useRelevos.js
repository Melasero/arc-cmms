import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

const KEY = ['relevos']

// Los relevos NO realizados no expiran (expira = 2099). Solo los ya realizados se limpian tras 7 h.
export const expiraRelevo = () => '2099-01-01T00:00:00.000Z' // persiste hasta ser marcado

// Guardia: turno día 07:00–18:59 · turno noche 19:00–06:59 (según la hora en que se anotó).
export const turnoRelevo = (d) => { const h = new Date(d).getHours(); return h >= 7 && h < 19 ? 'dia' : 'noche' }

export function useRelevos() {
  return useQuery({
    queryKey: KEY,
    refetchInterval: 60_000,
    queryFn: async () => {
      // Limpiar solo los YA realizados con más de 7 h
      const corte = new Date(Date.now() - 7 * 3600_000).toISOString()
      await supabase.from('relevos').delete().eq('realizado', true).lt('creado', corte)
      // Devolver todos los pendientes + los realizados recientes
      const { data, error } = await supabase.from('relevos').select('*').order('creado', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

// Relevos pendientes de un equipo específico (para mostrar en OT)
export function useReleVosPendientes(equipoCodigo) {
  return useQuery({
    queryKey: [...KEY, 'pendientes', equipoCodigo],
    enabled: !!equipoCodigo,
    queryFn: async () => {
      const { data, error } = await supabase.from('relevos')
        .select('*').eq('equipo_codigo', equipoCodigo).eq('realizado', false)
        .order('creado', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

export function useMarcarRelevo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, realizado }) => {
      // Al marcar realizado, poner expira = ahora+7h para que se limpie en el próximo ciclo
      const expira = realizado ? new Date(Date.now() + 7 * 3600_000).toISOString() : '2099-01-01T00:00:00.000Z'
      const { error } = await supabase.from('relevos').update({ realizado, expira }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

export function useCrearRelevo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoCodigo, nota, fotos, creadoPor }) => {
      const { error } = await supabase.from('relevos').insert({
        equipo_codigo: equipoCodigo || null, nota, fotos: fotos ?? [], creado_por: creadoPor || null,
        expira: expiraRelevo().toISOString(),
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}
