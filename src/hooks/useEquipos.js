import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

const KEY = ['equipos']
export const OT_VIVO = 'Operativos en vivo'

// Observaciones del equipo como texto para la OT: pendientes (sin marcar) y, si se pasa `desde`, las levantadas durante la parada
async function obsPendientes(codigo, desde) {
  const { data, error } = await supabase.from('relevos').select('nota, realizado, expira').eq('equipo_codigo', codigo).order('creado')
  if (error) throw error
  const lista = (t, xs) => xs.length ? t + ':\n' + xs.map(r => '- ' + r.nota).join('\n') : null
  const pend = data.filter(r => !r.realizado)
  // shortcut: no hay fecha de marcado; al marcar, expira = marcado + 7 h, así que expira > desde + 7 h = marcado durante la parada
  const lev = desde ? data.filter(r => r.realizado && new Date(r.expira) > new Date(new Date(desde).getTime() + 7 * 3600_000)) : []
  return [lista('Observaciones levantadas', lev), lista('Observaciones pendientes', pend)].filter(Boolean).join('\n\n') || null
}

// Al volver a operativo: cierra la OT abierta de la parada (la creó Operativos en vivo); si no hay, registra la parada como OT cerrada
export async function cerrarParada(equipo, t, creadoPor = OT_VIVO, trabajo) {
  const a = new Date(equipo.inoperativo_desde)
  // Trabajos = lo que se hizo (o el motivo de la parada); las horas ya salen en la OT
  const rango = trabajo || equipo.motivo_inop || `Equipo inoperativo del ${a.toLocaleString('es-PE')} al ${t.toLocaleString('es-PE')}`
  const horas_trabajo = Math.round((t - a) / 36e5 * 10) / 10
  const descripcion = await obsPendientes(equipo.codigo, equipo.inoperativo_desde) // levantadas en la parada + lo que sigue pendiente
  const { data: abierta, error: e1 } = await supabase.from('ordenes_trabajo').select('id')
    .eq('equipo_id', equipo.id).eq('creado_por', OT_VIVO).in('estado', ['abierta', 'en_proceso', 'pendiente'])
    .order('fecha_apertura', { ascending: false }).limit(1).maybeSingle()
  if (e1) throw e1
  // Reintento: si esta parada ya quedó cerrada y solo falló actualizar el equipo, se reusa su OT (no cuenta dos veces en la DM)
  const { data: hecha, error: e2 } = abierta ? {} : await supabase.from('ordenes_trabajo').select('id')
    .eq('equipo_id', equipo.id).in('creado_por', [OT_VIVO, creadoPor]).eq('estado', 'cerrada').eq('fecha_apertura', a.toISOString()).limit(1).maybeSingle()
  if (e2) throw e2
  const ot = abierta ?? hecha
  const { error } = ot
    ? await supabase.from('ordenes_trabajo').update({ estado: 'cerrada', fecha_cierre: t.toISOString(), horas_trabajo, trabajos_realizados: rango, descripcion }).eq('id', ot.id)
    : await supabase.from('ordenes_trabajo').insert({
        equipo_id: equipo.id, tipo: 'correctivo', estado: 'cerrada', aplica_dm: true, sistema: 'OTROS',
        titulo: `Parada: ${equipo.motivo_inop || (equipo.estado === 'en_mantenimiento' ? 'en taller' : equipo.estado.replace(/_/g, ' '))}`,
        trabajos_realizados: rango, descripcion, fecha_apertura: a.toISOString(), fecha_inicio: a.toISOString(), fecha_cierre: t.toISOString(),
        horas_trabajo, creado_por: creadoPor,
      })
  if (error) throw error
}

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
    // estado: 'operativo' | 'en_mantenimiento' (en taller) | 'inoperativo'
    mutationFn: async ({ equipo, estado, hora, motivo, tecnico, sistema }) => {
      const parado = equipo.estado !== 'operativo' && equipo.estado !== 'stand_by' && !!equipo.inoperativo_desde
      if (estado !== 'operativo' && parado) { // taller <-> no operativo: la parada sigue desde la misma hora
        const { error } = await supabase.from('equipos')
          .update({ estado, motivo_inop: motivo?.trim() || equipo.motivo_inop || null, tecnico_inop: tecnico?.trim() || equipo.tecnico_inop || null }).eq('id', equipo.id)
        if (error) throw error
        if (sistema) { // cambia el sistema de la OT abierta de esta parada
          const { error: e3 } = await supabase.from('ordenes_trabajo').update({ sistema })
            .eq('equipo_id', equipo.id).eq('creado_por', OT_VIVO).in('estado', ['abierta', 'en_proceso', 'pendiente'])
          if (e3) throw e3
        }
        return
      }
      const t = new Date(hora)
      if (isNaN(t) || t > new Date(Date.now() + 120_000)) throw new Error('La hora no puede ser futura')
      if (estado !== 'operativo') {
        const m = motivo?.trim() || null
        const tc = tecnico?.trim() || null
        const { error } = await supabase.from('equipos')
          .update({ estado, inoperativo_desde: t.toISOString(), motivo_inop: m, tecnico_inop: tc }).eq('id', equipo.id)
        if (error) throw error
        // la parada queda como OT abierta; se cierra sola al volver a operativo (o al cerrarla en la PC)
        const { error: e2 } = await supabase.from('ordenes_trabajo').insert({
          equipo_id: equipo.id, tipo: 'correctivo', estado: 'en_proceso', aplica_dm: true, sistema: sistema || 'OTROS',
          titulo: `Parada: ${m || (estado === 'en_mantenimiento' ? 'en taller' : 'no operativo')}`,
          fecha_apertura: t.toISOString(), fecha_inicio: t.toISOString(), creado_por: OT_VIVO,
          descripcion: await obsPendientes(equipo.codigo),
        })
        if (e2) throw e2
        return
      }
      if (equipo.inoperativo_desde) {
        if (!(t > new Date(equipo.inoperativo_desde))) throw new Error(`Debe ser después de ${new Date(equipo.inoperativo_desde).toLocaleString('es-PE')}`)
        await cerrarParada(equipo, t, OT_VIVO, motivo?.trim())
      }
      const { error } = await supabase.from('equipos').update({ estado: 'operativo', inoperativo_desde: null, motivo_inop: null, tecnico_inop: null }).eq('id', equipo.id)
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
