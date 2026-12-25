import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from './useKpis'
import { useGdsDe } from './useRepuestos'
import { hacerPrecioDe, medianasAceite, medianasFiltros, parte, preciosDe } from '../lib/costos'
import { normCodigo } from '../lib/repuestos'

// items: [{ cod, desc }]. precioDe(cod, desc) → { precio, de: 'propio' | 'catalogo' | 'parecido' } o null
export function usePrecios(items) {
  const codigos = items.flatMap(({ cod, desc }) => [normCodigo(cod), normCodigo(cod).toUpperCase(), parte(desc)]).filter(Boolean)
  const gds = useGdsDe(codigos)
  const propios = useQuery({
    queryKey: ['precios', 'propios'],
    // en config hay secretos: nunca leerla sin este filtro
    queryFn: () => fetchAll(() => supabase.from('config').select('clave,valor').like('clave', 'precio:%').order('clave')),
    staleTime: 5 * 60 * 1000,
  })
  const filtros = useQuery({
    queryKey: ['precios', 'filtros'],
    queryFn: () => fetchAll(() => supabase.from('repuestos_gds').select('descripcion,precio_usd').gt('precio_usd', 0)
      .or('descripcion.ilike.%filt%,descripcion.ilike.%separa%,descripcion.ilike.aceite%,descripcion.ilike.balde%').order('franquicia').order('codigo')),
    staleTime: 6 * 60 * 60 * 1000,
  })
  const precioDe = useMemo(() => hacerPrecioDe({
    propios: new Map((propios.data ?? []).map((f) => [f.clave.slice('precio:'.length), Number(f.valor)])),
    catalogo: new Map([...preciosDe(gds.data ?? [])].map(([c, p]) => [String(c).toUpperCase(), p])),
    parecidos: new Map([...medianasFiltros(filtros.data ?? []), ...medianasAceite(filtros.data ?? [])]),
  }), [propios.data, gds.data, filtros.data])
  return { precioDe, listo: !propios.isLoading && !filtros.isLoading && !gds.isLoading, error: propios.error || filtros.error || gds.error }
}

// precio: null = borrar el precio escrito a mano
export function useGuardarPrecio() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ clave, precio }) => {
      const n = Number(precio)
      if (precio != null && !(n > 0 && n <= 100000)) throw new Error('Escribe un precio mayor a 0 y hasta 100 000')
      const k = `precio:${clave}`, t = supabase.from('config')
      const { error } = await (precio == null ? t.delete().eq('clave', k) : t.upsert({ clave: k, valor: String(n) }))
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['precios', 'propios'] }),
  })
}
