import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from './useKpis'
import { parseWorkbook, normCodigo } from '../lib/repuestos'

const COLS_GDS = 'franquicia,codigo,codigo_norm,descripcion,stock_gds,en_pedido,stock_asignado,precio_usd,ubicacion,actualizado'

export function useCatalogoGds() {
  return useQuery({
    queryKey: ['repuestos', 'gds'],
    queryFn: () => fetchAll(() => supabase.from('repuestos_gds').select(COLS_GDS).order('codigo_norm')),
    staleTime: 30 * 60 * 1000,
  })
}

export function useCriticos() {
  return useQuery({
    queryKey: ['repuestos', 'criticos'],
    queryFn: () => fetchAll(() => supabase.from('repuestos_criticos').select('*').order('part_number')),
    staleTime: 30 * 60 * 1000,
  })
}

// Autocompletar en OTs: búsqueda en el servidor para no bajar todo el catálogo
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

async function reemplazar(tabla, filas, onConflict, inicio, onProgreso) {
  for (let i = 0; i < filas.length; i += 1000) {
    const lote = filas.slice(i, i + 1000).map(f => ({ ...f, actualizado: inicio }))
    const { error } = await supabase.from(tabla).upsert(lote, { onConflict })
    if (error) throw error
    onProgreso?.(tabla, Math.min(i + 1000, filas.length), filas.length)
  }
  // solo después de subir todo: borrar lo que ya no viene en el Excel
  const { error } = await supabase.from(tabla).delete().lt('actualizado', inicio)
  if (error) throw error
}

const BUCKET = 'repuestos'
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }

// Sube cada imagen una sola vez (nombre = hash del contenido) y deja en c.imagen la ruta en Storage
async function subirImagenes(wb, criticos, onProgreso) {
  const { data: existentes } = await supabase.storage.from(BUCKET).list('img', { limit: 10000 })
  const ya = new Set((existentes ?? []).map(o => `img/${o.name}`))
  const rutas = new Map() // ruta zip → ruta storage
  for (const zipPath of new Set(criticos.map(c => c.imagen).filter(Boolean))) {
    const bytes = wb.files[zipPath]?.content
    if (!bytes) continue
    const ext = zipPath.split('.').pop().toLowerCase()
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))].map(b => b.toString(16).padStart(2, '0')).join('')
    rutas.set(zipPath, { dest: `img/${hash}.${ext}`, bytes, ext })
  }
  const pendientes = [...rutas.values()].filter(r => !ya.has(r.dest))
  let n = 0
  for (let i = 0; i < pendientes.length; i += 6) {
    await Promise.all(pendientes.slice(i, i + 6).map(async r => {
      const { error } = await supabase.storage.from(BUCKET)
        .upload(r.dest, new Blob([r.bytes], { type: MIME[r.ext] ?? 'application/octet-stream' }), { upsert: true })
      if (error) throw error
      onProgreso?.('imagenes', ++n, pendientes.length)
    }))
  }
  for (const c of criticos) c.imagen = rutas.get(c.imagen)?.dest ?? null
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

export function useImportarExcel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, onProgreso }) => {
      const XLSX = await import('xlsx')
      const wb = XLSX.read(await file.arrayBuffer(), { bookFiles: true })
      const { gds, criticos } = parseWorkbook(XLSX, wb)
      const inicio = new Date().toISOString()
      if (criticos?.length) await subirImagenes(wb, criticos, onProgreso)
      if (gds?.length) await reemplazar('repuestos_gds', gds, 'franquicia,codigo', inicio, onProgreso)
      if (criticos?.length) await reemplazar('repuestos_criticos', criticos, 'part_number', inicio, onProgreso)
      return { gds: gds?.length ?? 0, criticos: criticos?.length ?? 0 }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}
