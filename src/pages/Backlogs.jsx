import { useState, useRef, useMemo } from 'react'
import { Plus, ChevronRight, Trash2, Upload, X, Package, Image, AlertTriangle, MessageSquare, CheckCircle2, Clock, Pencil } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { Input, Select, Textarea } from '../components/ui/Input'
import { Badge } from '../components/ui/Badge'
import { supabase } from '../lib/supabase'
import { useEquiposSelect } from '../hooks/useOrdenes'
import {
  useBacklogs, useBacklogDetail, useCreateBacklog, useUpdateBacklog,
  useAddRepuesto, useDeleteRepuesto, useUpdateRepuesto, useToggleRechazo, uploadFoto, deleteFoto, useDeleteBacklog,
  useRepuestosBacklogs, useSeguimiento } from '../hooks/useBacklogs'
import { SegBadge, SegDetalle } from '../components/almacen/SeguimientoBacklog'
import { DISPONIBLE } from '../lib/contraste'
import { BADGE_COLORS } from '../lib/constants'
import { SURFACE, EmptyState } from '../components/ui/Card'
import { BuscarRepuesto } from '../components/repuestos/BuscarRepuesto'
import Observaciones from './Observaciones'
import { Solped, filaSolped } from '../components/almacen/Solped'
import { useItemsAlmacen } from '../hooks/useRepuestos'

const ESTADOS = ['en_gestion', 'aprobado', 'resuelto', 'cancelado']
// nombres en pantalla; en la base siguen 'pendiente' y 'en_gestion'
const ESTADO_LABEL = { pendiente: 'Aún no definido', en_gestion: 'Solicitado', aprobado: 'Aprobado', resuelto: 'Resuelto', cancelado: 'Cancelado' }
const PRIORIDADES = ['baja', 'media', 'alta', 'critica']

function imprimirBacklog(data) {
  const eq = data.equipo
  const fecha = new Date(data.fecha + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const rows = Array.from({ length: 20 }, (_, i) => {
    const r = data.repuestos.filter(x => !x.rechazado)[i]
    return `<tr style="height:22px">
      <td style="border:1px solid #ccc;text-align:center;font-size:11px">${i + 1}</td>
      <td style="border:1px solid #ccc;font-size:11px;padding:0 4px">${r?.codigo ?? ''}</td>
      <td style="border:1px solid #ccc;font-size:11px;padding:0 4px">${r?.descripcion ?? ''}</td>
      <td style="border:1px solid #ccc;text-align:center;font-size:11px">${r?.cantidad ?? ''}</td>
      <td style="border:1px solid #ccc;font-size:11px;padding:0 4px"></td>
    </tr>`
  }).join('')

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Backlog ${eq?.codigo}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 20px; font-size: 12px; }
    h2 { text-align: center; margin-bottom: 4px; }
    .sub { text-align: center; color: #555; margin-bottom: 16px; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f0f0f0; border: 1px solid #ccc; padding: 4px; font-size: 11px; }
    .info { display: flex; gap: 24px; margin-bottom: 12px; }
    .info div { flex: 1; }
    .label { font-size: 10px; color: #777; text-transform: uppercase; }
    .val { font-weight: bold; font-size: 13px; }
    @media print { body { margin: 10px; } }
  </style></head><body>
  <h2>FORMATO DE REQUERIMIENTOS — BACKLOG</h2>
  <div class="sub">PROYECTO: ANDAYCHAHUA · ST.EQ.PR.025.F004</div>
  <div class="info">
    <div><div class="label">Equipo / Vehículo</div><div class="val">${eq?.codigo ?? ''} ${eq?.nombre ?? ''}</div></div>
    <div><div class="label">Placa</div><div class="val">${eq?.placa ?? '—'}</div></div>
    <div><div class="label">Fecha</div><div class="val">${fecha}</div></div>
    <div><div class="label">Prioridad</div><div class="val">${data.prioridad?.toUpperCase() ?? ''}</div></div>
  </div>
  ${data.descripcion ? `<div style="border:1px solid #ccc;padding:8px;margin-bottom:12px;border-radius:4px"><b>Actividad / Síntoma:</b> ${data.descripcion}</div>` : ''}
  <div style="font-weight:bold;margin-bottom:4px;font-size:12px">SOLICITUD DE REPUESTOS Y/O PARTES</div>
  <table>
    <thead><tr>
      <th style="width:35px">ITEM</th>
      <th style="width:100px">CÓDIGO SAP</th>
      <th>DESCRIPCIÓN</th>
      <th style="width:60px">CANT.</th>
      <th style="width:80px">UNIDAD</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div style="display:flex;gap:12px;margin-top:40px;border-top:1px solid #ccc;padding-top:12px">
    <div style="flex:1;text-align:center;font-size:11px"><div style="border-top:1px solid #999;margin-top:30px">ELABORADO / REVISADO</div></div>
    <div style="flex:1;text-align:center;font-size:11px"><div style="border-top:1px solid #999;margin-top:30px">SUPERVISIÓN EQUIPOS</div></div>
    <div style="flex:1;text-align:center;font-size:11px"><div style="border-top:1px solid #999;margin-top:30px">JEFE DE EQUIPOS</div></div>
    <div style="flex:1;text-align:center;font-size:11px"><div style="border-top:1px solid #999;margin-top:30px">ALMACÉN</div></div>
  </div>
  <script>window.onload = () => window.print()</script>
  </body></html>`

  const w = window.open('', '_blank', 'width=900,height=700')
  w.document.write(html)
  w.document.close()
}

const ESTADO_ICON = {
  pendiente:   <Clock size={13} className="text-orange-500" />,
  en_gestion:  <AlertTriangle size={13} className="text-amber-500" />,
  aprobado:    <CheckCircle2 size={13} className="text-blue-600" />,
  resuelto:    <CheckCircle2 size={13} className="text-emerald-500" />,
  cancelado:   <X size={13} className="text-slate-500" />,
}

// ── Tabla editable de repuestos (crear y detalle) ─────────────────────────
const FILA_VACIA = { codigo: '', descripcion: '', cantidad: 1 }
function FilasRepuestos({ filas, setFilas }) {
  const setFila = (i, k, v) => setFilas(fs => fs.map((f, j) => j === i ? { ...f, [k]: v } : f))
  const delFila = (i) => setFilas(fs => fs.length > 1 ? fs.filter((_, j) => j !== i) : fs)
  return (<>
    <div className="p-2 border-b border-sky-200">
      <BuscarRepuesto placeholder="Buscar en almacén GDS: código o descripción"
        onAgregar={r => setFilas(fs => [...fs.filter(f => f.codigo.trim() || f.descripcion.trim()), { codigo: r.codigo_norm ?? '', descripcion: r.descripcion ?? '', cantidad: 1 }])} />
    </div>
    <table className="w-full text-sm">
      <thead>
        <tr className="bg-sky-100 text-xs text-sky-700 uppercase tracking-wide">
          <th className="text-left px-3 py-2 font-medium w-36">Código SAP</th>
          <th className="text-left px-3 py-2 font-medium">Descripción</th>
          <th className="text-center px-3 py-2 font-medium w-20">Cant.</th>
          <th className="w-8" />
        </tr>
      </thead>
      <tbody>
        {filas.map((f, i) => (
          <tr key={i} className="border-t border-sky-200">
            <td className="px-2 py-1.5">
              <input value={f.codigo} onChange={e => setFila(i,'codigo',e.target.value)}
                placeholder="Ej: 23068345"
                className="w-full px-2 py-1 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-sky-500 bg-white font-mono" />
            </td>
            <td className="px-2 py-1.5">
              <input value={f.descripcion} onChange={e => setFila(i,'descripcion',e.target.value)}
                placeholder="Nombre del repuesto..."
                className="w-full px-2 py-1 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-sky-500 bg-white" />
            </td>
            <td className="px-2 py-1.5">
              <input type="number" min="1" value={f.cantidad} onChange={e => setFila(i,'cantidad',e.target.value)}
                className="w-full px-2 py-1 border border-slate-200 rounded text-xs text-center focus:outline-none focus:ring-1 focus:ring-sky-500 bg-white" />
            </td>
            <td className="px-1 py-1.5 text-center">
              <button type="button" onClick={() => delFila(i)} className="text-slate-500 hover:text-red-500 transition-colors cursor-pointer">
                <X size={13} />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </>)
}

// ── Formulario rápido de creación ──────────────────────────────────────────
function BacklogForm({ onClose, esDiverso = false }) {
  const { data: equipos = [] } = useEquiposSelect()
  const create = useCreateBacklog()
  const addRep = useAddRepuesto()
  const creado = useRef(null) // si falla un repuesto, el reintento sigue con el mismo backlog
  const [filas, setFilas] = useState([FILA_VACIA])
  const [form, setForm] = useState({ equipo_id: '', fecha: new Date().toLocaleDateString('sv'), solicitante: '', descripcion: '', prioridad: 'media' })
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  const [err, setErr] = useState({})
  const [serverErr, setServerErr] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setServerErr('')
    const errs = {}
    if (!esDiverso && !form.equipo_id) errs.equipo_id = 'Requerido'
    if (!form.solicitante.trim()) errs.solicitante = 'Requerido'
    if (!form.descripcion.trim()) errs.descripcion = 'Requerido'
    if (Object.keys(errs).length) { setErr(errs); return }
    try {
      creado.current ??= await create.mutateAsync({
        ...form,
        estado: 'en_gestion', // nace como Solicitado
        equipo_id: esDiverso ? null : form.equipo_id,
        es_diverso: esDiverso,
      })
      for (const f of filas.filter(f => f.codigo.trim() || f.descripcion.trim())) {
        await addRep.mutateAsync({ backlog_id: creado.current.id, codigo: f.codigo, descripcion: f.descripcion, cantidad: Number(f.cantidad) || 1 })
        setFilas(fs => fs.filter(x => x !== f))
      }
      onClose()
    } catch (ex) {
      setServerErr(ex?.message ?? 'Error al guardar. Recarga la página e intenta de nuevo.')
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4"
      onKeyDown={e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault() }}>
      {esDiverso
        ? <div className="flex items-center gap-2 rounded-lg bg-violet-50 border border-violet-200 px-3 py-2 text-sm text-violet-700">
            🗂 Solicitud diversa — sin equipo asignado (conos, EPP, herramientas generales, etc.)
          </div>
        : <Select label="Equipo *" value={form.equipo_id} onChange={set('equipo_id')} error={err.equipo_id}>
            <option value="">Seleccionar equipo...</option>
            {equipos.map(eq => <option key={eq.id} value={eq.id}>{eq.codigo} – {eq.nombre}</option>)}
          </Select>
      }
      {!esDiverso && form.equipo_id && (
        <p className="-mt-2 text-sm text-slate-600">Chasis: <span className="font-mono font-semibold text-slate-900">{equipos.find(eq => eq.id === form.equipo_id)?.serie || '—'}</span></p>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Input label="Fecha *" type="date" value={form.fecha} onChange={set('fecha')} />
        <Select label="Prioridad" value={form.prioridad} onChange={set('prioridad')}>
          {PRIORIDADES.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase()+p.slice(1)}</option>)}
        </Select>
      </div>
      <Input label="Solicitante *" value={form.solicitante} onChange={set('solicitante')} error={err.solicitante}
        placeholder="Nombre del técnico o jefe que solicita" />
      <Textarea label={`${esDiverso ? 'Qué se necesita *' : 'Descripción / necesidad'}`} value={form.descripcion} onChange={set('descripcion')}
        error={err.descripcion}
        placeholder={esDiverso ? 'Ej: 10 conos de seguridad, recarga gas aire acondicionado oficina' : '¿Qué falta o qué se necesita?'} rows={3} />
      <div>
        <div className="text-sm font-semibold text-slate-900 flex items-center gap-2 mb-2"><Package size={14} /> Repuestos / Materiales</div>
        <div className="border border-sky-200 rounded-xl bg-sky-50">
          <FilasRepuestos filas={filas} setFilas={setFilas} />
          <div className="px-3 py-2 border-t border-sky-200">
            <button type="button" onClick={() => setFilas(fs => [...fs, FILA_VACIA])}
              className="flex items-center gap-1 text-xs text-sky-600 hover:text-sky-800 cursor-pointer transition-colors font-medium">
              <Plus size={12} /> Agregar fila
            </button>
          </div>
        </div>
      </div>
      {serverErr && <p className="text-sm font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{serverErr}</p>}
      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={create.isPending || addRep.isPending}>
          {create.isPending || addRep.isPending ? 'Creando...' : 'Crear Backlog'}
        </Button>
      </div>
    </form>
  )
}

// ── Vista de detalle ───────────────────────────────────────────────────────
function BacklogDetalle({ backlogId, onClose }) {
  const { data, isLoading, refetch } = useBacklogDetail(backlogId)
  // ¿llegó cada repuesto? (SOLPED → guía → salida), solo informativo
  const repsSeg = useMemo(() => data?.repuestos.filter(r => !r.rechazado).map(r => ({ ...r, equipo: data.equipo?.codigo, fecha: data.fecha })), [data])
  const seg = useSeguimiento(repsSeg)
  const [verSeg, setVerSeg] = useState(null)
  const update = useUpdateBacklog()
  const addRep = useAddRepuesto()
  const delRep = useDeleteRepuesto()
  const rechazo = useToggleRechazo()
  const updRep = useUpdateRepuesto()
  const { data: equipos = [] } = useEquiposSelect()
  const fileRef = useRef()
  const [uploading, setUploading] = useState(false)
  const [ed, setEd] = useState(null)        // null = viendo; { form, filas } = editando
  const [guardando, setGuardando] = useState(false)
  const [solped, setSolped] = useState(null)
  const { items } = useItemsAlmacen()
  // Backlog aprobado → SOLPED prellenada con los repuestos no tachados; no guarda nada hasta Guardar/Imprimir/PDF
  const generarSolped = () => {
    const reps = data.repuestos.filter(r => !r.rechazado)
    setSolped({
      filas: reps.map(r => {
        const c = (r.codigo ?? '').trim()
        const f = filaSolped(c, r.descripcion, r.cantidad)
        return { ...f, descripcion: c ? f.descripcion : (r.descripcion ?? ''), categoria: data.equipo?.codigo ?? '' }
      }),
      avisos: reps.flatMap(r => {
        const s = seg?.get(r.id), n = `${r.codigo || ''} ${r.descripcion || ''}`.trim()
        return s?.solped ? [`${n} — ya en SOLPED N° ${s.solped.numero}`] : s?.estado === 'almacen' ? [`${n} — hay ${s.stock} en almacén`] : []
      }),
    })
  }

  const handleFotoUpload = async (e) => {
    const files = Array.from(e.target.files)
    if (!files.length) return
    setUploading(true)
    try {
      for (const f of files) await uploadFoto(backlogId, f)
      refetch()
    } catch (err) {
      alert('Error al subir foto: ' + err.message)
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const handleDelFoto = async (foto) => {
    if (!confirm('¿Eliminar esta foto?')) return
    try { await deleteFoto(foto); refetch() }
    catch (err) { alert('Error: ' + err.message) }
  }

  const empezarEdicion = (filaNueva = false) => setEd({
    form: { equipo_id: data.equipo_id ?? '', fecha: data.fecha, solicitante: data.solicitante ?? '', prioridad: data.prioridad, descripcion: data.descripcion ?? '' },
    filas: [...data.repuestos.map(r => ({ id: r.id, codigo: r.codigo ?? '', descripcion: r.descripcion ?? '', cantidad: r.cantidad })), ...(filaNueva || !data.repuestos.length ? [FILA_VACIA] : [])],
  })
  const setF = k => e => setEd(x => ({ ...x, form: { ...x.form, [k]: e.target.value } }))

  // Guarda cabecera + repuestos: borra los quitados/vaciados, actualiza los cambiados, inserta los nuevos
  const guardarEdicion = async () => {
    const { form, filas } = ed
    if (!form.solicitante.trim()) return alert('El solicitante es obligatorio.')
    if (!data.es_diverso && !form.equipo_id) return alert('Elige el equipo.')
    setGuardando(true)
    try {
      await update.mutateAsync({ id: backlogId, ...form, equipo_id: data.es_diverso ? null : form.equipo_id })
      const llenas = filas.filter(f => f.codigo.trim() || f.descripcion.trim())
      for (const r of data.repuestos)
        if (!llenas.some(f => f.id === r.id)) await delRep.mutateAsync({ id: r.id, backlog_id: backlogId })
      for (const f of llenas) {
        const v = { backlog_id: backlogId, codigo: f.codigo.trim(), descripcion: f.descripcion.trim(), cantidad: Number(f.cantidad) || 1 }
        const orig = data.repuestos.find(r => r.id === f.id)
        if (!orig) await addRep.mutateAsync(v)
        else if (orig.codigo !== v.codigo || orig.descripcion !== v.descripcion || orig.cantidad !== v.cantidad) await updRep.mutateAsync({ id: f.id, ...v })
      }
      setEd(null)
    } catch (err) {
      alert('No se pudo guardar: ' + err.message)
    } finally {
      setGuardando(false)
    }
  }

  if (isLoading) return <div className="py-10 text-center text-slate-500">Cargando...</div>
  if (!data) return null

  const eq = data.equipo
  const gestion = data.estado === 'en_gestion'  // solo en "Solicitado" se tachan repuestos no aprobados

  if (ed) return (
    <div className="flex flex-col gap-4" onKeyDown={e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault() }}>
      {!data.es_diverso && (
        <Select label="Equipo *" value={ed.form.equipo_id} onChange={setF('equipo_id')}>
          <option value="">Seleccionar equipo...</option>
          {equipos.map(q => <option key={q.id} value={q.id}>{q.codigo} – {q.nombre}</option>)}
        </Select>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Input label="Fecha" type="date" value={ed.form.fecha} onChange={setF('fecha')} />
        <Select label="Prioridad" value={ed.form.prioridad} onChange={setF('prioridad')}>
          {PRIORIDADES.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase()+p.slice(1)}</option>)}
        </Select>
      </div>
      <Input label="Solicitante *" value={ed.form.solicitante} onChange={setF('solicitante')} />
      <Textarea label="Descripción / necesidad" value={ed.form.descripcion} onChange={setF('descripcion')} rows={3} />
      <div>
        <div className="text-sm font-semibold text-slate-900 flex items-center gap-2 mb-2"><Package size={14} /> Repuestos / Materiales</div>
        <div className="border border-sky-200 rounded-xl bg-sky-50">
          <FilasRepuestos filas={ed.filas} setFilas={fn => setEd(x => ({ ...x, filas: typeof fn === 'function' ? fn(x.filas) : fn }))} />
          <div className="px-3 py-2 border-t border-sky-200">
            <button type="button" onClick={() => setEd(x => ({ ...x, filas: [...x.filas, FILA_VACIA] }))}
              className="flex items-center gap-1 text-xs text-sky-600 hover:text-sky-800 cursor-pointer transition-colors font-medium">
              <Plus size={12} /> Agregar fila
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-500 mt-1">Para quitar un repuesto bórralo con la ✕ o deja vacíos su código y descripción.</p>
      </div>
      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <Button variant="secondary" onClick={() => setEd(null)} disabled={guardando}>Cancelar</Button>
        <Button onClick={guardarEdicion} disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar cambios'}</Button>
      </div>
    </div>
  )

  return (
    <div className="flex flex-col gap-5">
      {/* Header info */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1">
          <div className="text-xs text-slate-500">Equipo</div>
          <div className="font-semibold text-slate-900">{eq?.codigo} — {eq?.nombre}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Fecha</div>
          <div className="text-sm text-slate-700">{new Date(data.fecha+'T00:00:00').toLocaleDateString('es-PE',{day:'2-digit',month:'2-digit',year:'numeric'})}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Solicitante</div>
          <div className="text-sm text-slate-700">{data.solicitante}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <Badge value={data.prioridad} />
        <select
          value={data.estado}
          onChange={e => {
            const estado = e.target.value
            // shortcut: clave fija en el navegador (filtro de rol, no seguridad real); si se necesita control fuerte, usar cuentas por rol en Supabase
            if (estado === 'aprobado') {
              const t = window.prompt('Contraseña de residente para pasar a "Aprobado":')
              if (t == null) return
              if (t.trim().toUpperCase() !== 'RESIDENTE') return alert('Contraseña incorrecta. El estado no cambió.')
            }
            update.mutate({ id: backlogId, estado })
          }}
          className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white text-slate-700 cursor-pointer"
        >
          {ESTADOS.map(s => <option key={s} value={s}>{ESTADO_LABEL[s]}</option>)}
        </select>
      </div>

      {data.descripcion && (
        <div className="bg-slate-50 rounded-xl p-3 text-sm text-slate-600">{data.descripcion}</div>
      )}

      {/* Repuestos */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2"><Package size={14} /> Repuestos / Materiales</h3>
          <div className="flex gap-2">
            {data.estado === 'aprobado' && data.repuestos.some(r => !r.rechazado) && (
              <Button onClick={generarSolped}>Generar SOLPED</Button>
            )}
            <Button variant="ghost" onClick={() => empezarEdicion(true)}><Plus size={13} /> Agregar</Button>
          </div>
        </div>
        {solped && <Solped items={items} prellenado={solped} onClose={() => setSolped(null)} />}

        {data.repuestos.length === 0 && (
          <p className="text-sm text-slate-500 py-2">Sin repuestos aún</p>
        )}
        {data.repuestos.map(r => (
          <div key={r.id} className="border-b border-slate-100 last:border-0">
          <div className={`flex items-center justify-between gap-2 py-2 ${r.rechazado ? 'line-through text-slate-400' : ''}`}>
            <div>
              {r.codigo && <span className={`text-xs font-mono px-1.5 py-0.5 rounded mr-2 ${r.rechazado ? 'bg-red-50' : 'bg-slate-100'}`}>{r.codigo}</span>}
              <span className={`text-sm ${r.rechazado ? '' : 'text-slate-700'}`}>{r.descripcion || '—'}</span>
              {r.rechazado && <span className="ml-2 text-[11px] font-semibold text-red-500 no-underline inline-block">NO APROBADO</span>}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500">x{r.cantidad}</span>
              {!r.rechazado && <SegBadge s={seg?.get(r.id)} abierto={verSeg === r.id} onClick={() => setVerSeg(v => v === r.id ? null : r.id)} />}
              {gestion && (
                <button onClick={() => rechazo.mutate({ id: r.id, backlog_id: backlogId, rechazado: !r.rechazado })}
                  title={r.rechazado ? 'Volver a aprobar' : 'No aprobado (tachar)'} aria-label={r.rechazado ? 'Volver a aprobar' : 'Marcar no aprobado'}
                  className={`no-underline rounded px-1.5 py-0.5 text-xs font-bold cursor-pointer transition-colors ${r.rechazado ? 'text-emerald-600 hover:bg-emerald-50' : 'text-red-500 hover:bg-red-50'}`}>
                  {r.rechazado ? '↺' : <X size={14} />}
                </button>
              )}
              {(
                <button onClick={() => confirm('¿Eliminar este repuesto de la solicitud?') && delRep.mutate({ id: r.id, backlog_id: backlogId })}
                  aria-label="Eliminar repuesto" className="text-slate-500 hover:text-red-500 transition-colors cursor-pointer">
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
          {verSeg === r.id && seg?.get(r.id) && <SegDetalle s={seg.get(r.id)} equipo={eq?.codigo} fecha={data.fecha} />}
          </div>
        ))}
      </div>

      {/* Fotos */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2"><Image size={14} /> Fotos</h3>
          <Button variant="ghost" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <Upload size={13} /> {uploading ? 'Subiendo...' : 'Subir foto'}
          </Button>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFotoUpload} />
        </div>

        {data.fotos.length === 0 && (
          <p className="text-sm text-slate-500 py-2">Sin fotos aún</p>
        )}
        <div className="grid grid-cols-3 gap-2">
          {data.fotos.map(f => {
            const url = supabase.storage.from('backlog-fotos').getPublicUrl(f.storage_path).data?.publicUrl
            return (
              <div key={f.id} className="relative group rounded-lg overflow-hidden border border-slate-200 aspect-square bg-slate-100">
                <img src={url} alt={f.nombre} className="w-full h-full object-cover" />
                {<button onClick={() => handleDelFoto(f)}
                  className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <X size={10} />
                </button>}
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <Button variant="secondary" onClick={() => empezarEdicion()}><Pencil size={14} /> Editar</Button>
        <Button variant="secondary" onClick={() => imprimirBacklog(data)}>🖨 Imprimir PDF</Button>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
      </div>
    </div>
  )
}

// ── Tarjeta de backlog en la lista ─────────────────────────────────────────
const BORRABLE = (estado) => estado !== 'aprobado' && estado !== 'resuelto' // aprobados y resueltos quedan como histórico

function BacklogCard({ bl, onClick, llegada }) {
  const borrar = useDeleteBacklog()
  const cls = BADGE_COLORS[bl.prioridad] ?? 'bg-slate-100 text-slate-600 border-slate-200'
  const borderCol = {
    pendiente: 'border-l-orange-400',
    en_gestion: 'border-l-amber-400',
    aprobado: 'border-l-blue-500',
    resuelto: 'border-l-emerald-400',
    cancelado: 'border-l-slate-300',
  }[bl.estado] ?? 'border-l-slate-200'

  return (
    <div className="relative">
    <button onClick={onClick}
      className={`w-full h-full text-left ${SURFACE} border-l-4 ${borderCol} p-4 hover:shadow-md transition-all group`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            {ESTADO_ICON[bl.estado]}
            {bl.es_diverso
              ? <span className="font-semibold text-violet-700 text-sm">🗂 DIVERSO</span>
              : <><span className="font-semibold text-slate-900 font-mono text-sm">{bl.equipo?.codigo}</span>
                  <span className="text-slate-500 text-xs truncate">{bl.equipo?.nombre}</span></>
            }
          </div>
          <div className="text-sm text-slate-600 line-clamp-1">{bl.descripcion || 'Sin descripción'}</div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {new Date(bl.fecha+'T00:00:00').toLocaleDateString('es-PE',{day:'2-digit',month:'2-digit',year:'numeric'})} · {bl.solicitante}
          </div>
          {(llegada?.n > 0 || llegada?.entregado > 0) && (
            <div className="flex flex-wrap gap-1 mt-1.5 text-[11px] font-semibold tabular-nums">
              {llegada.n > 0 && <span className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5">{llegada.n}/{llegada.total} repuestos disponibles</span>}
              {llegada.entregado > 0 && <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">{llegada.entregado} entregados</span>}
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className={`text-[12px] font-bold px-2 py-0.5 rounded-full border ${cls}`}>
            {bl.prioridad.toUpperCase()}
          </span>
          <ChevronRight size={15} className="text-slate-500 group-hover:text-sky-500 transition-colors" />
        </div>
      </div>
    </button>
    {BORRABLE(bl.estado) && (
      <button type="button" aria-label={`Eliminar backlog ${bl.es_diverso ? 'diverso' : bl.equipo?.codigo ?? ''}`} title="Eliminar backlog"
        disabled={borrar.isPending}
        onClick={() => confirm(`¿Eliminar este backlog${bl.equipo?.codigo ? ' de ' + bl.equipo.codigo : ''}? Se borran también sus repuestos y fotos.`)
          && borrar.mutate(bl.id, { onError: (e) => alert('No se pudo eliminar: ' + e.message) })}
        className="absolute bottom-2.5 right-2.5 p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors disabled:opacity-50">
        <Trash2 size={15} />
      </button>
    )}
    </div>
  )
}

// ── Página principal ───────────────────────────────────────────────────────
const FILTROS = ['todos','en_gestion','aprobado','resuelto','diversos']

export default function Backlogs() {
  const { data: backlogs = [], isLoading } = useBacklogs()
  const repsTodos = useRepuestosBacklogs()
  const segTodos = useSeguimiento(repsTodos)
  const llegada = useMemo(() => {
    const m = new Map()
    for (const r of segTodos ? repsTodos : []) {
      const x = m.get(r.backlog_id) ?? { n: 0, total: 0, entregado: 0 }
      const e = segTodos.get(r.id)?.estado
      x.total++; if (DISPONIBLE.has(e)) x.n++; if (e === 'entregado') x.entregado++
      m.set(r.backlog_id, x)
    }
    return m
  }, [repsTodos, segTodos])
  const [showForm, setShowForm] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [filtro, setFiltro] = useState('todos')
  const [vista, setVista] = useState('backlogs')

  const normales = backlogs.filter(b => !b.es_diverso)
  const diversos = backlogs.filter(b => b.es_diverso)
  const base = filtro === 'diversos' ? diversos : normales
  const lista = (filtro === 'todos' || filtro === 'diversos') ? base : base.filter(b => b.estado === filtro)
  const counts = { todos: normales.length, diversos: diversos.length }
  for (const f of ['pendiente','en_gestion','aprobado','resuelto','cancelado']) {
    counts[f] = normales.filter(b => b.estado === f).length
  }

  return (
    <div className="p-4 md:p-5">
      <PageHeader
        title="Backlogs de Repuestos"
        subtitle="Solicitudes de materiales y observaciones por equipo"
      />

      <div className="flex flex-wrap gap-2 mb-4">
        {[['backlogs', 'Backlogs', Package], ['observaciones', 'Observaciones', MessageSquare]].map(([v, l, Icon]) => (
          <button key={v} onClick={() => setVista(v)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer transition-colors ${vista === v ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            <Icon size={15} aria-hidden /> {l}
          </button>
        ))}
      </div>

      {vista === 'observaciones' ? <Observaciones embebido /> : <>
      {/* Tabs de estado */}
      <div className="flex gap-1 mb-5 border-b border-slate-200">
        {FILTROS.map(f => (
          <button key={f} onClick={() => setFiltro(f)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px cursor-pointer ${
              filtro === f
                ? f === 'diversos' ? 'border-violet-600 text-slate-900' : 'border-sky-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            {f === 'todos' ? 'Todos' : f === 'diversos' ? '🗂 Diversos' : ESTADO_LABEL[f]}
            <span className={`px-1.5 py-0.5 rounded-full text-xs ${
              filtro === f
                ? f === 'diversos' ? 'bg-violet-100 text-violet-700' : 'bg-sky-100 text-sky-700'
                : 'bg-slate-100 text-slate-500'
            }`}>
              {counts[f] ?? 0}
            </span>
          </button>
        ))}
        <div className="flex-1" />
        <div className="flex items-center pb-1">
          <Button onClick={() => setShowForm(true)}>
            <Plus size={14} /> Nuevo Backlog
          </Button>
        </div>
      </div>

      {isLoading && <p className="text-slate-500 text-sm text-center py-10">Cargando...</p>}

      {!isLoading && lista.length === 0 && (
        <div className={SURFACE}>
          <EmptyState icon={Package} title={`No hay backlogs ${filtro !== 'todos' ? `en estado "${filtro}"` : ''}`}
            action={<Button onClick={() => setShowForm(true)}><Plus size={14} /> Nuevo Backlog</Button>} />
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {lista.map(bl => (
          <BacklogCard key={bl.id} bl={bl} llegada={llegada.get(bl.id)} onClick={() => setSelectedId(bl.id)} />
        ))}
      </div>
      </>}

      {/* Modal creación */}
      <Modal open={showForm} onClose={() => setShowForm(false)} safeClose
        title={filtro === 'diversos' ? 'Nueva Solicitud Diversa' : 'Nuevo Backlog de Repuesto'} size="lg">
        <BacklogForm esDiverso={filtro === 'diversos'} onClose={() => setShowForm(false)} />
      </Modal>

      {/* Modal detalle */}
      <Modal open={!!selectedId} onClose={() => setSelectedId(null)} safeClose title="Detalle del Backlog" size="lg">
        {selectedId && <BacklogDetalle backlogId={selectedId} onClose={() => setSelectedId(null)} />}
      </Modal>
    </div>
  )
}
