import { useState } from 'react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { BuscarRepuesto } from '../repuestos/BuscarRepuesto'
import { useAgregarCritico } from '../../hooks/useRepuestos'

export function NuevoCritico({ onClose }) {
  const agregar = useAgregarCritico()
  const [form, setForm] = useState({ part_number: '', descripcion: '' })
  const [err, setErr] = useState(null)

  const guardar = async (e) => {
    e.preventDefault()
    if (!form.part_number.trim() || !form.descripcion.trim()) return setErr('Completa part number y descripción')
    try { await agregar.mutateAsync(form); onClose() }
    catch (e2) { setErr(e2.message) }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4">
      <BuscarRepuesto placeholder="Buscar en almacén GDS para autocompletar…"
        onAgregar={r => { setForm({ part_number: r.codigo_norm, descripcion: r.descripcion ?? '' }); setErr(null) }} />
      <Input label="Part number *" value={form.part_number} onChange={e => setForm(f => ({ ...f, part_number: e.target.value }))} className="font-mono" />
      <Input label="Descripción *" value={form.descripcion} onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))} />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <p className="text-xs text-slate-500">La imagen se sube después desde la tabla, con el botón de imagen de la fila.</p>
      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={agregar.isPending}>{agregar.isPending ? 'Guardando…' : 'Agregar'}</Button>
      </div>
    </form>
  )
}
