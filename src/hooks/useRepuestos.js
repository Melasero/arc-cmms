import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from './useKpis'
import { normCodigo } from '../lib/repuestos'
import { comprimirImagen } from '../lib/imagen'

const BUCKET = 'repuestos'
const MAX_IMG = 500 * 1024

export function useCriticos() {
  return useQuery({
    queryKey: ['repuestos', 'criticos'],
    queryFn: () => fetchAll(() => supabase.from('repuestos_criticos').select('*').order('part_number')),
    staleTime: 30 * 60 * 1000,
  })
}

// Solo las filas GDS de los part numbers críticos (no se baja el catálogo completo)
export function useGdsDe(codigos) {
  const unicos = [...new Set(codigos)].sort()
  return useQuery({
    queryKey: ['repuestos', 'gds-de', unicos],
    enabled: unicos.length > 0,
    queryFn: async () => {
      const out = []
      for (let i = 0; i < unicos.length; i += 100) {
        const { data, error } = await supabase.from('repuestos_gds')
          .select('codigo_norm,stock_gds,precio_usd,ubicacion').in('codigo_norm', unicos.slice(i, i + 100))
        if (error) throw error
        out.push(...data)
      }
      return out
    },
    staleTime: 30 * 60 * 1000,
  })
}

// Autocompletar en OTs y backlogs: búsqueda en el servidor
export function useBuscarRepuesto(q) {
  const limpio = q.replace(/[,()%*\\]/g, ' ').trim()
  return useQuery({
    queryKey: ['repuestos', 'buscar', limpio],
    enabled: limpio.length >= 2,
    queryFn: async () => {
      const cod = normCodigo(limpio)
      const { data, error } = await supabase.from('repuestos_gds')
        .select('codigo,codigo_norm,descripcion,stock_gds,precio_usd,franquicia')
        .or(`codigo_norm.ilike.%${cod}%,descripcion.ilike.%${limpio}%`)
        .order('stock_gds', { ascending: false })
        .limit(20)
      if (error) throw error
      return data
    },
    staleTime: 5 * 60 * 1000,
  })
}

export function useAgregarCritico() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ part_number, descripcion }) => {
      const pn = normCodigo(part_number)
      if (!pn) throw new Error('Falta el part number')
      const { error } = await supabase.from('repuestos_criticos').insert({ part_number: pn, descripcion: descripcion.trim() })
      if (error?.code === '23505') throw new Error(`${pn} ya está en la lista de críticos`)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos', 'criticos'] }),
  })
}

// Comprime (máx. 900 px, JPEG) y rechaza lo que siga pesando más de 500 KB
export function useSubirImagenCritico() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ part_number, file }) => {
      if (!file.type?.startsWith('image/')) throw new Error('El archivo no es una imagen')
      const img = await comprimirImagen(file, 900, 0.75)
      if (img.size > MAX_IMG) throw new Error(`La imagen pesa ${Math.round(img.size / 1024)} KB después de comprimirla (máx. 500 KB)`)
      const ruta = `img/${part_number}-${Date.now()}.${img.name.split('.').pop().toLowerCase()}`
      const up = await supabase.storage.from(BUCKET).upload(ruta, img, { contentType: img.type })
      if (up.error) throw up.error
      const { error } = await supabase.from('repuestos_criticos').update({ imagen: ruta }).eq('part_number', part_number)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos', 'criticos'] }),
  })
}

// URLs firmadas (1 h) para mostrar las imágenes del bucket privado
export function useImagenesRepuestos(rutas) {
  const unicas = [...new Set(rutas.filter(Boolean))].sort()
  return useQuery({
    queryKey: ['repuestos', 'imagenes', unicas],
    enabled: unicas.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unicas, 3600)
      if (error) throw error
      return Object.fromEntries(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]))
    },
    staleTime: 50 * 60 * 1000,
  })
}
