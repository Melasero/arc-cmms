import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from './useKpis'
import { OT_VIVO } from './useEquipos'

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

export function useOTsRecientes(limit = 80) {
  return useQuery({
    queryKey: ['ordenes_recientes', limit],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .select('id, titulo, tipo, estado, sistema, trabajos_realizados, fecha_apertura, fecha_cierre, horometro_cierre, horas_trabajo, creado_por, equipo:equipos(codigo, tipo, nombre)')
        .order('fecha_apertura', { ascending: false })
        .limit(limit)
      if (error) throw error
      return data ?? []
    },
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
        .select('id, nombre, codigo, tipo, serie')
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
      // cerrar en la PC la OT de una parada de Operativos en vivo → el equipo vuelve a operativo
      if (data.estado === 'cerrada' && data.creado_por === OT_VIVO) {
        const { error: e2 } = await supabase.from('equipos').update({ estado: 'operativo', inoperativo_desde: null, motivo_inop: null, tecnico_inop: null })
          .eq('id', data.equipo_id).in('estado', ['en_mantenimiento', 'inoperativo'])
        if (e2) throw e2
      }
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
