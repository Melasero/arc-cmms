import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { comprimirImagen } from '../lib/imagen'

export function useObservaciones(equipoId) {
  return useQuery({
    queryKey: ['observaciones', equipoId],
    queryFn: async () => {
      let q = supabase
        .from('observaciones')
        .select('*, equipo:equipos(id, codigo, nombre)')
        .order('fecha', { ascending: false })
      if (equipoId) q = q.eq('equipo_id', equipoId)
      const { data, error } = await q
      if (error) throw error
      return data ?? []
    },
    enabled: equipoId !== undefined,
  })
}

export function useCrearObservacion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipoId, descripcion, fotos, area, creadoPor }) => {
      const { error } = await supabase.from('observaciones').insert({
        equipo_id: equipoId,
        descripcion,
        fotos: fotos ?? [],
        fecha: new Date().toISOString(),
        ...(area && { area, creado_por: creadoPor || null }),
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['observaciones'] }),
  })
}

export function useActualizarObservacion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, descripcion, fotos }) => {
      const { error } = await supabase.from('observaciones').update({ descripcion, fotos }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['observaciones'] }),
  })
}

export function useLevantarObservacion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, levantada }) => {
      const { error } = await supabase.from('observaciones').update({
        levantada,
        levantada_en: levantada ? new Date().toISOString() : null,
      }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['observaciones'] }),
  })
}

export function useEliminarObservacion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('observaciones').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['observaciones'] }),
  })
}

export async function uploadFotoObs(original) {
  const file = await comprimirImagen(original)
  const ext = file.name.split('.').pop()
  const name = `obs/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`
  const { error } = await supabase.storage.from('backlog-fotos').upload(name, file)
  if (error) throw error
  const { data } = supabase.storage.from('backlog-fotos').getPublicUrl(name)
  return data.publicUrl
}
