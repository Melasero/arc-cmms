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
    .map(r => ({ fecha: r.fecha, horometro: r.horometro, est: r.horoEst, mm: minCocada(r[keyE], r[keyI]) }))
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
    horasEst: horas != null && !!(a.est || b.est),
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

// Horómetro estimado en una fecha a partir de lecturas conocidas [{fecha, horometro}]:
// interpola entre las dos lecturas que la rodean; fuera del rango usa el ritmo del tramo más cercano.
export function horoEn(puntos, fecha) {
  const dia = (f) => +new Date(String(f).slice(0, 10))
  const porDia = new Map()
  for (const x of puntos) {
    const t = dia(x.fecha), h = Number(x.horometro)
    if (x.horometro == null || isNaN(t) || isNaN(h)) continue
    porDia.set(t, Math.max(porDia.get(t) ?? -Infinity, h))
  }
  const p = [...porDia].map(([t, h]) => ({ t, h })).sort((a, b) => a.t - b.t)
  const t = dia(fecha)
  const exacto = p.find(x => x.t === t)
  if (exacto) return exacto.h
  if (p.length < 2) return null
  let i = p.findIndex(x => x.t > t)
  if (i === -1) i = p.length - 1
  if (i === 0) i = 1
  const a = p[i - 1], b = p[i]
  return Math.max(0, Math.round(a.h + (b.h - a.h) * (t - a.t) / (b.t - a.t)))
}

// Lecturas de horómetro conocidas del equipo: cierre de cada OT que lo registró (PMs)
export function useHoroPuntos(equipoId) {
  return useQuery({
    queryKey: ['horo_puntos', equipoId],
    enabled: !!equipoId,
    queryFn: async () => {
      const { data, error } = await supabase.from('ordenes_trabajo')
        .select('fecha_inicio, horometro_cierre')
        .eq('equipo_id', equipoId)
        .not('horometro_cierre', 'is', null)
      if (error) throw error
      return (data ?? []).map(o => ({ fecha: o.fecha_inicio, horometro: o.horometro_cierre }))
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
