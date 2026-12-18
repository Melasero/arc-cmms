import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

const KEY = ['relevos']

// Relevo = observación pendiente del equipo: no expira hasta marcarse realizado. Nunca se borra (queda de registro).
export const expiraRelevo = () => '2099-01-01T00:00:00.000Z' // persiste hasta ser marcado

// Guardia: turno día 07:00–18:59 · turno noche 19:00–06:59 (según la hora en que se anotó).
export const turnoRelevo = (d) => { const h = new Date(d).getHours(); return h >= 7 && h < 19 ? 'dia' : 'noche' }

export function useRelevos() {
  return useQuery({
    queryKey: KEY,
    refetchInterval: 60_000,
    queryFn: async () => {
      // Pendientes + realizados de las últimas 7 h (se ven tachados y luego se ocultan; en la base quedan)
      const { data, error } = await supabase.from('relevos').select('*')
        .or(`realizado.eq.false,expira.gt.${new Date().toISOString()}`).order('creado', { ascending: false })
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
        expira: expiraRelevo(),
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}
