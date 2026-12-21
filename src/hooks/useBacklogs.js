import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useMemo } from 'react'
import { comprimirImagen } from '../lib/imagen'
import { fetchAll } from './useKpis'
import { useSolpeds, useSolpedHistorico, useIngresosTodos, useAlmacen, useSalidas, useSolpedControl, useAliasCodigos } from './useRepuestos'
import { resolverCodigos } from '../lib/stockAlmacen'
import { asignar, lineasGuia, seguimiento, solpedsApp, solpedsHistoricas, unirSolpeds } from '../lib/contraste'

export function useBacklogs() {
  return useQuery({
    queryKey: ['backlogs'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('backlogs')
        .select(`*, equipo:equipos(id,codigo,nombre,linea)`)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

export function useBacklogDetail(id) {
  return useQuery({
    queryKey: ['backlog', id],
    enabled: !!id,
    queryFn: async () => {
      const [bl, rep, fot] = await Promise.all([
        supabase.from('backlogs').select(`*, equipo:equipos(id,codigo,nombre)`).eq('id', id).single(),
        supabase.from('backlog_repuestos').select('*').eq('backlog_id', id).order('created_at'),
        supabase.from('backlog_fotos').select('*').eq('backlog_id', id).order('created_at'),
      ])
      if (bl.error) throw bl.error
      return { ...bl.data, repuestos: rep.data ?? [], fotos: fot.data ?? [] }
    },
  })
}

export function useCreateBacklog() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload) => {
      const { data, error } = await supabase.from('backlogs').insert(payload).select().single()
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['backlogs'] }),
  })
}

export function useUpdateBacklog() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...payload }) => {
      const { error } = await supabase.from('backlogs').update(payload).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: ['backlogs'] })
      qc.invalidateQueries({ queryKey: ['backlog', id] })
    },
  })
}

// Borra hijos primero (fotos en Storage + filas) para no depender de ON DELETE CASCADE
export function useDeleteBacklog() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      const { data: fotos } = await supabase.from('backlog_fotos').select('storage_path').eq('backlog_id', id)
      if (fotos?.length) await supabase.storage.from('backlog-fotos').remove(fotos.map(f => f.storage_path))
      for (const t of ['backlog_fotos', 'backlog_repuestos']) {
        const { error } = await supabase.from(t).delete().eq('backlog_id', id)
        if (error) throw error
      }
      const { error } = await supabase.from('backlogs').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['backlogs'] }),
  })
}

export function useAddRepuesto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ backlog_id, codigo, descripcion, cantidad }) => {
      const { error } = await supabase.from('backlog_repuestos').insert({ backlog_id, codigo, descripcion, cantidad })
      if (error) throw error
    },
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ['backlog', v.backlog_id] }); qc.invalidateQueries({ queryKey: ['backlogs', 'repuestos'] }) },
  })
}

export function useDeleteRepuesto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, backlog_id }) => {
      const { error } = await supabase.from('backlog_repuestos').delete().eq('id', id)
      if (error) throw error
      return { backlog_id }
    },
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ['backlog', v.backlog_id] }); qc.invalidateQueries({ queryKey: ['backlogs', 'repuestos'] }) },
  })
}

export function useUpdateRepuesto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, codigo, descripcion, cantidad }) => {
      const { error } = await supabase.from('backlog_repuestos').update({ codigo, descripcion, cantidad }).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ['backlog', v.backlog_id] }); qc.invalidateQueries({ queryKey: ['backlogs', 'repuestos'] }) },
  })
}

export function useToggleRechazo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, rechazado }) => {
      const { error } = await supabase.from('backlog_repuestos').update({ rechazado }).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ['backlog', v.backlog_id] }); qc.invalidateQueries({ queryKey: ['backlogs', 'repuestos'] }) },
  })
}

// Supabase Storage — bucket "backlog-fotos" debe crearse en el dashboard
export async function uploadFoto(backlogId, original) {
  const file = await comprimirImagen(original)
  const ext = file.name.split('.').pop()
  const path = `${backlogId}/${Date.now()}.${ext}`
  const { error: upErr } = await supabase.storage.from('backlog-fotos').upload(path, file)
  if (upErr) throw upErr
  const { data } = supabase.storage.from('backlog-fotos').getPublicUrl(path)
  const { error: dbErr } = await supabase.from('backlog_fotos').insert({
    backlog_id: backlogId, storage_path: path, nombre: file.name,
  })
  if (dbErr) throw dbErr
  return data.publicUrl
}

export async function deleteFoto(foto) {
  await supabase.storage.from('backlog-fotos').remove([foto.storage_path])
  await supabase.from('backlog_fotos').delete().eq('id', foto.id)
}

// ── Seguimiento: ¿llegó el repuesto del backlog? (SOLPED → guía → salida). Solo lectura ──
// Repuestos de todos los backlogs abiertos, con el equipo y la fecha de su backlog
export function useRepuestosBacklogs() {
  const bls = useBacklogs()
  const reps = useQuery({
    queryKey: ['backlogs', 'repuestos'],
    queryFn: () => fetchAll(() => supabase.from('backlog_repuestos').select('id,backlog_id,codigo,descripcion,cantidad,rechazado').order('created_at')),
  })
  return useMemo(() => {
    if (!bls.data || !reps.data) return undefined
    const porId = new Map(bls.data.map(b => [b.id, b]))
    return reps.data.flatMap(r => {
      const b = porId.get(r.backlog_id)
      return b && !r.rechazado && b.estado !== 'cancelado' ? [{ ...r, equipo: b.equipo?.codigo, fecha: b.fecha, backlog: b }] : []
    })
  }, [bls.data, reps.data])
}

// reps: [{ id, codigo, descripcion, equipo, fecha }] memorizado por quien llama → Map id → seguimiento (o null mientras carga)
export function useSeguimiento(reps) {
  const app = useSolpeds(), hist = useSolpedHistorico(), ing = useIngresosTodos(), alm = useAlmacen(), sal = useSalidas(), ctl = useSolpedControl(), ali = useAliasCodigos()
  const solpeds = useMemo(() => app.data && ing.data && (hist.data || hist.error)
    ? asignar(unirSolpeds(solpedsApp(app.data), solpedsHistoricas(hist.data ?? [])), lineasGuia(ing.data), ctl.data ?? []) : null,
  [app.data, hist.data, hist.error, ing.data, ctl.data])
  return useMemo(() => {
    if (!reps || !solpeds || !alm.data || !sal.data || !ali.data) return null
    const { fila, vigente } = resolverCodigos(alm.data, ali.data)
    const stock = new Map([...fila].map(([k, g]) => [k, g.stock_gds ?? 0]))
    return seguimiento(reps, solpeds, stock, sal.data, vigente)
  }, [reps, solpeds, alm.data, sal.data, ali.data])
}
