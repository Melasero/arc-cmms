import { Fragment, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Input } from '../ui/Input'
import { Button } from '../ui/Button'
import { Responsable, leerResponsable } from './ConteoFisico'
import { useCorregirMovimiento, useAlmacen } from '../../hooks/useRepuestos'
import { buscarStock } from '../../lib/stockAlmacen'

const IN = 'w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400'
// columnas editables de cada línea
const COLS = {
  ingresos_almacen: [['codigo', 'Código', 'w-32 font-mono'], ['descripcion', 'Descripción', ''], ['cantidad', 'Cantidad', 'w-24 text-right', 'number']],
  salidas_almacen: [['codigo', 'Código', 'w-32 font-mono'], ['descripcion', 'Descripción', ''], ['despachado', 'Desp.', 'w-20 text-right', 'number'],
    ['devuelto', 'Dev.', 'w-20 text-right', 'number'], ['um', 'U.M.', 'w-16'], ['equipo', 'Equipo', 'w-24'], ['mecanico', 'Mecánico', 'w-36']],
}

// Lápiz de una guía (ingresos_almacen) o un vale (salidas_almacen): corrige cabecera y líneas; la diferencia de stock queda como ajuste
export function EditarMovimiento({ tabla, mov, onClose }) {
  const esIng = tabla === 'ingresos_almacen', cols = COLS[tabla], num = esIng ? 'guia' : 'vale'
  const [cab, setCab] = useState({ [num]: mov[num], fecha: mov.fecha ?? '' })
  const [items, setItems] = useState(() => mov.items.map((i) => ({ ...i })))
  const [resp, setResp] = useState(leerResponsable)
  const corregir = useCorregirMovimiento()
  const almacen = useAlmacen().data ?? []
  const [busca, setBusca] = useState(null) // fila cuyo código se está escribiendo
  const setI = (k, campo, v) => setItems((xs) => xs.map((x, j) => (j === k ? { ...x, [campo]: v } : x)))
  const guardar = () => {
    if (!cab[num]?.trim()) return alert(`Falta el N° de ${num}`)
    corregir.mutate({ tabla, mov, responsable: resp, cabecera: { [num]: cab[num].trim().toUpperCase(), fecha: cab.fecha || null },
      items: items.filter((i) => i.codigo?.trim() || i.descripcion?.trim()) },
    { onSuccess: onClose, onError: (e) => alert('No se pudo guardar: ' + e.message) })
  }

  return (
    <Modal open onClose={onClose} title={`Corregir ${esIng ? 'guía' : 'vale'} ${mov[num]}`} size="xl" safeClose>
      <div className="grid gap-3 sm:grid-cols-3 mb-4">
        <Input label={`N° de ${num}`} value={cab[num]} onChange={(e) => setCab((c) => ({ ...c, [num]: e.target.value }))} />
        <Input label="Fecha" type="date" value={cab.fecha} onChange={(e) => setCab((c) => ({ ...c, fecha: e.target.value }))} />
        <Responsable value={resp} onChange={setResp} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-xs text-slate-500"><tr>{cols.map(([k, t]) => <th key={k} className="px-1 py-1">{t}</th>)}<th /></tr></thead>
          <tbody>
            {items.map((i, k) => {
              const res = busca === k ? buscarStock(almacen, i.codigo).filter((r) => !(r.codigo === i.codigo && r.descripcion === i.descripcion)) : []
              return (<Fragment key={k}>
              <tr>
                {cols.map(([c, t, cls, type]) => (
                  <td key={c} className={`px-1 py-1 ${cls}`}>
                    <input type={type ?? 'text'} min={type ? 0 : undefined} value={i[c] ?? ''} aria-label={`${t} fila ${k + 1}`} className={`${IN} ${cls}`}
                      onFocus={() => setBusca(c === 'codigo' ? k : null)}
                      onChange={(e) => setI(k, c, type ? e.target.value : c === 'descripcion' || c === 'mecanico' ? e.target.value : e.target.value.toUpperCase())} />
                  </td>
                ))}
                <td className="px-1"><button type="button" onClick={() => setItems((xs) => xs.filter((_, j) => j !== k))} title="Quitar línea" aria-label={`Quitar fila ${k + 1}`}
                  className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 size={16} /></button></td>
              </tr>
              {res.length > 0 && (
                <tr><td colSpan={cols.length + 1} className="px-1 pb-2">
                  <div className="flex flex-col gap-1">
                    {res.map((r) => (
                      <button key={`${r.franquicia}|${r.codigo}`} type="button" onClick={() => { setItems((xs) => xs.map((x, j) => (j === k ? { ...x, codigo: r.codigo, descripcion: r.descripcion } : x))); setBusca(null) }}
                        className="text-left text-xs rounded px-2 py-1.5 bg-slate-50 hover:bg-emerald-50 border border-slate-200 cursor-pointer">
                        <b className="font-mono">{r.codigo}</b> · {r.descripcion} <span className="text-slate-500">({Number(r.stock_gds ?? 0).toLocaleString('es-PE')})</span>
                      </button>
                    ))}
                  </div>
                </td></tr>
              )}
              </Fragment>)
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => setItems((xs) => [...xs, esIng ? { cantidad: 1 } : { despachado: 1, devuelto: 0, um: 'UND' }])}><Plus size={14} />Agregar línea</Button>
        <p className="text-xs text-slate-500 flex-1">Si cambian códigos o cantidades, el stock se corrige solo y queda en el historial de ajustes como "Error de registro".</p>
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button onClick={guardar} disabled={corregir.isPending}>{corregir.isPending ? 'Guardando…' : 'Guardar corrección'}</Button>
      </div>
    </Modal>
  )
}
