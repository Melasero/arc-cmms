import { useQuery } from '@tanstack/react-query'

const BASE = import.meta.env.BASE_URL   // '/arc-cmms/' in prod, '/' in dev with --base

async function fetchJson(file) {
  // In dev the base is '/' so we look at '/data/file'; in prod '/arc-cmms/data/file'
  const url = `${BASE}data/${file}`
  const r = await fetch(url)
  if (!r.ok) throw new Error(`No se pudo cargar ${file} (${r.status})`)
  return r.json()
}

export function useDashboard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => Promise.all([
      fetchJson('kpis_globales.json'),
      fetchJson('equipos_kpis.json'),
      fetchJson('intervenciones.json'),
      fetchJson('tendencia_dm.json'),
      fetchJson('backlog.json'),
      fetchJson('meta.json'),
    ]).then(([globales, equipos, intervenciones, tendencia, backlog, meta]) => ({
      globales, equipos, intervenciones, tendencia, backlog, meta,
    })),
    staleTime: 1000 * 60 * 5,
    retry: 1,
  })

  return {
    globales:        data?.globales       ?? {},
    equipos:         data?.equipos        ?? [],
    intervenciones:  data?.intervenciones ?? [],
    tendencia:       data?.tendencia      ?? [],
    backlog:         data?.backlog        ?? [],
    meta:            data?.meta           ?? {},
    isLoading,
    error,
  }
}
