import { useState } from 'react'
import { Search, Undo2, Pencil } from 'lucide-react'
import { useSalidas, useAnularSalida } from '../../hooks/useRepuestos'
import { SURFACE } from '../ui/Card'
import { Input } from '../ui/Input'
import { EditarMovimiento } from './EditarMovimiento'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const TH = 'px-2 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'
const PAGINA = 100

// Histórico de salidas: una línea por repuesto entregado (qué, a qué equipo y qué mecánico lo sacó)
export function HistorialSalidas() {
  const { data = [], error } = useSalidas()
  const anular = useAnularSalida()
  const [q, setQ] = useState('')
  const [ver, setVer] = useState(PAGINA)
  const [edit, setEdit] = useState(null)
  if (error) return <p className="text-xs text-red-600 mb-4">Histórico de salidas: {error.message}</p>
  const t = q.trim().toLowerCase()
  const lineas = data.flatMap(s => s.items.map((i, k) => ({ s, i, primera: k === 0 })))
    .filter(({ s, i }) => !t || [s.vale, i.codigo, i.descripcion, i.equipo, i.mecanico].some(v => v?.toLowerCase().includes(t)))
  const onAnular = (s) => confirm(`¿Anular el vale ${s.vale}? Se devuelve al stock lo que restó y queda tachado en el histórico.`)
    && anular.mutate(s, { onError: (e) => alert('No se pudo anular: ' + e.message) })

  return (
    <details className={`${SURFACE} mb-4 p-3`}>
      <summary className="text-sm font-medium text-slate-700 cursor-pointer">Histórico de salidas ({data.length} vales)</summary>
      <div className="relative mt-3 mb-2 max-w-sm">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <Input aria-label="Buscar en salidas" value={q} onChange={e => { setQ(e.target.value); setVer(PAGINA) }} placeholder="Equipo, mecánico, código, vale…" className="pl-8 w-full" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-xs tabular-nums">
          <thead className="bg-slate-50"><tr>
            <th className={TH}>Fecha</th><th className={TH}>Vale</th><th className={TH}>Código</th><th className={TH}>Descripción</th>
            <th className={`${TH} text-right`}>Cant.</th><th className={TH}>Equipo</th><th className={TH}>Mecánico</th><th className={`${TH} text-right`}>Stock</th><th />
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {lineas.slice(0, ver).map(({ s, i, primera }, n) => (
              <tr key={`${s.id}-${n}`} className={s.anulado ? 'text-slate-400 line-through' : 'text-slate-700'}>
                <td className="p-2 whitespace-nowrap">{s.fecha ?? '—'}</td>
                <td className="p-2 font-mono">{s.vale}</td>
                <td className="p-2 font-mono">{i.codigo ?? <span className="text-amber-700 no-underline">sin código</span>}</td>
                <td className="p-2">{i.descripcion}</td>
                <td className="p-2 text-right">{nf(i.despachado)} {i.um}{i.devuelto ? <span className="text-emerald-700"> · dev {nf(i.devuelto)}</span> : null}</td>
                <td className="p-2 whitespace-nowrap">{i.equipo ?? '—'}</td>
                <td className="p-2">{i.mecanico ?? '—'}</td>
                <td className="p-2 text-right whitespace-nowrap">{i.antes == null ? '—' : `${nf(i.antes)} → ${nf(i.despues)}`}</td>
                <td className="p-2 no-underline">
                  {s.anulado ? (primera && <span className="text-[11px]">Anulado</span>) : primera && (<span className="inline-flex gap-3">
                    <button type="button" onClick={() => setEdit(s)} title="Corregir vale" aria-label={`Corregir vale ${s.vale}`}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-emerald-700 cursor-pointer"><Pencil size={12} aria-hidden />Editar</button>
                    <button type="button" onClick={() => onAnular(s)} disabled={anular.isPending} title="Anular vale y devolver el stock"
                      className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-red-600 cursor-pointer disabled:opacity-40">
                      <Undo2 size={12} aria-hidden />Anular
                    </button>
                  </span>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!lineas.length && <p className="text-sm text-slate-500 py-6 text-center">{data.length ? 'Sin resultados' : 'Aún no hay salidas registradas. Usa el botón Salidas para el primer vale.'}</p>}
      </div>
      {edit && <EditarMovimiento tabla="salidas_almacen" mov={edit} onClose={() => setEdit(null)} />}
      {lineas.length > ver && <button type="button" onClick={() => setVer(v => v + PAGINA)} className="mt-2 text-xs text-slate-600 hover:text-slate-900 cursor-pointer">Mostrar más ({nf(lineas.length - ver)})</button>}
    </details>
  )
}
