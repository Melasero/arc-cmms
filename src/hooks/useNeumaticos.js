import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { esLlanta } from '../lib/pedidos'
import { simular } from '../lib/desgaste'
import { horasFlota } from '../lib/pedirLlantas'
import { usoDiario } from '../lib/programaPM'

// Parámetros del Excel NEU_PARAMETROS
export const NEU_PARAMS = {
  retiro: 8,    // mm — retirar neumático
  alerta: 14,   // mm — alerta, próximo a vencer
  nuevo: 25,    // mm — neumático nuevo delantero (pos 1 y 2): viene de 23 a 25
  nuevoPost: 36, // mm — neumático nuevo posterior: viene de 33 a 36
}

// Cocada de nuevo según la posición: P1 y P2 son delanteros
export const cocadaNueva = (label) => (label === 'P1' || label === 'P2' ? NEU_PARAMS.nuevo : NEU_PARAMS.nuevoPost)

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
// modo 'dias': por fechas · modo 'horas': solo con el horómetro registrado en las mediciones (sin estimar).
// shortcut: el cambio se detecta cuando la cocada sube ≥5 mm entre mediciones; si un día se registran cambios explícitos, usar esos.
export function rendimientoPos(filas, keyE, keyI, nuevo = NEU_PARAMS.nuevo, modo = 'dias') {
  let serie = [...filas].sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
    .map(r => ({ fecha: r.fecha, horometro: r.horometro, mm: minCocada(r[keyE], r[keyI]) }))
    .filter(x => x.mm != null)
  if (!serie.length) return null
  // Se mide desde la fecha más reciente con la mayor cocada: un cambio (sube ≥5 mm) o una medición que iguala/supera ese punto lo reinicia.
  let ini = 0, cam = 0
  for (let i = 1; i < serie.length; i++) {
    if (serie[i].mm - serie[i - 1].mm >= 5) ini = cam = i
    else if (serie[i].mm >= serie[ini].mm) ini = i
  }
  const cambio = cam > 0, mmRetiro = cambio ? serie[cam - 1].mm : null
  const mmUlt = serie[serie.length - 1].mm
  serie = serie.slice(ini)
  if (modo === 'horas') serie = serie.filter(x => x.horometro != null)
  if (serie.length < 2) return { cambio, mmRetiro, desde: serie[0]?.fecha, faltan: 2 - serie.length }
  const a = serie[0], b = serie[serie.length - 1]
  const usado = Math.round((a.mm - b.mm) * 10) / 10
  const uso = modo === 'horas' ? b.horometro - a.horometro : Math.round((new Date(b.fecha) - new Date(a.fecha)) / 864e5)
  const porMm = usado > 0 && uso > 0 ? uso / usado : null
  return {
    desde: a.fecha, hasta: b.fecha, cambio, mmRetiro, hIni: a.horometro, hFin: b.horometro, mmIni: a.mm, mmAct: b.mm, usado, uso, porMm,
    vida: porMm ? Math.round(porMm * (nuevo - NEU_PARAMS.retiro)) : null,
    queda: porMm ? Math.max(0, Math.round(porMm * (mmUlt - NEU_PARAMS.retiro))) : null,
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
        .order('fecha', { ascending: false }).order('created_at', { ascending: false })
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

// Cocada estimada a hoy por equipo (no guarda nada). Se recalcula sola con cada medición u horómetro nuevo
// Suma uso (h/día por equipo), anio (hace un año) y horasAnio (h de los volquetes desde entonces) para saber cuándo pedir llantas
export function useNeuSimulado(activo) {
  return useQuery({
    queryKey: ['neu_cocada', 'simulado'],
    enabled: activo,
    refetchOnMount: 'always',
    queryFn: async () => {
      const hace = (d) => new Date(Date.now() - d * 864e5).toISOString()
      const desde = hace(200), anio = hace(365)
      const [h, e, o] = await Promise.all([
        supabase.from('neu_cocada').select('*'),
        supabase.from('equipos').select('id,codigo,tipo,linea,estado,inoperativo_desde,horas_uso,fecha_horometro'),
        supabase.from('ordenes_trabajo').select('equipo_id,tipo,fecha_cierre,horometro_cierre').not('horometro_cierre', 'is', null).gte('fecha_cierre', anio),
      ])
      const error = h.error || e.error || o.error
      if (error) throw error
      const ots = o.data.filter((x) => Date.parse(x.fecha_cierre) >= Date.parse(desde))
      return {
        ...simular(h.data, e.data, ots, new Date().toLocaleDateString('sv')),
        uso: usoDiario(ots.filter((x) => x.tipo === 'preventivo')),
        anio: anio.slice(0, 10), horasAnio: horasFlota(o.data.filter((x) => x.tipo === 'preventivo'), e.data, anio.slice(0, 10)),
      }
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

export function useEliminarMedicionNeu() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      const { data, error } = await supabase.from('neu_cocada').delete().eq('id', id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('No se pudo eliminar (sin permiso de borrado)')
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
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['neu_cocada'] }); qc.invalidateQueries({ queryKey: ['neu_historial'] }) },
  })
}

// Stock de neumáticos nuevos: { delantero|posterior|motoniveladora|minicargador: { cantidad } }
export function useNeuStock() {
  return useQuery({
    queryKey: ['neu_stock'],
    queryFn: async () => {
      // Manda lo contado a mano en Neumáticos (neu_stock); motoniveladora y minicargador sin fila ahí salen del almacén (solo lectura)
      const [{ data, error }, alm] = await Promise.all([
        supabase.from('neu_stock').select('tipo,cantidad,actualizado'),
        supabase.from('repuestos_gds').select('descripcion,stock_gds').eq('en_almacen', true).ilike('descripcion', '%llanta%'),
      ])
      if (error || alm.error) throw error || alm.error
      const enAlmacen = (t) => alm.data.reduce((s, r) => s + (esLlanta(r.descripcion, t) ? Number(r.stock_gds) || 0 : 0), 0)
      const alma = (t) => ({ cantidad: enAlmacen(t), almacen: true })
      return { motoniveladora: alma('motoniveladora'), minicargador: alma('minicargador'), ...Object.fromEntries(data.map(r => [r.tipo, r])) }
    },
    retry: false,
  })
}

export function useEditarNeuStock() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ tipo, cantidad }) => {
      const { data, error } = await supabase.from('neu_stock').update({ cantidad, actualizado: new Date().toISOString() }).eq('tipo', tipo).select('tipo')
      if (error) throw error
      if (!data?.length) throw new Error('No se pudo guardar (sin permiso de edición)')
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['neu_stock'] }),
  })
}
