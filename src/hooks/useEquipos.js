import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

const KEY = ['equipos']

async function fetchEquipos() {
  const { data, error } = await supabase
    .from('equipos')
    .select('*')
    .order('linea')
    .order('nombre')
  if (error) throw error
  return data ?? []
}

export function useEquipos(opts) {
  return useQuery({ queryKey: KEY, queryFn: fetchEquipos, ...opts })
}

// Operativos en vivo. Al volver a operativo, la parada se guarda como OT cerrada (cuenta en la DM), igual que en EquipoForm.
export function useMarcarOperativo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipo, operativo, hora, motivo }) => {
      const t = new Date(hora)
      if (isNaN(t) || t > new Date(Date.now() + 120_000)) throw new Error('La hora no puede ser futura')
      if (!operativo) {
        const { error } = await supabase.from('equipos')
          .update({ estado: 'en_mantenimiento', inoperativo_desde: t.toISOString(), motivo_inop: motivo?.trim() || null }).eq('id', equipo.id)
        if (error) throw error
        return
      }
      if (equipo.inoperativo_desde) {
        const a = new Date(equipo.inoperativo_desde)
        if (!(t > a)) throw new Error(`Debe ser después de ${a.toLocaleString('es-PE')}`)
        const { error } = await supabase.from('ordenes_trabajo').insert({
          equipo_id: equipo.id, tipo: 'correctivo', estado: 'cerrada', aplica_dm: true, sistema: 'OTROS',
          titulo: `Parada: ${equipo.motivo_inop || equipo.estado.replace(/_/g, ' ')}`,
          trabajos_realizados: `Equipo inoperativo del ${a.toLocaleString('es-PE')} al ${t.toLocaleString('es-PE')}`,
          fecha_apertura: a.toISOString(), fecha_inicio: a.toISOString(), fecha_cierre: t.toISOString(),
          horas_trabajo: Math.round((t - a) / 36e5 * 10) / 10, creado_por: 'Operativos en vivo',
        })
        if (error) throw error
      }
      const { error } = await supabase.from('equipos').update({ estado: 'operativo', inoperativo_desde: null, motivo_inop: null }).eq('id', equipo.id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries(),
  })
}

export function useCreateEquipo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (equipo) => {
      const { error } = await supabase.from('equipos').insert(equipo)
      if (error) throw error
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); qc.invalidateQueries({ queryKey: ['kpis'] }) },
  })
}

export function useUpdateEquipo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...updates }) => {
      const { error } = await supabase.from('equipos').update(updates).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); qc.invalidateQueries({ queryKey: ['kpis'] }) },
  })
}

export function useDeleteEquipo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('equipos').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); qc.invalidateQueries({ queryKey: ['kpis'] }) },
  })
}
