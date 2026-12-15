import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from './useKpis'

const invalidar = (qc) => { qc.invalidateQueries({ queryKey: ['ordenes'] }); qc.invalidateQueries({ queryKey: ['kpis'] }) }

export function useOrdenes() {
  return useQuery({
    queryKey: ['ordenes'],
    queryFn: () => fetchAll(() => supabase
      .from('ordenes_trabajo')
      .select('*, equipo:equipos(nombre,codigo,linea), tecnico:tecnicos(nombre,apellido)')
      .order('fecha_apertura', { ascending: false })
      .order('id')),
  })
}

export function useOTsEquipo(equipoId) {
  return useQuery({
    queryKey: ['ordenes_equipo', equipoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .select('id, titulo, tipo, estado, sistema, trabajos_realizados, fecha_apertura, fecha_cierre, horometro_cierre, horas_trabajo, creado_por')
        .eq('equipo_id', equipoId)
        .order('fecha_apertura', { ascending: false })
        .limit(200)
      if (error) throw error
      return data ?? []
    },
    enabled: !!equipoId,
  })
}

export function useEquiposSelect() {
  return useQuery({
    queryKey: ['equipos-select'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('equipos')
        .select('id, nombre, codigo, tipo')
        .order('codigo')
      if (error) throw error
      return data
    },
  })
}

export function useTecnicosSelect() {
  return useQuery({
    queryKey: ['tecnicos-select'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tecnicos')
        .select('id, nombre, apellido')
        .order('nombre')
      if (error) throw error
      return data
    },
  })
}

export function useCreateOT() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload) => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .insert({ estado: 'abierta', fecha_apertura: new Date().toISOString(), ...payload })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => invalidar(qc),
  })
}

export function useUpdateOT() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...payload }) => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .update(payload)
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => invalidar(qc),
  })
}

export function useDeleteOT() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('ordenes_trabajo').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => invalidar(qc),
  })
}
