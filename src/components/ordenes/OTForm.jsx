import { useState } from 'react'
import { Button } from '../ui/Button'
import { Input, Select, Textarea } from '../ui/Input'
import { useEquiposSelect, useCreateOT, useUpdateOT } from '../../hooks/useOrdenes'
import { TIPOS_MANTENIMIENTO } from '../../lib/constants'

export const SISTEMAS = ['ELECTRICO', 'NEUMATICOS', 'LUBRICACION / FLUIDOS', 'SUSPENSION', 'ESTRUCTURA / TOLVA', 'FRENOS',
  'MOTOR', 'TRANSMISION', 'DIRECCION', 'NEUMATICO / AIRE', 'AIRE ACONDICIONADO', 'HIDRAULICO', 'PREVENTIVO', 'OTROS']

const DURACIONES = [
  { label: '15 min', min: 15 },
  { label: '30 min', min: 30 },
  { label: '1 hora', min: 60 },
  { label: '2 horas', min: 120 },
  { label: '4 horas', min: 240 },
  { label: '8 horas', min: 480 },
]

function horaActual() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}
function fechaHoy() {
  return new Date().toLocaleDateString('sv')
}
function addMinutes(timeStr, mins) {
  const [h, m] = timeStr.split(':').map(Number)
  const total = h * 60 + m + mins
  return `${String(Math.floor(total / 60) % 24).padStart(2,'0')}:${String(total % 60).padStart(2,'0')}`
}
function toISO(fecha, hora) {
  if (!fecha || !hora) return null
  return new Date(`${fecha}T${hora}:00`).toISOString()
}
function fromISO(iso) {
  if (!iso) return { fecha: '', hora: '' }
  const d = new Date(iso)
  const local = new Date(d - d.getTimezoneOffset() * 60000).toISOString()
  return { fecha: local.slice(0, 10), hora: local.slice(11, 16) }
}

// ot sin id = borrador prellenado (Plan de acción): mismo formulario completo, pero crea la OT
export function OTForm({ ot, onClose }) {
  const { data: equipos = [] } = useEquiposSelect()
  const create = useCreateOT()
  const update = useUpdateOT()

  const initInicio = fromISO(ot?.fecha_inicio)
  const initCierre = fromISO(ot?.fecha_cierre)

  const [form, setForm] = useState({
    equipo_id:          ot?.equipo_id          ?? '',
    tecnico:            ot?.creado_por         ?? '',
    tipo:               ot?.tipo               ?? '',
    prioridad:          ot?.prioridad          ?? '',
    titulo:             ot?.titulo             ?? '',
    descripcion:        ot?.descripcion        ?? '',
    sistema:            ot?.sistema            ?? '',
    trabajos_realizados:ot?.trabajos_realizados ?? '',
    fecha_inicio_d:     initInicio.fecha || fechaHoy(),
    fecha_inicio_t:     initInicio.hora  || horaActual(),
    fecha_cierre_d:     initCierre.fecha || fechaHoy(),
    fecha_cierre_t:     initCierre.hora  || '',
    horas_trabajo:      ot?.horas_trabajo ?? '',
    aplica_dm:          ot?.aplica_dm ?? true,
  })
  const [durSel, setDurSel] = useState(null)
  const [errors, setErrors] = useState({})
  const [saveErr, setSaveErr] = useState('')

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  const aplicarDuracion = (mins) => {
    setDurSel(mins)
    const horaFin = addMinutes(form.fecha_inicio_t, mins)
    // Si pasa medianoche, avanzar la fecha de cierre
    const [h, m] = form.fecha_inicio_t.split(':').map(Number)
    const totalMin = h * 60 + m + mins
    const diasExtra = Math.floor(totalMin / (24 * 60))
    let fechaCierre = form.fecha_inicio_d
    if (diasExtra > 0) {
      const d = new Date(form.fecha_inicio_d + 'T00:00:00')
      d.setDate(d.getDate() + diasExtra)
      fechaCierre = d.toISOString().slice(0, 10)
    }
    setForm(f => ({ ...f, fecha_cierre_d: fechaCierre, fecha_cierre_t: horaFin, horas_trabajo: (mins / 60).toString() }))
  }

  const validate = () => {
    const e = {}
    if (!form.equipo_id) e.equipo_id = 'Requerido'
    if (!form.tipo) e.tipo = 'Requerido'
    if (ot && !form.titulo.trim()) e.titulo = 'Requerido' // solo obligatorio en edición
    return e
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }

    const fechaInicio = toISO(form.fecha_inicio_d, form.fecha_inicio_t)
    const fechaCierre = form.fecha_cierre_t ? toISO(form.fecha_cierre_d, form.fecha_cierre_t) : null

    // Título auto-generado para ingreso rápido
    const titulo = form.titulo.trim() ||
      [form.tipo?.charAt(0).toUpperCase() + form.tipo?.slice(1), form.sistema].filter(Boolean).join(' – ') ||
      'Sin título'

    const payload = {
      equipo_id:           form.equipo_id,
      tecnico_id:          null,
      tipo:                form.tipo,
      titulo,
      descripcion:         form.descripcion || null,
      sistema:             form.sistema || null,
      trabajos_realizados: form.trabajos_realizados || null,
      fecha_inicio:        fechaInicio,
      fecha_cierre:        fechaCierre,
      horas_trabajo:       form.horas_trabajo !== '' ? Number(form.horas_trabajo) : null,
      aplica_dm:           form.aplica_dm,
      creado_por:          form.tecnico || null,
    }

    if (!ot?.id) {
      payload.estado = fechaCierre ? 'cerrada' : fechaInicio ? 'en_proceso' : 'abierta'
      payload.fecha_apertura = fechaInicio ?? new Date().toISOString()
    } else if (fechaCierre && ot.estado !== 'cerrada') {
      payload.estado = 'cerrada'
    } else if (fechaInicio && ot.estado === 'abierta') {
      payload.estado = 'en_proceso'
    }

    try {
      if (ot?.id) await update.mutateAsync({ id: ot.id, ...payload })
      else await create.mutateAsync(payload)
      onClose()
    } catch (err) {
      console.error('Error al guardar OT:', err)
      setSaveErr(err?.message || String(err))
    }
  }

  const busy = create.isPending || update.isPending
  const esCorrective = form.tipo === 'correctivo' || form.tipo === 'emergencia'

  // Bloque tiempos de parada (siempre visible)
  const tiemposParada = (
    <div className="border border-amber-200 rounded-xl p-3 bg-amber-50">
      <p className="text-xs font-semibold text-amber-700 mb-3 uppercase tracking-wide">
        Tiempos de parada — {!form.aplica_dm ? 'no cuenta para DM' : esCorrective ? 'cuenta como falla (MTBF/MTTR)' : 'cuenta como parada'}
      </p>
      <label className="flex items-center gap-2 text-sm text-slate-700 mb-3 cursor-pointer">
        <input type="checkbox" checked={form.aplica_dm} onChange={(e) => setForm(f => ({ ...f, aplica_dm: e.target.checked }))} />
        Aplica DM <span className="text-xs text-slate-500">(desmarca si el equipo no se paró por este trabajo)</span>
      </label>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <Input label="Fecha inicio" type="date" value={form.fecha_inicio_d} onChange={set('fecha_inicio_d')} />
        <Input label="Hora inicio" type="time" value={form.fecha_inicio_t} onChange={set('fecha_inicio_t')} />
      </div>
      <div className="mb-3">
        <p className="text-xs text-slate-500 mb-1.5">Duración rápida:</p>
        <div className="flex flex-wrap gap-1.5">
          {DURACIONES.map(d => (
            <button key={d.min} type="button"
              onClick={() => aplicarDuracion(d.min)}
              className={`px-3 py-1 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                durSel === d.min
                  ? 'bg-emerald-600 text-white border-sky-600'
                  : 'bg-white text-slate-600 border-slate-300 hover:border-sky-400 hover:text-sky-600'
              }`}>
              {d.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Fecha fin" type="date" value={form.fecha_cierre_d}
          onChange={e => { setDurSel(null); set('fecha_cierre_d')(e) }} />
        <Input label="Hora fin" type="time" value={form.fecha_cierre_t}
          onChange={e => { setDurSel(null); set('fecha_cierre_t')(e) }}
          error={errors.fecha_cierre} />
      </div>
    </div>
  )

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {ot ? (
        /* ── EDICIÓN: formulario completo ── */
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Equipo *" value={form.equipo_id} onChange={set('equipo_id')} error={errors.equipo_id}>
              <option value="">Seleccionar equipo...</option>
              {equipos.map(eq => (
                <option key={eq.id} value={eq.id}>{eq.codigo} – {eq.nombre}</option>
              ))}
            </Select>
            <Input label="Técnico" value={form.tecnico} onChange={set('tecnico')} placeholder="Nombre del técnico..." />
            <Select label="Tipo *" value={form.tipo} onChange={set('tipo')} error={errors.tipo}>
              <option value="">Seleccionar tipo...</option>
              {Object.values(TIPOS_MANTENIMIENTO).map(v => (
                <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>
              ))}
            </Select>
            <Select label="Sistema afectado" value={form.sistema} onChange={set('sistema')}>
              <option value="">Seleccionar sistema...</option>
              {SISTEMAS.map(s => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
          <Input label="Título / Síntoma *" value={form.titulo} onChange={set('titulo')} error={errors.titulo}
            placeholder="Ej: Falla hidráulica, PM 300h..." />
          <Textarea label="Descripción" value={form.descripcion} onChange={set('descripcion')}
            placeholder="Detalles del problema..." rows={2} />
          <Textarea label="Trabajos realizados" value={form.trabajos_realizados}
            onChange={set('trabajos_realizados')} placeholder="Describir qué se hizo..." rows={2} />
          {tiemposParada}
        </>
      ) : (
        /* ── NUEVO: ingreso rápido ── */
        <>
          <p className="text-xs text-slate-500 -mb-1">Campos mínimos para registrar la OT. Puedes completar el detalle al editar.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Equipo *" value={form.equipo_id} onChange={set('equipo_id')} error={errors.equipo_id}>
              <option value="">Seleccionar equipo...</option>
              {equipos.map(eq => (
                <option key={eq.id} value={eq.id}>{eq.codigo} – {eq.nombre}</option>
              ))}
            </Select>
            <Input label="Técnico" value={form.tecnico} onChange={set('tecnico')} placeholder="Nombre del técnico..." />
            <Select label="Tipo *" value={form.tipo} onChange={set('tipo')} error={errors.tipo}>
              <option value="">Seleccionar tipo...</option>
              {Object.values(TIPOS_MANTENIMIENTO).map(v => (
                <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>
              ))}
            </Select>
            <Select label="Sistema afectado" value={form.sistema} onChange={set('sistema')}>
              <option value="">Seleccionar sistema...</option>
              {SISTEMAS.map(s => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
          <Textarea label="Trabajo realizado" value={form.trabajos_realizados}
            onChange={set('trabajos_realizados')} placeholder="Describir qué se hizo o el síntoma..." rows={2} />
          {tiemposParada}
        </>
      )}

      {saveErr && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">No se pudo guardar: {saveErr}</p>}
      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <Button variant="secondary" onClick={onClose} type="button">Cancelar</Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Guardando...' : ot?.id ? 'Guardar cambios' : 'Crear OT'}
        </Button>
      </div>
    </form>
  )
}
