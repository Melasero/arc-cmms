import { useState } from 'react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { BuscarRepuesto } from '../repuestos/BuscarRepuesto'
import { useAgregarRepuesto } from '../../hooks/useRepuestos'
import { Responsable, leerResponsable } from './ConteoFisico'

export function NuevoRepuesto({ onClose }) {
  const agregar = useAgregarRepuesto()
  const [form, setForm] = useState({ codigo: '', descripcion: '', stock: '', ubicacion: '', critico: false, responsable: leerResponsable() })
  const [err, setErr] = useState(null)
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
