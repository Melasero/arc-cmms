import { useState } from 'react'
import { Search, Undo2, Pencil } from 'lucide-react'
import { useSalidas, useAnularSalida } from '../../hooks/useRepuestos'
import { SURFACE } from '../ui/Card'
import { Input } from '../ui/Input'
import { EditarMovimiento } from './EditarMovimiento'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const PAGINA = 100

// Histórico de salidas: igual que Ingresos cargados — un renglón por vale (ordenado por N° de vale), al abrirlo el detalle
export function HistorialSalidas() {
  const { data = [], error } = useSalidas()
  const anular = useAnularSalida()
  const [q, setQ] = useState('')
  const [ver, setVer] = useState(PAGINA)
  const [edit, setEdit] = useState(null)
  if (error) return <p className="text-xs text-red-600 mb-4">Histórico de salidas: {error.message}</p>
  const t = q.trim().toLowerCase()
  const vales = data
    .filter(s => !t || s.vale?.toLowerCase().includes(t) || s.items.some(i => [i.codigo, i.descripcion, i.equipo, i.mecanico].some(v => v?.toLowerCase().includes(t))))
    .sort((a, b) => String(b.vale ?? '').localeCompare(String(a.vale ?? ''), 'es', { numeric: true }))
  const onAnular = (s) => confirm(`¿Anular el vale ${s.vale}? Se devuelve al stock lo que restó y queda tachado en el histórico.`)
    && anular.mutate(s, { onError: (e) => alert('No se pudo anular: ' + e.message) })

  return (
    <details className={`${SURFACE} mb-4 p-3`}>
      <summary className="text-sm font-medium text-slate-700 cursor-pointer">Histórico de salidas ({data.length} vales)</summary>
      <div className="relative mt-3 mb-2 max-w-sm">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <Input aria-label="Buscar en salidas" value={q} onChange={e => { setQ(e.target.value); setVer(PAGINA) }} placeholder="Vale, equipo, mecánico, código…" className="pl-8 w-full" />
      </div>
      <div className="flex flex-col gap-2">
        {vales.slice(0, ver).map(s => {
          const equipos = [...new Set(s.items.map(i => i.equipo).filter(Boolean))]
          return (
            <details key={s.id} className={`border border-slate-200/80 rounded-lg px-3 py-2 ${s.anulado ? 'text-slate-400' : ''}`}>
              <summary className="text-sm cursor-pointer tabular-nums flex flex-wrap gap-x-4">
                <span className={`font-mono font-semibold ${s.anulado ? 'line-through' : ''}`}>{s.vale}</span>
                <span className="text-slate-500">{s.fecha ?? '—'}</span>
                <span className="text-slate-500">{s.items.length} ítems{equipos.length ? ` · ${equipos.join(', ')}` : ''}</span>
                {s.anulado ? <span className="ml-auto text-xs">Anulado</span> : (
                  <span className="ml-auto inline-flex gap-3">
                    <button type="button" onClick={(e) => { e.preventDefault(); setEdit(s) }} title="Corregir vale" aria-label={`Corregir vale ${s.vale}`}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-emerald-700 cursor-pointer"><Pencil size={13} aria-hidden />Editar</button>
                    <button type="button" onClick={(e) => { e.preventDefault(); onAnular(s) }} disabled={anular.isPending} title="Anular vale y devolver el stock"
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 cursor-pointer disabled:opacity-40"><Undo2 size={13} aria-hidden />Anular</button>
                  </span>
                )}
              </summary>
              <div className="overflow-x-auto">
                <table className={`w-full min-w-[700px] text-xs tabular-nums mt-2 ${s.anulado ? 'line-through' : ''}`}>
                  <thead className="text-slate-500"><tr>
                    <th className="text-left p-1">Código</th><th className="text-left p-1">Descripción</th><th className="text-right p-1">Cant.</th>
                    <th className="text-left p-1">Equipo</th><th className="text-left p-1">Mecánico</th><th className="text-right p-1">Stock</th>
                  </tr></thead>
                  <tbody>
                    {s.items.map((i, k) => (
                      <tr key={k} className="border-t border-slate-100">
                        <td className="p-1 font-mono">{i.codigo ?? <span className="text-amber-700">sin código</span>}</td>
                        <td className="p-1 text-slate-600">{i.descripcion}</td>
                        <td className="p-1 text-right whitespace-nowrap">{nf(i.despachado)} {i.um}{i.devuelto ? <span className="text-emerald-700"> · dev {nf(i.devuelto)}</span> : null}</td>
                        <td className="p-1 whitespace-nowrap">{i.equipo ?? '—'}</td>
                        <td className="p-1">{i.mecanico ?? '—'}</td>
                        <td className="p-1 text-right whitespace-nowrap">{i.antes == null ? '—' : `${nf(i.antes)} → ${nf(i.despues)}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )
        })}
        {!vales.length && <p className="text-sm text-slate-500 py-6 text-center">{data.length ? 'Sin resultados' : 'Aún no hay salidas registradas. Usa el botón Salidas para el primer vale.'}</p>}
      </div>
      {edit && <EditarMovimiento tabla="salidas_almacen" mov={edit} onClose={() => setEdit(null)} />}
      {vales.length > ver && <button type="button" onClick={() => setVer(v => v + PAGINA)} className="mt-2 text-xs text-slate-600 hover:text-slate-900 cursor-pointer">Mostrar más ({nf(vales.length - ver)})</button>}
    </details>
  )
}
