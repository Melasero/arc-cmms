import { useMemo, useRef, useState } from 'react'
import { ShieldAlert, Search, DollarSign, CheckCircle2, XCircle, Plus, ImagePlus } from 'lucide-react'
import { SURFACE, KpiCard, StatusDot } from '../ui/Card'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { BuscarRepuesto } from './BuscarRepuesto'
import { useCriticos, useGdsDe, useImagenesRepuestos, useAgregarCritico, useSubirImagenCritico } from '../../hooks/useRepuestos'
import { cruzarCriticos, normCodigo, usd } from '../../lib/repuestos'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const TH = 'px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500'
const TD = 'px-3 py-2 text-sm text-slate-700'

export function RepuestosCriticos() {
  const crit = useCriticos()
  const criticos = crit.data ?? []
  const gds = useGdsDe(criticos.map(c => c.part_number))
  const urls = useImagenesRepuestos(criticos.map(c => c.imagen)).data ?? {}
  const subir = useSubirImagenCritico()
  const [filtro, setFiltro] = useState('todos')
  const [q, setQ] = useState('')
  const [ampliada, setAmpliada] = useState(null)
  const [nuevo, setNuevo] = useState(false)
  const [subiendo, setSubiendo] = useState(null)
  const fileRef = useRef(null)

  const filas = useMemo(() => cruzarCriticos(criticos, gds.data ?? []), [criticos, gds.data])
  const faltan = filas.filter(f => f.stock <= 0)
  const inversion = faltan.reduce((s, f) => s + (f.precio ?? 0), 0)
  const sinPrecio = faltan.filter(f => f.precio == null).length
  const t = q.trim().toLowerCase()
  const cod = normCodigo(t)
  const vista = (filtro === 'faltan' ? faltan : filtro === 'cubiertos' ? filas.filter(f => f.stock > 0) : filas)
    .filter(f => !t || f.part_number.toLowerCase().includes(cod) || f.descripcion?.toLowerCase().includes(t))

  const elegirImagen = (pn) => { setSubiendo(pn); fileRef.current?.click() }
  const alElegir = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return setSubiendo(null)
    try { await subir.mutateAsync({ part_number: subiendo, file }) }
    catch (err) { alert('No se pudo subir la imagen: ' + err.message) }
    finally { setSubiendo(null) }
  }

  if (crit.isLoading || gds.isLoading) return <p className="text-sm text-slate-500 py-10 text-center">Cargando repuestos críticos…</p>
  if (crit.error || gds.error) return <p className="text-sm text-red-600 py-10 text-center">Error: {(crit.error || gds.error).message}</p>

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={ShieldAlert} label="Repuestos críticos" value={nf(filas.length)} onClick={() => setFiltro('todos')} active={filtro === 'todos'} />
        <KpiCard icon={CheckCircle2} label="Cubiertos (stock > 0)" value={nf(filas.length - faltan.length)} tone="emerald" onClick={() => setFiltro('cubiertos')} active={filtro === 'cubiertos'} />
        <KpiCard icon={XCircle} label="Faltantes (stock = 0)" value={nf(faltan.length)} tone="red" onClick={() => setFiltro('faltan')} active={filtro === 'faltan'} />
        <KpiCard icon={DollarSign} label="Inversión requerida" value={usd(inversion)} tone="amber" sub={sinPrecio ? `${sinPrecio} sin precio en GDS` : '1 unidad por faltante'} />
      </div>
      <div className={SURFACE}>
        <div className="flex flex-wrap items-center gap-3 p-3 border-b border-slate-200/80">
          <div className="relative flex-1 min-w-56">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label="Buscar repuesto crítico" value={q} onChange={e => setQ(e.target.value)} placeholder="Part number o descripción" className="pl-9 w-full" />
          </div>
          <div className="flex flex-wrap gap-1">
            {[['todos', 'Todos'], ['faltan', 'Faltantes en Almacén'], ['cubiertos', 'Disponibles']].map(([v, l]) => (
              <button key={v} onClick={() => setFiltro(v)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer transition-colors ${filtro === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{l}</button>
            ))}
          </div>
          <Button onClick={() => setNuevo(true)}><Plus size={14} /> Agregar crítico</Button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={alElegir} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead className="bg-slate-50"><tr>
              <th className={TH}>Part Number</th><th className={TH}>Descripción</th><th className={TH}>Imagen</th>
              <th className={`${TH} text-right`}>Precio GDS</th><th className={`${TH} text-right`}>Stock</th><th className={TH}>Estado</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {vista.map(f => (
                <tr key={f.part_number} className="hover:bg-slate-50">
                  <td className={`${TD} font-mono text-slate-900`}>{f.part_number}</td>
                  <td className={TD}>{f.descripcion}</td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center gap-2">
                      {urls[f.imagen]
                        ? <button type="button" title="Ampliar imagen" onClick={() => setAmpliada(f)}
                            className="block w-28 h-20 rounded-md border border-slate-200/80 bg-white overflow-hidden cursor-zoom-in hover:ring-2 hover:ring-emerald-500">
                            <img src={urls[f.imagen]} alt={f.descripcion} loading="lazy" className="w-full h-full object-contain" />
                          </button>
                        : <span className="text-xs text-slate-400 w-28">{f.imagen ? 'Cargando…' : 'Sin imagen'}</span>}
                      <button type="button" onClick={() => elegirImagen(f.part_number)} disabled={!!subiendo}
                        title={f.imagen ? 'Cambiar imagen' : 'Subir imagen'} aria-label={f.imagen ? `Cambiar imagen de ${f.part_number}` : `Subir imagen de ${f.part_number}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer disabled:opacity-40 disabled:cursor-wait">
                        {subiendo === f.part_number ? <span className="text-xs">Subiendo…</span> : <ImagePlus size={16} />}
                      </button>
                    </div>
                  </td>
                  <td className={`${TD} text-right tabular-nums`}>{f.gds ? usd(f.precio) : <span className="text-slate-400">No está en GDS</span>}</td>
                  <td className={`${TD} text-right tabular-nums`}>{nf(f.stock)}</td>
                  <td className={TD}>{f.stock > 0 ? <StatusDot tone="emerald">Cubierto</StatusDot> : <StatusDot tone="red">Sin Stock</StatusDot>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!vista.length && <p className="text-sm text-slate-500 py-8 text-center">Sin resultados</p>}
        </div>
      </div>
      <Modal open={!!ampliada} onClose={() => setAmpliada(null)} title={ampliada ? `${ampliada.part_number} · ${ampliada.descripcion}` : ''} size="lg">
        {ampliada && <img src={urls[ampliada.imagen]} alt={ampliada.descripcion} className="w-full max-h-[70vh] object-contain bg-white" />}
      </Modal>
      <Modal open={nuevo} onClose={() => setNuevo(false)} title="Agregar repuesto crítico" size="md">
        {nuevo && <NuevoCritico onClose={() => setNuevo(false)} />}
      </Modal>
    </div>
  )
}

function NuevoCritico({ onClose }) {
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
