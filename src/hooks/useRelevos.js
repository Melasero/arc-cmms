import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

const KEY = ['relevos']

// Un relevo dura 7 h desde que se anota.
export const expiraRelevo = (d = new Date()) => new Date(+new Date(d) + 7 * 3600_000)

// Guardia: turno día 07:00–18:59 · turno noche 19:00–06:59 (según la hora en que se anotó).
export const turnoRelevo = (d) => { const h = new Date(d).getHours(); return h >= 7 && h < 19 ? 'dia' : 'noche' }

export function useRelevos() {
  return useQuery({
    queryKey: KEY,
    refetchInterval: 60_000,
    queryFn: async () => {
      const ahora = new Date().toISOString()
      await supabase.from('relevos').delete().lt('expira', ahora) // limpieza automática
      const { data, error } = await supabase.from('relevos').select('*').gt('expira', ahora).order('creado', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

export function useMarcarRelevo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, realizado }) => {
      const { error } = await supabase.from('relevos').update({ realizado }).eq('id', id)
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
