import { useEffect, useState } from 'react'
import { Search, X, MapPin, Package } from 'lucide-react'
import { useImagenesRepuestos } from '../../hooks/useRepuestos'
import { normCodigo } from '../../lib/repuestos'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

// Busca por código, descripción o ubicación; varias palabras = todas deben estar (ej. "faro pirata")
const coincide = (f, palabras) => {
  const txt = `${normCodigo(f.codigo)} ${f.codigo} ${f.descripcion ?? ''} ${f.ubicacion ?? ''}`.toLowerCase()
  return palabras.every(p => txt.includes(p))
}

// Tarjeta al lado de los KPI: al escribir se abre la búsqueda en pantalla completa
export function BuscadorRapido({ items }) {
  const [q, setQ] = useState('')
  const [ampliada, setAmpliada] = useState(null)
  const palabras = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const abierto = palabras.length > 0
  const res = abierto ? items.filter(f => coincide(f, palabras)).sort((a, b) => b.stock - a.stock).slice(0, 60) : []
  const urls = useImagenesRepuestos(res.map(f => f.imagen).filter(Boolean)).data ?? {}
  const cerrar = () => { setQ(''); setAmpliada(null) }
  useEffect(() => {
    if (!abierto) return
    const k = (e) => e.key === 'Escape' && (ampliada ? setAmpliada(null) : cerrar())
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [abierto, ampliada])

  const input = (grande) => (
    <div className="relative">
      <Search size={grande ? 22 : 18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
      <input value={q} onChange={e => setQ(e.target.value)} autoFocus={grande} aria-label="Buscar repuesto"
        placeholder="Buscar repuesto: código, nombre o ubicación"
        className={`w-full rounded-xl border border-slate-300 bg-white outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 ${grande ? 'pl-11 pr-4 py-3 text-lg' : 'pl-10 pr-3 py-2.5 text-sm'}`} />
    </div>
  )

  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-center gap-2 shadow-sm">
        <p className="text-sm font-medium text-slate-500">Buscar repuesto</p>
        {!abierto && input(false)}
      </div>
      {abierto && (
        <div className="fixed inset-0 z-50 bg-slate-50 flex flex-col" role="dialog" aria-modal="true" aria-label="Búsqueda de repuestos">
          <div className="border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
            <div className="mx-auto max-w-6xl flex items-center gap-3">
              <div className="flex-1">{input(true)}</div>
              <button type="button" onClick={cerrar} aria-label="Cerrar búsqueda"
                className="rounded-xl p-3 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"><X size={22} /></button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8">
            <div className="mx-auto max-w-6xl">
              <p className="mb-4 text-sm text-slate-500">{res.length === 60 ? 'Primeros 60 resultados' : `${res.length} resultado${res.length === 1 ? '' : 's'}`}</p>
              {!res.length && <p className="py-16 text-center text-slate-500">No se encontró “{q.trim()}” en almacén.</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {res.map(f => (
                  <article key={f.key} className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                    <button type="button" disabled={!urls[f.imagen]} onClick={() => setAmpliada(f)}
                      className={`${urls[f.imagen] ? 'aspect-[4/3]' : 'h-10'} bg-slate-100 flex items-center justify-center enabled:cursor-zoom-in`} aria-label={urls[f.imagen] ? `Ampliar foto de ${f.codigo}` : `${f.codigo} sin foto`}>
                      {urls[f.imagen]
                        ? <img src={urls[f.imagen]} alt={f.descripcion} loading="lazy" className="w-full h-full object-contain bg-white" />
                        : <span className="flex items-center gap-1.5 text-slate-400 text-xs"><Package size={16} aria-hidden />Sin foto</span>}
                    </button>
                    <div className="p-4 flex flex-col gap-2 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-mono text-lg font-bold text-slate-900 break-all">{f.codigo}</p>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-bold tabular-nums ${f.stock > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{nf(f.stock)}</span>
                      </div>
                      <p className="text-sm text-slate-700 leading-snug">{f.descripcion}</p>
                      <p className={`mt-auto inline-flex items-center gap-1.5 text-base font-semibold ${f.ubicacion ? 'text-sky-700' : 'text-slate-400'}`}>
                        <MapPin size={18} aria-hidden />{f.ubicacion || 'Sin ubicación'}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
          {ampliada && (
            <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-4" onClick={() => setAmpliada(null)}>
              <img src={urls[ampliada.imagen]} alt={ampliada.descripcion} className="max-h-[80vh] max-w-full object-contain bg-white rounded-xl" />
              <p className="mt-3 text-white text-center"><b className="font-mono">{ampliada.codigo}</b> · {ampliada.descripcion}</p>
            </div>
          )}
        </div>
      )}
    </>
  )
}
