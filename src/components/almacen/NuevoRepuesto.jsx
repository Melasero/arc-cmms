import { useState, useMemo, useDeferredValue } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { BuscarRepuesto } from '../repuestos/BuscarRepuesto'
import { useAgregarRepuesto } from '../../hooks/useRepuestos'
import { Responsable, leerResponsable } from './ConteoFisico'
import { indexar, parecidos } from '../../lib/stockAlmacen'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

// onExiste(codigo): el usuario dice que ya existe → Almacén lo busca en la tabla
export function NuevoRepuesto({ items = [], onClose, onExiste }) {
  const agregar = useAgregarRepuesto()
  const [form, setForm] = useState({ codigo: '', descripcion: '', stock: '', ubicacion: '', critico: false, responsable: leerResponsable() })
  const [err, setErr] = useState(null)
  const indice = useMemo(() => indexar(items.filter(f => f.fila)), [items])
  const desc = useDeferredValue(form.descripcion)
  const iguales = useMemo(() => parecidos(indice, desc), [indice, desc])
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  const guardar = async (e) => {
    e.preventDefault()
    if (!form.codigo.trim() || !form.descripcion.trim()) return setErr('Completa código y descripción')
    try { await agregar.mutateAsync(form); onClose() }
    catch (e2) { setErr(e2.message) }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4">
      <BuscarRepuesto placeholder="Buscar en el catálogo para autocompletar…"
        onAgregar={r => { setForm(f => ({ ...f, codigo: r.codigo_norm, descripcion: r.descripcion ?? '' })); setErr(null) }} />
      <Input label="Código *" value={form.codigo} onChange={set('codigo')} className="font-mono" />
      <Input label="Descripción *" value={form.descripcion} onChange={set('descripcion')} />
      {iguales.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-amber-800"><AlertTriangle size={16} aria-hidden />¿Ya existe? Se parece a:</p>
          <ul className="mt-2 space-y-2">
            {iguales.map(f => (
              <li key={f.key} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-mono font-semibold text-slate-900">{f.codigo}</span>
                <span className="min-w-0 flex-1 text-slate-700">{f.descripcion}</span>
                <span className="tabular-nums text-slate-600">stock {nf(f.stock)}{f.ubicacion ? ` · ${f.ubicacion}` : ''}</span>
                {onExiste && <button type="button" onClick={() => onExiste(f.codigo)}
                  className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer">Es este</button>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-amber-800">Si es el mismo, no lo crees de nuevo: súmale stock con una guía o con el conteo físico. Si es otro repuesto, sigue.</p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Input label="Stock" type="number" min="0" step="any" inputMode="decimal" value={form.stock} onChange={set('stock')} placeholder="0" className="tabular-nums" />
        <Input label="Ubicación" value={form.ubicacion} onChange={set('ubicacion')} placeholder="Ej. B04" className="uppercase" />
      </div>
      <Responsable value={form.responsable} onChange={(v) => setForm(f => ({ ...f, responsable: v }))} />
      <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
        <input type="checkbox" checked={form.critico} onChange={e => setForm(f => ({ ...f, critico: e.target.checked }))} className="size-4 accent-amber-600" />
        Es repuesto crítico
      </label>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <p className="text-xs text-slate-500">El stock inicial queda en el historial de ajustes (Corrección manual). Después, las guías de ingreso suman sobre este stock. La imagen se sube desde la tabla.</p>
      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={agregar.isPending}>{agregar.isPending ? 'Guardando…' : 'Agregar'}</Button>
      </div>
    </form>
  )
}
