import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchDatos, horasUnion } from './useKpis'
import { r1 } from '../lib/disponibilidad'
import { esEngraseOT } from './useMantenimiento'

const H = 3600000
const ABIERTAS = new Set(['abierta', 'en_proceso', 'pendiente'])
const NO_OPERATIVO = new Set(['fuera_servicio', 'en_mantenimiento', 'inoperativo'])

// Mismos datos (y caché) que el Dashboard: equipos + OTs
export const useDatosCmms = () => useQuery({ queryKey: ['kpis'], queryFn: fetchDatos, staleTime: 1000 * 60 * 2 })

// Estado de cada equipo en el CMMS para un día 'YYYY-MM-DD' → { [codigo]: { equipo, estado, ots, prolongada, horas, dmCmms } }
export function estadoCmms({ equipos, ordenes }, fecha) {
  const now = Date.now()
  const [y, m, d] = fecha.split('-').map(Number)
  const a = new Date(y, m - 1, d).getTime()
  const b = Math.min(new Date(y, m - 1, d + 1).getTime(), now)
  const cap = Math.max(0, (b - a) / H)
  const out = {}
  for (const e of equipos) {
    const iv = [], ots = []
    for (const o of ordenes) {
      const ini = o.fecha_inicio ?? o.fecha_apertura
      if (o.equipo_id !== e.id || o.estado === 'cancelada' || !ini || esEngraseOT(o)) continue // el engrase no es parada ni PM
      const s = +new Date(ini)
      const f = o.fecha_cierre ? +new Date(o.fecha_cierre) : ABIERTAS.has(o.estado) ? now : s + (o.horas_trabajo ?? 0) * H
      if (s < b && f > a) { if (o.aplica_dm !== false) iv.push([s, f]); ots.push({ numero: o.numero, tipo: o.tipo }) }
    }
    // Inoperatividad actual del equipo (solo sabemos desde cuándo, no el historial)
    if (NO_OPERATIVO.has(e.estado) && e.inoperativo_desde && +new Date(e.inoperativo_desde) < b) iv.push([+new Date(e.inoperativo_desde), now])
    const horas = cap ? horasUnion(iv, a, b) : 0
    out[e.codigo] = {
      equipo: e,
      estado: ots.some((o) => o.tipo === 'preventivo') ? 'En PM' : horas > 0 ? 'Inoperativo' : 'Operativo',
      ots,
      prolongada: cap > 0 && horas >= cap * 0.99 && iv.some(([s]) => s < a), // todo el día parado y venía de antes
      horas: r1(horas),
      dmCmms: cap ? r1((1 - horas / cap) * 100) : null,
    }
  }
  return out
}

export function useDiasConciliados() {
  return useQuery({
    queryKey: ['conciliacion_ops'],
    queryFn: async () => {
      const { data, error } = await supabase.from('conciliacion_ops').select('*').order('fecha', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

export function useGuardarDia() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (dia) => {
      const { error } = await supabase.from('conciliacion_ops').upsert({ ...dia, updated_at: new Date().toISOString() }, { onConflict: 'fecha' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['conciliacion_ops'] }),
  })
}
