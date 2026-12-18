import { useState, useMemo, useEffect } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { SURFACE, KpiCard, EmptyState, StatusDot } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { Input, Select } from '../components/ui/Input'
import { OTForm, SISTEMAS } from '../components/ordenes/OTForm'
import { OTDetalle } from '../components/ordenes/OTDetalle'
import { DigitalizarCuaderno } from '../components/reportes/DigitalizarCuaderno'
import { useOrdenes, useDeleteOT, useUpdateOT } from '../hooks/useOrdenes'
import { TIPOS_MANTENIMIENTO } from '../lib/constants'
import { useNavigate } from 'react-router-dom'
import { usePlanPM, pmVis } from '../hooks/useMantenimiento'
import {
  useMonoxido, useRevisionesTecnicas, useFrenosData,
  MONOXIDO_INTERVALO, RT_INTERVALO, FRENOS_INTERVALO, estadoIntervalo, diasDesde,
} from '../hooks/useMonoxidoRT'
import { ShieldCheck, Wind, Gauge } from 'lucide-react'
import { Plus, Edit2, Trash2, AlertCircle, ClipboardList, Wrench, CheckCircle2, CalendarDays, Camera } from 'lucide-react'

const thisMonth = () => {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`
}
const NEXT_ESTADO = { abierta: 'en_proceso', en_proceso: 'cerrada' }
// OT de preventivo sin sistema cargado se muestran como PREVENTIVO
const sistemaDe = (o) => o.sistema || (o.tipo === 'preventivo' ? 'PREVENTIVO' : null)
// Alertas de RT / Monóxido / Frenos con la misma regla que sus páginas
const contarAlertas = ({ equipos = [], ultimos = {} }, intervalo) => {
  const est = equipos.map(e => estadoIntervalo(ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null, intervalo))
  return { vencidos: est.filter(s => s === 'vencido').length, proximos: est.filter(s => s === 'proximo').length }
}
const ESTADO_TONO = { abierta: 'sky', en_proceso: 'amber', cerrada: 'emerald', pendiente: 'amber', cancelada: 'slate' }
const pmDe = (o) => o.titulo?.match(/^PM#\d+\s*—\s*PM(\d)/)?.[1]
// Tipo "preventivo" = solo los PM del plan; el resto de OT marcadas preventivo se filtra por su sistema (ej. LUBRICACION)
const tipoDe = (o) => o.tipo === 'preventivo' && !pmDe(o) ? (o.sistema || 'OTROS') : o.tipo
// Buscador global: todo el texto de la OT (equipo, técnico, trabajos, observaciones, fechas…), sin tildes
const norm = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const valores = (v) => v && typeof v === 'object' ? Object.values(v).flatMap(valores) : v == null ? [] : [v]
const fechaTxt = (f) => f ? new Date(f).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''
const textoOT = (o) => norm([...valores(o), sistemaDe(o), tipoDe(o), fechaTxt(o.fecha_apertura), fechaTxt(o.fecha_inicio), fechaTxt(o.fecha_cierre)].join(' ').replace(/_/g, ' '))

export function OrdenesTrabajo() {
  const { data: ordenes = [], isLoading, error } = useOrdenes()
  const deleteOT = useDeleteOT()
  const updateOT = useUpdateOT()
  const [showForm, setShowForm] = useState(false)
  const [editOT, setEditOT] = useState(null)
  const [detalleOT, setDetalleOT] = useState(null)
  const [cuaderno, setCuaderno] = useState(false)
  const [aviso, setAviso] = useState(null)
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), 5000); return () => clearTimeout(t) }, [aviso])
  const [search, setSearch] = useState('')
  const [fSistema, setFSistema] = useState('')
  const [fTipo, setFTipo] = useState('')
  const [fLinea, setFLinea] = useState('')
  const [fEstado, setFEstado] = useState('')

  const navigate = useNavigate()
  const { pmBase } = usePlanPM()
  const tiposFiltro = useMemo(() => [...new Set([...Object.values(TIPOS_MANTENIMIENTO), ...ordenes.map(tipoDe)])], [ordenes])
  const alertas = [
    { label: 'Revisión Técnica', to: '/revisiones-tecnicas', icon: ShieldCheck, ...contarAlertas(useRevisionesTecnicas(), RT_INTERVALO) },
    { label: 'Monóxido CO', to: '/monoxido', icon: Wind, ...contarAlertas(useMonoxido(), MONOXIDO_INTERVALO) },
    { label: 'Frenos', to: '/frenos', icon: Gauge, ...contarAlertas(useFrenosData(), FRENOS_INTERVALO) },
  ]
  const totalMes = useMemo(() => ordenes.filter(o => o.fecha_apertura?.startsWith(thisMonth())).length, [ordenes])

  const indice = useMemo(() => new Map(ordenes.map(o => [o.id, textoOT(o)])), [ordenes])
  const filtered = useMemo(() => {
    const palabras = norm(search).split(/\s+/).filter(Boolean)
    return ordenes.filter(o => {
    if (palabras.length && !palabras.every(w => indice.get(o.id).includes(w))) return false
    if (fEstado && o.estado !== fEstado) return false
    if (fSistema && sistemaDe(o) !== fSistema) return false
    if (fTipo && tipoDe(o) !== fTipo) return false
    if (fLinea && o.equipo?.linea !== fLinea) return false
    return true
  })
  }, [ordenes, indice, search, fSistema, fTipo, fLinea, fEstado])

  const openNew = () => { setEditOT(null); setShowForm(true) }
  const openEdit = (ot, e) => { e.stopPropagation(); setEditOT(ot); setShowForm(true) }

  const handleEstado = (ot, e) => {
    e.stopPropagation()
    const next = NEXT_ESTADO[ot.estado]
    if (!next) return
    const patch = { id: ot.id, estado: next }
    if (next === 'en_proceso') patch.fecha_inicio = new Date().toISOString()
    if (next === 'cerrada') patch.fecha_cierre = new Date().toISOString()
    updateOT.mutate(patch)
  }

  const handleDelete = (id, e) => {
    e.stopPropagation()
    if (window.confirm('¿Eliminar esta OT?')) deleteOT.mutate(id)
  }

  if (isLoading) return <div className="flex items-center justify-center h-64 text-slate-500">Cargando órdenes...</div>
  if (error) return <div className="flex items-center gap-2 text-red-600 p-6"><AlertCircle size={16} /> Error al cargar órdenes</div>

  return (
    <div className="flex flex-col h-full p-4 md:p-6 gap-4">
      <PageHeader
        title="Órdenes de Trabajo"
        subtitle="Gestión de mantenimiento"
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setCuaderno(true)}><Camera size={15} aria-hidden /> Digitalizar Cuaderno</Button>
            <Button onClick={openNew}><Plus size={15} /> Nueva OT</Button>
          </div>
        }
      />

      {/* KPIs — fijos */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 shrink-0">
        {alertas.map(a => (
          <KpiCard key={a.to} icon={a.icon} onClick={() => navigate(a.to)}
            tone={a.vencidos ? 'red' : a.proximos ? 'amber' : 'emerald'}
            label={`${a.label} · vencidos`} value={a.vencidos}
            sub={`${a.proximos} próximo(s) a vencer`} />
        ))}
        <KpiCard icon={CalendarDays} tone="slate" label="OT del mes" value={totalMes} />
      </div>

      {/* Tabla con toolbar de filtros */}
      <div className={`${SURFACE} flex-1 min-h-0 flex flex-col overflow-hidden`}>
        <div className="border-b border-slate-200 p-3 grid grid-cols-2 md:grid-cols-6 gap-3 shrink-0">
          <Input placeholder="Buscar en todo: equipo, técnico, trabajo, falla, fecha…" value={search} onChange={e => setSearch(e.target.value)} className="col-span-2" />
          <Select value={fSistema} onChange={e => setFSistema(e.target.value)}>
            <option value="">Todo sistema</option>
            {SISTEMAS.filter(v => v !== 'PREVENTIVO').map(v => <option key={v} value={v}>{v}</option>)}
          </Select>
          <Select value={fTipo} onChange={e => setFTipo(e.target.value)}>
            <option value="">Todo tipo</option>
            {tiposFiltro.map(v => <option key={v} value={v}>{v}</option>)}
          </Select>
          <Select value={fLinea} onChange={e => setFLinea(e.target.value)}>
            <option value="">Línea</option>
            <option value="blanca">Blanca</option>
            <option value="amarilla">Amarilla</option>
          </Select>
          <Select value={fEstado} onChange={e => setFEstado(e.target.value)}>
            <option value="">Todo estado</option>
            <option value="abierta">Abierta</option>
            <option value="en_proceso">En proceso</option>
            <option value="cerrada">Cerrada</option>
          </Select>
          {(search || fSistema || fTipo || fLinea || fEstado) && (
            <p className="col-span-2 md:col-span-6 text-xs text-slate-500">
              {filtered.length} de {ordenes.length} OT ·{' '}
              <button className="text-sky-700 hover:underline" onClick={() => { setSearch(''); setFSistema(''); setFTipo(''); setFLinea(''); setFEstado('') }}>Limpiar filtros</button>
            </p>
          )}
        </div>

        {/* Lista con scroll propio */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
        {filtered.length === 0 && (
          <EmptyState
            icon={ClipboardList}
            title="No hay órdenes que coincidan"
            text="Ajusta los filtros o crea una nueva orden de trabajo."
            action={<Button onClick={openNew}><Plus size={15} /> Nueva OT</Button>}
          />
        )}
        {filtered.length > 0 && (
          <div className="hidden md:flex items-center gap-3 px-4 py-2.5 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200 sticky top-0 z-10">
            <div className="w-24 shrink-0">OT</div>
            <div className="w-24 shrink-0">Equipo</div>
            <div className="w-32 shrink-0">Fecha</div>
            <div className="w-28 shrink-0">Sistema</div>
            <div className="flex-1 min-w-0">Trabajos</div>
            <div className="shrink-0 w-24">Estado</div>
            <div className="shrink-0 w-16" />
          </div>
        )}
        {filtered.map((ot) => {
          const fecha = ot.fecha_inicio ?? ot.fecha_apertura
          const fechaStr = fecha
            ? new Date(fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
            : '—'
          const horaStr = fecha
            ? new Date(fecha).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })
            : ''

          // Duración de la reparación
          let duracion = null
          if (ot.fecha_inicio && ot.fecha_cierre) {
            const mins = Math.round((new Date(ot.fecha_cierre) - new Date(ot.fecha_inicio)) / 60000)
            if (mins >= 60) duracion = `${Math.floor(mins/60)}h ${mins%60 > 0 ? (mins%60)+'min' : ''}`.trim()
            else if (mins > 0) duracion = `${mins} min`
          } else if (ot.horas_trabajo) {
            const h = Number(ot.horas_trabajo)
            duracion = h >= 1 ? `${h}h` : `${Math.round(h*60)} min`
          }

          const tecnico = ot.creado_por || (ot.tecnico ? `${ot.tecnico.nombre} ${ot.tecnico.apellido}` : null)
          const pm = pmDe(ot)

          return (
            <div key={ot.id}
              className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 last:border-b-0 hover:bg-slate-50/80 cursor-pointer transition-colors group"
              onClick={() => setDetalleOT(ot)}>

              {/* Numero OT */}
              <div className="w-24 shrink-0">
                <p className="font-semibold font-mono tabular-nums text-slate-800 text-sm leading-none">{ot.numero}</p>
                {pm && <span className="inline-block mt-1 text-[11px] font-semibold text-violet-700 bg-violet-50 rounded px-1.5 py-0.5">PM{pm}</span>}
              </div>

              {/* Equipo */}
              <div className="w-24 shrink-0">
                <span className="font-mono font-semibold text-xs bg-slate-100 text-slate-800 rounded-md px-2 py-0.5">{ot.equipo?.codigo}</span>
                <p className="text-xs text-slate-500 truncate mt-1">{ot.equipo?.nombre}</p>
              </div>

              {/* Fecha + duración */}
              <div className="w-32 shrink-0">
                <p className="text-sm text-slate-800 leading-none tabular-nums">{fechaStr}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  {horaStr && <span className="text-xs text-slate-500 tabular-nums">{horaStr}</span>}
                  {duracion && <span className="text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded tabular-nums">{duracion}</span>}
                </div>
              </div>

              {/* Sistema */}
              <div className="w-28 shrink-0">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider leading-none truncate">{sistemaDe(ot) ?? '—'}</p>
              </div>

              {/* Trabajos realizados */}
              <div className="flex-1 min-w-0">
                {ot.trabajos_realizados
                  ? <p className="text-sm font-medium text-slate-800 truncate">{pm ? ot.trabajos_realizados.replace(/PM#(\d+)/, (_, n) => `PM#${pmVis(n, pmBase[ot.equipo_id])}`) : ot.trabajos_realizados}</p>
                  : <p className="text-sm text-slate-500 italic">Sin trabajos registrados</p>
                }
                {tecnico && <p className="text-xs text-slate-500 truncate">{tecnico}</p>}
              </div>

              {/* Estado */}
              <div className="shrink-0 w-24">
                <button onClick={e => { e.stopPropagation(); handleEstado(ot, e) }}
                  title={NEXT_ESTADO[ot.estado] ? `Avanzar a ${NEXT_ESTADO[ot.estado]}` : 'Estado final'}
                  className={NEXT_ESTADO[ot.estado] ? 'cursor-pointer hover:opacity-70' : 'cursor-default'}>
                  <StatusDot tone={ESTADO_TONO[ot.estado] ?? 'slate'}>{ot.estado}</StatusDot>
                </button>
              </div>

              {/* Acciones */}
              <div className="flex gap-0.5 shrink-0 w-16 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
                onClick={e => e.stopPropagation()}>
                <Button size="sm" variant="ghost" title="Editar OT" onClick={(e) => openEdit(ot, e)}><Edit2 size={13} /></Button>
                <Button size="sm" variant="ghost" title="Eliminar OT" onClick={(e) => handleDelete(ot.id, e)}><Trash2 size={13} /></Button>
              </div>
            </div>
          )
        })}
        </div>
      </div>

      {/* Modals */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editOT ? 'Editar OT' : 'Nueva OT'}>
        <OTForm ot={editOT} onClose={() => setShowForm(false)} />
      </Modal>
      {detalleOT && <OTDetalle ot={detalleOT} onClose={() => setDetalleOT(null)} />}
      <DigitalizarCuaderno open={cuaderno} onClose={() => setCuaderno(false)} onGuardado={setAviso} />
      {aviso && (
        <div role="status" className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white text-sm rounded-xl px-4 py-3 shadow-lg max-w-sm">{aviso}</div>
      )}
    </div>
  )
}
