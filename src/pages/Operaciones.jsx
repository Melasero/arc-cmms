import { useState } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { EmptyState } from '../components/ui/Card'
import { useObservaciones } from '../hooks/useObservaciones'
import { ObsCard } from './Observaciones'

const LINK = `${window.location.origin}/arc-cmms/operaciones-movil`

// Observaciones enviadas por Operaciones desde su link del celular
export default function Operaciones() {
  const { data = [], isLoading } = useObservaciones(null)
  const [ver, setVer] = useState('pend')
  const ops = data.filter(o => o.area === 'operaciones')
  const FILTROS = [
    ['pend', 'Pendientes', ops.filter(o => !o.levantada)],
    ['lev', 'Levantadas', ops.filter(o => o.levantada)],
    ['todas', 'Todas', ops],
  ]
  const lista = FILTROS.find(f => f[0] === ver)[2]

  return (
    <div className="space-y-4">
      <PageHeader title="Operaciones" subtitle="Observaciones enviadas desde el link de Operaciones" />
      <p className="text-sm text-slate-600">
        Link para celular: <a href={LINK} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">{LINK}</a>
      </p>
      <div className="flex gap-2">
        {FILTROS.map(([k, l, arr]) => (
          <button key={k} onClick={() => setVer(k)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-semibold cursor-pointer ${ver === k ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
            {l} ({arr.length})
          </button>
        ))}
      </div>
      {isLoading ? <p className="text-slate-500">Cargando…</p>
        : !lista.length ? <EmptyState title="Sin observaciones" text="Aquí llegan las observaciones que envía Operaciones." />
        : (
          <div className="grid gap-3 lg:grid-cols-2">
            {lista.map(o => (
              <div key={o.id} className="space-y-1">
                <p className="text-sm font-bold text-slate-900">{o.equipo?.codigo ?? '—'} <span className="font-normal text-slate-500">{o.equipo?.nombre}</span></p>
                <ObsCard obs={o} />
              </div>
            ))}
          </div>
        )}
    </div>
  )
}
