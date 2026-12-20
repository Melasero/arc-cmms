import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { useIngresos } from '../../hooks/useRepuestos'
import { EditarMovimiento } from './EditarMovimiento'
import { SURFACE } from '../ui/Card'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

// Guías de remisión ya sumadas al stock (todas); el lápiz corrige errores
export function HistorialIngresos() {
  const { data = [], error } = useIngresos()
  const [edit, setEdit] = useState(null)
  if (error) return <p className="text-xs text-red-600 mb-4">Historial de ingresos: {error.message}</p>
  if (!data.length) return null
  return (
    <details className={`${SURFACE} mb-4 p-3`}>
      <summary className="text-sm font-medium text-slate-700 cursor-pointer">Ingresos cargados ({data.length})</summary>
      <div className="mt-3 flex flex-col gap-2">
        {data.map(g => (
          <details key={g.id} className="border border-slate-200/80 rounded-lg px-3 py-2">
            <summary className="text-sm cursor-pointer tabular-nums flex flex-wrap gap-x-4">
              <span className="font-mono font-semibold">{g.guia}</span>
              <span className="text-slate-500">{g.fecha ?? '—'}</span>
              <span className="text-slate-500">{g.items.length} ítems · {nf(g.items.reduce((a, i) => a + Number(i.cantidad || 0), 0))} unid.</span>
              <button type="button" onClick={(e) => { e.preventDefault(); setEdit(g) }} title="Corregir guía" aria-label={`Corregir guía ${g.guia}`}
                className="ml-auto inline-flex items-center gap-1 text-xs text-slate-500 hover:text-emerald-700 cursor-pointer"><Pencil size={13} aria-hidden />Editar</button>
            </summary>
            <table className="w-full text-xs tabular-nums mt-2">
              <thead className="text-slate-500"><tr><th className="text-left p-1">Código</th><th className="text-left p-1">Descripción</th><th className="text-right p-1">Ingreso</th><th className="text-right p-1">Stock</th></tr></thead>
              <tbody>
                {g.items.map((i, k) => (
                  <tr key={k} className="border-t border-slate-100">
                    <td className="p-1 font-mono">{i.codigo}{i.nuevo && <span className="ml-1 text-emerald-600">nuevo</span>}</td>
                    <td className="p-1 text-slate-600">{i.descripcion}</td>
                    <td className="p-1 text-right">+{nf(i.cantidad)}</td>
                    <td className="p-1 text-right">{nf(i.antes)} → {nf(i.despues)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))}
      </div>
      {edit && <EditarMovimiento tabla="ingresos_almacen" mov={edit} onClose={() => setEdit(null)} />}
    </details>
  )
}
