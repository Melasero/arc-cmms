import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { comprimirImagen } from '../lib/imagen'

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
    onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['backlog', v.backlog_id] }),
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
    onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['backlog', v.backlog_id] }),
  })
}

export function useUpdateRepuesto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, codigo, descripcion, cantidad }) => {
      const { error } = await supabase.from('backlog_repuestos').update({ codigo, descripcion, cantidad }).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['backlog', v.backlog_id] }),
  })
}

export function useToggleRechazo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, rechazado }) => {
      const { error } = await supabase.from('backlog_repuestos').update({ rechazado }).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['backlog', v.backlog_id] }),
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
