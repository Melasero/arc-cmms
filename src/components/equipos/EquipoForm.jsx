import { useState, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { Modal } from '../ui/Modal'
import { Input, Select, Textarea } from '../ui/Input'
import { Button } from '../ui/Button'
import { useCreateEquipo, useUpdateEquipo } from '../../hooks/useEquipos'
import { TIPOS_EQUIPO_BLANCA, TIPOS_EQUIPO_AMARILLA, ESTADO_EQUIPO } from '../../lib/constants'

const EMPTY = {
  codigo: '', nombre: '', tipo: '', linea: 'blanca',
  marca: '', modelo: '', anio: '', serie: '', placa: '', ubicacion: '',
  estado: 'operativo', horas_uso: '', km_odometro: '', proxima_pm: '', notas: '',
  venc_revision_tecnica: '', venc_monoxido: '', venc_frenos: '', prox_engrase: '', cocada_min_mm: '',
}

const NUM_FIELDS = ['anio', 'horas_uso', 'km_odometro', 'cocada_min_mm']
// ISO → valor de <input type="datetime-local"> en hora local
const local = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) }

export function EquipoForm({ open, onClose, equipo }) {
  const [form, setForm] = useState(EMPTY)
  const [err, setErr] = useState('')
  const [operativoDesde, setOperativoDesde] = useState('')
  const create = useCreateEquipo()
  const update = useUpdateEquipo()
  const qc = useQueryClient()
  const isEdit = !!equipo
  // vuelve a operativo: la parada [inoperativo_desde → operativoDesde] se guarda como OT para no perderla de la DM
  const volviendo = isEdit && equipo.estado !== 'operativo' && !!equipo.inoperativo_desde && form.estado === 'operativo'

  useEffect(() => {
    if (equipo) {
      const f = { ...EMPTY, ...Object.fromEntries(Object.entries(equipo).map(([k, v]) => [k, v ?? ''])) }
      if (equipo.inoperativo_desde) f.inoperativo_desde = local(equipo.inoperativo_desde)
      setForm(f)
    } else {
      setForm(EMPTY)
    }
    setOperativoDesde(local(new Date()))
    setErr('')
  }, [equipo, open])

  const set = (field) => (e) => setForm(f => ({ ...f, [field]: e.target.value }))
  const tipos = form.linea === 'amarilla' ? TIPOS_EQUIPO_AMARILLA : TIPOS_EQUIPO_BLANCA

  async function handleSubmit(e) {
    e.preventDefault()
    setErr('')
    const payload = { ...form }
    Object.keys(payload).forEach(k => {
      if (payload[k] === '') payload[k] = null
    })
    NUM_FIELDS.forEach(k => {
      if (payload[k] !== null) payload[k] = Number(payload[k]) || null
    })
    // inoperativo_desde alimenta la DM: se fija al pasar a no-operativo y se limpia al volver
    if (payload.estado === 'operativo') payload.inoperativo_desde = null
    else payload.inoperativo_desde = payload.inoperativo_desde ? new Date(payload.inoperativo_desde).toISOString() : new Date().toISOString()
    try {
      if (volviendo) {
        const a = new Date(equipo.inoperativo_desde), b = new Date(operativoDesde)
        if (!(b > a) || b > new Date()) { setErr(`"Operativo desde" debe estar entre ${a.toLocaleString()} y ahora`); return }
        const { error } = await supabase.from('ordenes_trabajo').insert({
          equipo_id: equipo.id, tipo: 'correctivo', estado: 'cerrada', aplica_dm: true, sistema: 'OTROS',
          titulo: `Parada prolongada (${equipo.estado.replace(/_/g, ' ')})`,
          trabajos_realizados: `Equipo inoperativo del ${a.toLocaleString()} al ${b.toLocaleString()}`,
          fecha_apertura: a.toISOString(), fecha_inicio: a.toISOString(), fecha_cierre: b.toISOString(),
          horas_trabajo: Math.round((b - a) / 36e5 * 10) / 10, creado_por: 'Cambio de estado del equipo',
        })
        if (error) throw error
        qc.invalidateQueries()
      }
      if (isEdit) await update.mutateAsync({ id: equipo.id, ...payload })
      else await create.mutateAsync(payload)
      onClose()
    } catch (e) {
      setErr(e.message ?? 'Error al guardar')
    }
  }

  const busy = create.isPending || update.isPending

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Editar Equipo' : 'Nuevo Equipo'} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Input label="Código" value={form.codigo} onChange={set('codigo')} placeholder="BL-001" />
          <Input label="Nombre *" value={form.nombre} onChange={set('nombre')} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select label="Línea *" value={form.linea} onChange={set('linea')} required>
            <option value="blanca">Blanca</option>
            <option value="amarilla">Amarilla</option>
          </Select>
          <Select label="Tipo *" value={form.tipo} onChange={set('tipo')} required>
            <option value="">Seleccionar...</option>
            {tipos.map(t => <option key={t} value={t}>{t}</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input label="Marca" value={form.marca} onChange={set('marca')} />
          <Input label="Modelo" value={form.modelo} onChange={set('modelo')} />
          <Input label="Año" type="number" value={form.anio} onChange={set('anio')} min="1990" max="2099" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input label="Serie" value={form.serie} onChange={set('serie')} />
          <Input label="Placa" value={form.placa} onChange={set('placa')} />
          <Input label="Ubicación" value={form.ubicacion} onChange={set('ubicacion')} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select label="Estado" value={form.estado} onChange={set('estado')}>
            {Object.entries(ESTADO_EQUIPO).map(([k, v]) => (
              <option key={k} value={v}>{v.replace(/_/g, ' ')}</option>
            ))}
          </Select>
          <Input label="Horas de Uso" type="number" value={form.horas_uso} onChange={set('horas_uso')} min="0" />
          <Input label="KM Odómetro" type="number" value={form.km_odometro} onChange={set('km_odometro')} min="0" />
        </div>
        {form.estado !== 'operativo' && (
          <Input label="Inoperativo desde" type="datetime-local" value={form.inoperativo_desde || local(new Date())}
            max={local(new Date())} onChange={set('inoperativo_desde')} />
        )}
        {volviendo && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 flex flex-col gap-2">
            <Input label="Operativo desde *" type="datetime-local" value={operativoDesde} required
              min={local(equipo.inoperativo_desde)} max={local(new Date())} onChange={(e) => setOperativoDesde(e.target.value)} />
            <p className="text-xs text-emerald-800">
              La parada desde el {new Date(equipo.inoperativo_desde).toLocaleDateString()} se guardará como OT cerrada para que siga contando en la DM.
            </p>
          </div>
        )}
        <Input label="Próxima PM" type="date" value={form.proxima_pm} onChange={set('proxima_pm')} />

        {/* Cumplimiento legal/técnico */}
        <div className="col-span-2">
          <p className="text-xs font-semibold text-amber-400 mb-2 uppercase tracking-wide border-t border-[#334155] pt-3">
            Vencimientos — Cumplimiento
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Venc. Revisión Técnica" type="date" value={form.venc_revision_tecnica} onChange={set('venc_revision_tecnica')} />
            <Input label="Venc. Monóxido / CO" type="date" value={form.venc_monoxido} onChange={set('venc_monoxido')} />
            <Input label="Venc. Certificado Frenos" type="date" value={form.venc_frenos} onChange={set('venc_frenos')} />
            <Input label="Próximo Engrase" type="date" value={form.prox_engrase} onChange={set('prox_engrase')} />
            <Input label="Cocada mín. (mm)" type="number" min="0" step="0.5" value={form.cocada_min_mm} onChange={set('cocada_min_mm')} placeholder="0.0" />
          </div>
        </div>

        <Textarea label="Notas" value={form.notas} onChange={set('notas')} rows={3} />
        {err && <p className="text-xs text-red-400">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose} type="button">Cancelar</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Guardando...' : isEdit ? 'Actualizar' : 'Crear Equipo'}</Button>
        </div>
      </form>
    </Modal>
  )
}
