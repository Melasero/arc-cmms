import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

const KEY = ['relevos']

// Un relevo vive hasta el cierre de la ventana de relevo (6-10 am / 6-10 pm) en que se escribe:
// antes de las 10:00 → 10:00 de hoy · antes de las 22:00 → 22:00 de hoy · después → 10:00 de mañana.
export function expiraRelevo(d = new Date()) {
  const x = new Date(d)
  const h = x.getHours()
  if (h >= 22) x.setDate(x.getDate() + 1)
  x.setHours(h < 10 || h >= 22 ? 10 : 22, 0, 0, 0)
  return x
}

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
