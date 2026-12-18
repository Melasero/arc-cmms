import { useState } from 'react'
import { Modal } from '../ui/Modal'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Input, Select, Textarea } from '../ui/Input'
import { useUpdateOT } from '../../hooks/useOrdenes'
import { BuscarRepuesto } from '../repuestos/BuscarRepuesto'
import { usd } from '../../lib/repuestos'
import { CheckCircle2, Clock, Trash2, Check } from 'lucide-react'
import { useReleVosPendientes, useMarcarRelevo } from '../../hooks/useRelevos'

const fmtHora = (d) => new Date(d).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })

function ReleVosPendientesOT({ equipoCodigo }) {
  const { data = [] } = useReleVosPendientes(equipoCodigo)
  const marcar = useMarcarRelevo()
  if (!data.length) return null
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-800">⚠ Observaciones pendientes ({data.length})</p>
      <ul className="flex flex-col gap-1.5">
        {data.map(r => (
          <li key={r.id} className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-slate-800">{r.nota}</p>
              <p className="text-xs text-slate-500 tabular-nums">{fmtHora(r.creado)}{r.creado_por ? ` · ${r.creado_por}` : ''}</p>
              {r.fotos?.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.fotos.map(u => <img key={u} src={u} alt="" className="h-12 w-12 rounded object-cover border border-slate-200" />)}
                </div>
              )}
            </div>
            <button type="button" onClick={() => marcar.mutate({ id: r.id, realizado: true })}
              title="Marcar realizado"
              className="shrink-0 rounded-lg border border-amber-300 bg-white p-1.5 text-amber-700 hover:bg-amber-100 active:bg-amber-200">
              <Check size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Field({ label, value }) {
  return (
    <div>
      <span className="text-xs font-medium text-slate-500 block">{label}</span>
      <p className="text-sm text-slate-900 mt-0.5 tabular-nums">{value}</p>
    </div>
  )
}

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'

export function OTDetalle({ ot, onClose }) {
  const update = useUpdateOT()
  const [form, setForm] = useState({
    diagnostico: ot?.diagnostico ?? '',
    trabajos_realizados: ot?.trabajos_realizados ?? '',
    costo_mano_obra: ot?.costo_mano_obra ?? '',
    costo_repuestos: ot?.costo_repuestos ?? '',
    horas_trabajo: ot?.horas_trabajo ?? '',
  })

  const [items, setItems] = useState(() => ot?.repuestos_usados ?? [])
  const [clase, setClase] = useState(ot?.clase_costo ?? 'OPEX')

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))
  const totalItems = items.reduce((s, i) => s + i.precio * i.cantidad, 0)
  const costoRep = items.length ? Math.round(totalItems * 100) / 100 : form.costo_repuestos
  const costoTotal = Number(form.costo_mano_obra || 0) + Number(costoRep || 0)

  const agregar = (r) => setItems(xs => xs.some(x => x.codigo === r.codigo)
    ? xs.map(x => x.codigo === r.codigo ? { ...x, cantidad: x.cantidad + 1 } : x)
    : [...xs, { codigo: r.codigo, descripcion: r.descripcion, precio: Number(r.precio_usd), cantidad: 1 }])
  const setCant = (codigo, v) => setItems(xs => xs.map(x => x.codigo === codigo ? { ...x, cantidad: Math.max(0, Number(v) || 0) } : x))

  const payload = () => ({
    ...form,
    costo_repuestos: costoRep,
    repuestos_usados: items.filter(i => i.cantidad > 0),
    // solo se envía si cambia: la columna clase_costo la crea add_repuestos.sql
    ...(clase !== (ot.clase_costo ?? 'OPEX') && { clase_costo: clase }),
  })

  const handleSave = async () => {
    try {
      await update.mutateAsync({ id: ot.id, ...payload() })
    } catch (err) {
      console.error('Error al guardar:', err)
    }
  }

  const handleIniciar = async () => {
    await update.mutateAsync({ id: ot.id, estado: 'en_proceso', fecha_inicio: new Date().toISOString() })
    onClose()
  }

  const handleCerrar = async () => {
    await update.mutateAsync({
      id: ot.id,
      estado: 'cerrada',
      fecha_cierre: new Date().toISOString(),
      ...payload(),
    })
    onClose()
  }

  if (!ot) return null

  const tecnicoNombre = ot.tecnico ? `${ot.tecnico.nombre} ${ot.tecnico.apellido}` : 'Sin asignar'
  const equipoLabel = `${ot.equipo?.codigo ?? ''} – ${ot.equipo?.nombre ?? ''}`
  const busy = update.isPending

  return (
    <Modal open={!!ot} onClose={onClose} title={`OT ${ot.numero ?? ''}`} size="lg">
      <div className="flex flex-col gap-5">
        {/* Badges */}
        <div className="flex flex-wrap gap-2">
          <Badge value={ot.estado} />
          <Badge value={ot.tipo} />
        </div>
        <h3 className="text-slate-900 font-semibold text-base">{ot.titulo}</h3>

        {/* Relevos pendientes del equipo */}
        {ot.estado !== 'cerrada' && <ReleVosPendientesOT equipoCodigo={ot.equipo?.codigo} />}

        {/* Two-column layout */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Left: info fields */}
          <div className="flex flex-col gap-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200 pb-1.5">Información</h4>
            <Field label="Equipo" value={equipoLabel} />
            <Field label="Línea" value={ot.equipo?.linea ?? '—'} />
            <Field label="Técnico" value={tecnicoNombre} />
            {ot.sistema && <Field label="Sistema afectado" value={ot.sistema} />}
            <Field label="Creado por" value={ot.creado_por ?? '—'} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Apertura" value={fmtDate(ot.fecha_apertura)} />
              <Field label="Programada" value={fmtDate(ot.fecha_programada)} />
              <Field label="Inicio" value={fmtDate(ot.fecha_inicio)} />
              <Field label="Cierre" value={fmtDate(ot.fecha_cierre)} />
            </div>
            {ot.descripcion && (
              <div>
                <span className="text-xs font-medium text-slate-500 block mb-1">Descripción</span>
                <p className="text-sm text-slate-700 whitespace-pre-line">{ot.descripcion}</p>
              </div>
            )}
          </div>

          {/* Right: editable section */}
          <div className="flex flex-col gap-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200 pb-1.5">Registro técnico</h4>
            <Textarea
              label="Diagnóstico"
              value={form.diagnostico}
              onChange={set('diagnostico')}
              placeholder="Diagnóstico técnico..."
            />
            <Textarea
              label="Trabajos realizados"
              value={form.trabajos_realizados}
              onChange={set('trabajos_realizados')}
              placeholder="Describir los trabajos efectuados..."
            />
            <div className="grid grid-cols-3 gap-2">
              <Input
                label="Horas"
                type="number"
                value={form.horas_trabajo}
                onChange={set('horas_trabajo')}
                min="0"
                step="0.5"
                placeholder="0"
              />
              <Input
                label="C. Mano obra"
                type="number"
                value={form.costo_mano_obra}
                onChange={set('costo_mano_obra')}
                min="0"
                placeholder="0.00"
              />
              <Input
                label="C. Repuestos"
                type="number"
                value={costoRep}
                onChange={set('costo_repuestos')}
                disabled={items.length > 0}
                title={items.length ? 'Calculado de los repuestos de la lista' : undefined}
                min="0"
                placeholder="0.00"
              />
            </div>
          </div>
        </div>

        {/* Repuestos y costo */}
        <div className="flex flex-col gap-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200 pb-1.5">Repuestos utilizados</h4>
          <BuscarRepuesto onAgregar={agregar} />
          {items.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200/80">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-3 py-2 text-left">Código</th><th className="px-3 py-2 text-left">Descripción</th>
                    <th className="px-3 py-2 text-right">P. Unit.</th><th className="px-3 py-2 text-right w-24">Cant.</th>
                    <th className="px-3 py-2 text-right">Subtotal</th><th className="w-10" /></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map(i => (
                    <tr key={i.codigo}>
                      <td className="px-3 py-1.5 font-mono text-slate-900">{i.codigo}</td>
                      <td className="px-3 py-1.5 text-slate-600">{i.descripcion}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{usd(i.precio)}</td>
                      <td className="px-3 py-1.5"><input type="number" min="0" step="1" aria-label={`Cantidad ${i.codigo}`} value={i.cantidad}
                        onChange={e => setCant(i.codigo, e.target.value)}
                        className="w-full border border-slate-200 rounded px-2 py-1 text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" /></td>
                      <td className="px-3 py-1.5 text-right tabular-nums font-medium text-slate-900">{usd(i.precio * i.cantidad)}</td>
                      <td className="px-1"><button type="button" title="Quitar" onClick={() => setItems(xs => xs.filter(x => x.codigo !== i.codigo))}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"><Trash2 size={14} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Select label="Clase de costo" value={clase} onChange={e => setClase(e.target.value)}>
              <option value="OPEX">OPEX (mantenimiento)</option>
              <option value="CAPEX">CAPEX (reparación mayor / overhaul)</option>
            </Select>
            <div className="text-right">
              <span className="text-xs font-medium text-slate-500">Costo total OT · {clase}</span>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{usd(costoTotal)}</p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
          <Button variant="secondary" onClick={handleSave} disabled={busy}>
            {busy ? 'Guardando...' : 'Guardar cambios'}
          </Button>
          {ot.estado === 'abierta' && (
            <Button variant="outline" onClick={handleIniciar} disabled={busy}>
              <Clock size={14} /> Iniciar OT
            </Button>
          )}
          {ot.estado !== 'cerrada' && ot.estado !== 'cancelada' && (
            <Button onClick={handleCerrar} disabled={busy}>
              <CheckCircle2 size={14} /> Cerrar OT
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
