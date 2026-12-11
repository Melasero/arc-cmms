import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { inicioTurno, horarios } from '../lib/cuaderno'


export function usePartesTurno() {
  return useQuery({
    queryKey: ['partes_turno'],
    queryFn: async () => {
      const { data, error } = await supabase.from('partes_turno').select('*')
        .order('fecha', { ascending: false }).order('turno').limit(60)
      if (error) throw error
      return data ?? []
    },
  })
}

// Guarda el parte y lo distribuye: OTs cerradas, control de frenos y observaciones del equipo.
// idDe: { 'ARC-001': equipo_id, ... }
export function useGuardarParte() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ fecha, turno, trabajos, pendientes, idDe }) => {
      const t0 = inicioTurno(fecha, turno)
      const etiqueta = `turno ${turno === 'NOCHE' ? 'noche' : 'día'} ${fecha.split('-').reverse().join('/')}`

      // 1. El parte primero: unique(fecha, turno) evita duplicar OTs si se guarda dos veces
      const { error: e0 } = await supabase.from('partes_turno').insert({ fecha, turno, trabajos, pendientes })
      if (e0) throw new Error(e0.code === '23505' ? `El ${etiqueta} ya estaba guardado` : e0.message)

      // 2. OTs cerradas, repartidas en el horario del turno
      const hs = horarios(trabajos, fecha, turno)
      const ots = trabajos.map((t, i) => {
        const extra = [
          t.posiciones.length && `Neumáticos pos. ${t.posiciones.join(', ')}`,
          t.frenos && 'Regulación de frenos',
          t.canibalizadaDe && `Pieza canibalizada de ${t.canibalizadaDe}`,
        ].filter(Boolean)
        return {
          equipo_id: idDe[t.equipo], tecnico_id: null, tipo: t.tipo, aplica_dm: t.aplicaDm, estado: 'cerrada',
          titulo: t.descripcion.slice(0, 120), sistema: t.sistema,
          trabajos_realizados: [t.descripcion, ...extra].join(' · '),
          fecha_apertura: hs[i].ini.toISOString(), fecha_inicio: hs[i].ini.toISOString(),
          fecha_cierre: hs[i].fin.toISOString(),
          horas_trabajo: t.horas, creado_por: `Cuaderno ${etiqueta}`,
        }
      })
      if (ots.length) { const { error } = await supabase.from('ordenes_trabajo').insert(ots); if (error) throw error }

      // 3. Control de frenos
      const frenos = trabajos.filter((t) => t.frenos).map((t) => ({
        equipo_id: idDe[t.equipo], fecha: t0.toISOString(), resultado: 'aprobado', observaciones: `Regulación de frenos — cuaderno ${etiqueta}`,
      }))
      if (frenos.length) { const { error } = await supabase.from('frenos_registros').insert(frenos); if (error) throw error }

      // 4. Observaciones: pendientes y piezas retiradas (en el equipo donante)
      const obs = [
        ...pendientes.map((p) => ({ equipo_id: idDe[p.equipo], descripcion: `Pendiente (${etiqueta}): ${p.descripcion}` })),
        ...trabajos.filter((t) => t.canibalizadaDe).map((t) => ({
          equipo_id: idDe[t.canibalizadaDe], descripcion: `Pieza retirada para ${t.equipo} (${etiqueta}): ${t.descripcion}`,
        })),
      ].map((o) => ({ ...o, fotos: [], fecha: new Date().toISOString() }))
      if (obs.length) { const { error } = await supabase.from('observaciones').insert(obs); if (error) throw error }

      return { ots: ots.length, frenos: frenos.length, obs: obs.length }
    },
    onSuccess: () => {
      for (const k of ['partes_turno', 'ordenes', 'kpis', 'frenos_registros', 'observaciones']) qc.invalidateQueries({ queryKey: [k] })
    },
  })
}
