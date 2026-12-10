import { useState } from 'react'
import { Modal } from '../ui/Modal'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Input, Textarea } from '../ui/Input'
import { useUpdateOT } from '../../hooks/useOrdenes'
import { CheckCircle2, Clock } from 'lucide-react'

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

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  const handleSave = async () => {
    try {
      await update.mutateAsync({ id: ot.id, ...form })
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
      ...form,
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
                <p className="text-sm text-slate-700">{ot.descripcion}</p>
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
                value={form.costo_repuestos}
                onChange={set('costo_repuestos')}
                min="0"
                placeholder="0.00"
              />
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
