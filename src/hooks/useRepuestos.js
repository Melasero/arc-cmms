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

export function useImportarExcel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, onProgreso }) => {
      const XLSX = await import('xlsx')
      const { gds, criticos } = parseWorkbook(XLSX, XLSX.read(await file.arrayBuffer()))
      const inicio = new Date().toISOString()
      if (gds?.length) await reemplazar('repuestos_gds', gds, 'franquicia,codigo', inicio, onProgreso)
      if (criticos?.length) await reemplazar('repuestos_criticos', criticos, 'part_number', inicio, onProgreso)
      return { gds: gds?.length ?? 0, criticos: criticos?.length ?? 0 }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}
