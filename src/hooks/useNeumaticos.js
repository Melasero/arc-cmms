import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

// Parámetros del Excel NEU_PARAMETROS
export const NEU_PARAMS = {
  retiro: 8,    // mm — retirar neumático
  alerta: 14,   // mm — alerta, próximo a vencer
  nuevo: 33,    // mm — neumático nuevo delantero (pendiente confirmar)
  nuevoPost: 36, // mm — neumático nuevo posterior
}

// Clasifica una medida en mm
export function cocadaStatus(mm) {
  if (mm == null) return 'sin_dato'
  if (mm <= NEU_PARAMS.retiro) return 'retiro'
  if (mm <= NEU_PARAMS.alerta) return 'alerta'
  return 'ok'
}

// Retorna el mínimo entre externo e interno (ignora null); si ambos null retorna null
export function minCocada(externo, interno) {
  const vals = [externo, interno].filter(v => v != null)
  if (vals.length === 0) return null
  return Math.min(...vals)
}

// Rendimiento de un neumático desde su último cambio.
// shortcut: el cambio se detecta cuando la cocada sube ≥5 mm entre mediciones; si un día se registran cambios explícitos, usar esos.
export function rendimientoPos(filas, keyE, keyI, nuevo = NEU_PARAMS.nuevo) {
  const serie = [...filas].sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
    .map(r => ({ fecha: r.fecha, horometro: r.horometro, mm: minCocada(r[keyE], r[keyI]) }))
    .filter(x => x.mm != null)
  if (!serie.length) return null
  let ini = 0
  for (let i = 1; i < serie.length; i++) if (serie[i].mm - serie[i - 1].mm >= 5) ini = i
  const a = serie[ini], b = serie[serie.length - 1]
  const usado = Math.round((a.mm - b.mm) * 10) / 10
  const dias = Math.round((new Date(b.fecha) - new Date(a.fecha)) / 864e5)
  const horas = a.horometro != null && b.horometro != null ? b.horometro - a.horometro : null
  const [uso, unidad] = horas != null ? [horas, 'h'] : [dias, 'días']
  const porMm = usado > 0 && uso > 0 ? uso / usado : null
  return {
    desde: a.fecha, cambio: ini > 0, mmRetiro: ini > 0 ? serie[ini - 1].mm : null, unaSola: ini === serie.length - 1, mmIni: a.mm, mmAct: b.mm, usado, dias, horas, unidad, porMm,
    vida: porMm ? Math.round(porMm * (nuevo - NEU_PARAMS.retiro)) : null,
    queda: porMm ? Math.max(0, Math.round(porMm * (b.mm - NEU_PARAMS.retiro))) : null,
  }
}

export function useNeuCocada() {
  return useQuery({
    queryKey: ['neu_cocada'],
    queryFn: async () => {
      // Última medición por equipo
      const { data, error } = await supabase
        .from('neu_cocada')
        .select(`*, equipo:equipos(id,codigo,nombre,tipo,placa,linea,horas_uso,fecha_horometro)`)
        .order('fecha', { ascending: false })
      if (error) throw error
      // Keep only the latest entry per equipo
      const seen = new Set()
      const latest = []
      for (const row of data ?? []) {
        const key = row.equipo_id
        if (!seen.has(key)) { seen.add(key); latest.push(row) }
      }
      return latest
    },
  })
}

export function useNeuHistorial(equipoId) {
  return useQuery({
    queryKey: ['neu_historial', equipoId],
    enabled: !!equipoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('neu_cocada')
        .select('*')
        .eq('equipo_id', equipoId)
        .order('fecha', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

export function useEditarMedicionNeu() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...cambios }) => {
      const { data, error } = await supabase.from('neu_cocada').update(cambios).eq('id', id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('No se pudo guardar (sin permiso de edición)')
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['neu_cocada'] }); qc.invalidateQueries({ queryKey: ['neu_historial'] }) },
  })
}

export function useRegistrarCocada() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload) => {
      const { error } = await supabase.from('neu_cocada').insert(payload)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['neu_cocada'] }),
  })
}
