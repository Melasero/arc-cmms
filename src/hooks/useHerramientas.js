import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

const KEY = ['herramientas_danadas']

export function useHerramientas() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('herramientas_danadas')
        .select('*')
        .eq('resuelta', false)
        .order('fecha', { ascending: false })
        .limit(30)
      if (error) throw error
      return data ?? []
    },
  })
}

export function useCrearHerramienta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ herramienta, descripcion, fotos, creadoPor }) => {
      const { error } = await supabase.from('herramientas_danadas').insert({
        herramienta, descripcion: descripcion || null, fotos: fotos ?? [], creado_por: creadoPor || null,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

export function useResolverHerramienta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('herramientas_danadas').update({ resuelta: true }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}
