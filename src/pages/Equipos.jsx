import { useState } from 'react'
import { Plus, Search, Edit2, Trash2, Truck, Construction, AlertTriangle, ArrowUpDown, Wrench } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { SURFACE, EmptyState, StatusDot } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { useEquipos, useDeleteEquipo } from '../hooks/useEquipos'
import { EquipoForm } from '../components/equipos/EquipoForm'
import { ESTADO_EQUIPO } from '../lib/constants'
import { ultimosEngrases, estadoEngrase, calcNextPM, horasDia, usePlanPM } from '../hooks/useMantenimiento'
import { useRevisionesTecnicas, useMonoxido, useFrenosData, RT_INTERVALO, MONOXIDO_INTERVALO, FRENOS_INTERVALO } from '../hooks/useMonoxidoRT'

// Vencimiento = último registro de su pestaña + intervalo (YYYY-MM-DD local)
const vence = (reg, dias) => {
  if (!reg?.fecha) return null
  const d = new Date(reg.fecha); d.setDate(d.getDate() + dias)
  return d.toLocaleDateString('en-CA')
}

function diasHasta(fecha) {
  if (!fecha) return null
  return Math.ceil((new Date(fecha + 'T00:00:00') - new Date()) / 86400000)
}

function CompliancePill({ label, dias }) {
  if (dias === null) return null
  const cls = dias < 0
    ? 'bg-red-100 text-red-700 border-red-200'
    : dias <= 7
    ? 'bg-amber-100 text-amber-700 border-amber-200'
    : 'bg-emerald-100 text-emerald-700 border-emerald-200'
  const txt = dias < 0 ? `${label} VENCIDO` : dias === 0 ? `${label} hoy` : `${label} ${dias}d`
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[12px] font-medium border ${cls}`}>
      {dias <= 7 && <AlertTriangle size={9} />}{txt}
    </span>
  )
}

function estadoTono(estado) {
  if (estado === 'operativo') return 'emerald'
  if (estado === 'en_mantenimiento' || estado === 'mantenimiento' || estado === 'taller') return 'amber'
  if (estado === 'fuera_servicio' || estado === 'inoperativo') return 'red'
  return 'slate'
}

// Días hasta el vencimiento más cercano (R/T, CO, frenos, PM). Sin fechas → al final. El engrase es solo informativo.
// Próximo PM por horómetro, igual que el Plan de Mantenimiento (la fecha manual proxima_pm no se usa)
const proxPM = (e, done) => e.horas_uso == null ? null : calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, done ?? e.ultimo_pm_num ?? 0, e.linea, e.codigo)
const vencMasCercano = (e) => {
  const pm = proxPM(e)
  const ds = [e.venc_revision_tecnica, e.venc_monoxido, e.venc_frenos, e.venc_soat].map(diasHasta)
    .concat(pm ? Math.ceil(pm.horasRest / horasDia(e.linea).prom) : null).filter(d => d != null)
  return ds.length ? Math.min(...ds) : 1e9 // no Infinity: Infinity-Infinity = NaN rompe el sort
}
const ORDENES = {
  venc: { label: 'Vencimientos primero', fn: (a, b) => vencMasCercano(a) - vencMasCercano(b) },
  codigo: { label: 'Código', fn: (a, b) => (a.codigo ?? '').localeCompare(b.codigo ?? '', 'es', { numeric: true }) },
  nombre: { label: 'Nombre', fn: (a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es') },
}

function EquipoRow({ equipo, done, onEdit, onDelete }) {
  const pm = proxPM(equipo, done)
  const metrica = equipo.horas_uso != null
    ? `${equipo.horas_uso} h`
    : equipo.km_odometro != null ? `${equipo.km_odometro} km` : null

  const diasRT    = diasHasta(equipo.venc_revision_tecnica)
  const diasCO2   = diasHasta(equipo.venc_monoxido)
  const diasFreno = diasHasta(equipo.venc_frenos)
  const diasEngr  = diasHasta(equipo.prox_engrase)

  return (
    <tr className="hover:bg-slate-50/80 transition-colors group">
      <td className="px-4 py-3 whitespace-nowrap">
        {equipo.codigo && (
          <code className="font-mono font-semibold text-xs bg-slate-100 text-slate-800 rounded-md px-2 py-0.5">
            {equipo.codigo}
          </code>
        )}
      </td>
      <td className="px-4 py-3">
        <p className="font-semibold text-slate-900 leading-tight">{equipo.nombre}</p>
        <p className="text-xs text-slate-500 mt-0.5">{equipo.tipo}</p>
      </td>
      <td className="px-4 py-3 text-slate-700">
        {[equipo.marca, equipo.modelo].filter(Boolean).join(' · ') || '—'}
        {(equipo.placa || equipo.serie) && (
          <p className="text-xs text-slate-500 mt-0.5">
            {equipo.placa && <span className="font-mono font-semibold text-slate-700 mr-2">{equipo.placa}</span>}
            {equipo.serie && <span className="font-mono">{equipo.serie}</span>}
          </p>
        )}
      </td>
      <td className="px-4 py-3 whitespace-nowrap tabular-nums font-semibold text-slate-900">{metrica ?? '—'}</td>
      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
        {pm ? (
          <span className={`font-medium ${pm.horasRest <= 0 ? 'text-red-600' : pm.horasRest <= 150 ? 'text-amber-600' : 'text-slate-700'}`}>
            {pm.tipo} · {pm.horasRest <= 0 ? `vencido ${Math.round(-pm.horasRest)} h` : `faltan ${Math.round(pm.horasRest)} h`}
            <span className="block text-xs font-normal text-slate-500">a las {pm.nextHoras.toLocaleString()} h</span>
          </span>
        ) : <span className="text-slate-500">—</span>}
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-1">
          <CompliancePill label="R/T" dias={diasRT} />
          <CompliancePill label="CO" dias={diasCO2} />
          <CompliancePill label="Frenos" dias={diasFreno} />
          <CompliancePill label="SOAT" dias={diasHasta(equipo.venc_soat)} />
          {diasEngr != null && (
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[12px] font-medium border ${diasEngr < 0 ? 'bg-red-50 text-red-700 border-red-200' : 'bg-sky-50 text-sky-700 border-sky-200'}`}
              title={equipo.engr_ultimo ? `Engrase real · último ${equipo.engr_ultimo.split('-').reverse().join('/')}` : 'Engrase proyectado (sin registro real)'}>
              {diasEngr < 0 ? `Engrase atrasado ${-diasEngr}d` : `Engrase ${diasEngr === 0 ? 'hoy' : `en ${diasEngr}d`}`}{!equipo.engr_ultimo && ' · proy.'}
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3 whitespace-nowrap">
        <StatusDot tone={estadoTono(equipo.estado)}>{equipo.estado}</StatusDot>
      </td>
      <td className="px-4 py-3">
        <div className="flex gap-1 justify-end">
          <button
            onClick={() => onEdit(equipo)}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-800 cursor-pointer transition-colors"
            title="Editar equipo"
            aria-label="Editar equipo"
          >
            <Edit2 size={14} />
          </button>
          <button
            onClick={() => onDelete(equipo.id)}
            className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 hover:text-red-700 cursor-pointer transition-colors"
            title="Eliminar equipo"
            aria-label="Eliminar equipo"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </td>
    </tr>
  )
}

export function Equipos() {
  const [search, setSearch] = useState('')
  const [linea, setLinea] = useState('todas')
  const [estadoFil, setEstadoFil] = useState('__flota__')
  const [orden, setOrden] = useState('venc')
  const [modalOpen, setModalOpen] = useState(false)
  const [selected, setSelected] = useState(null)

  const { data: base = [], isLoading, error } = useEquipos()
  const { pmCounts, pmHechos } = usePlanPM()
  const ultEngr = ultimosEngrases(pmHechos ?? [], base)
  const rt = useRevisionesTecnicas().ultimos, co = useMonoxido().ultimos, fr = useFrenosData().ultimos
  const equipos = base.map(e => ({ ...e,
    venc_revision_tecnica: vence(rt[e.id], RT_INTERVALO),
    venc_monoxido: vence(co[e.id], MONOXIDO_INTERVALO),
    venc_frenos: e.linea === 'amarilla' ? null : vence(fr[e.id], FRENOS_INTERVALO), // línea amarilla no tiene programa de frenos
    // misma función que /control: real si hay registro, si no proyectado. Solo operativos.
    prox_engrase: e.estado === 'operativo' ? estadoEngrase(e, base, ultEngr[e.id]).prox : null,
    engr_ultimo: ultEngr[e.id] ?? null,
  }))
  const del = useDeleteEquipo()

  const blancaCount = equipos.filter(e => e.linea === 'blanca').length
  const amarillaCount = equipos.filter(e => e.linea === 'amarilla').length

  const filtered = equipos.filter(e => {
    const q = search.toLowerCase()
    // inoperativo (taller/avería) ≠ fuera de servicio (retirado de la flota, ej. ARC-005)
    const estadoOk = estadoFil === '' ? true
      : estadoFil === '__flota__' ? e.estado !== 'fuera_servicio'
      : estadoFil === '__inop__' ? e.estado !== 'operativo' && e.estado !== 'fuera_servicio'
      : e.estado === estadoFil
    return (
      (linea === 'todas' || e.linea === linea) &&
      (!q || e.nombre?.toLowerCase().includes(q) || e.codigo?.toLowerCase().includes(q)) &&
      estadoOk
    )
  }).sort(ORDENES[orden].fn)

  function handleEdit(equipo) { setSelected(base.find(b => b.id === equipo.id)); setModalOpen(true) }
  function handleDelete(id) { if (window.confirm('¿Eliminar este equipo?')) del.mutate(id) }
  function handleClose() { setModalOpen(false); setSelected(null) }

  const TABS = [
    { val: 'todas', label: 'Todos', count: equipos.length, Icon: Wrench },
    { val: 'blanca', label: 'Línea Blanca', count: blancaCount, Icon: Truck },
    { val: 'amarilla', label: 'Línea Amarilla', count: amarillaCount, Icon: Construction },
  ]

  return (
    <div className="p-4 md:p-5">
      <PageHeader
        title="Equipos"
        subtitle="Registro de flota"
        action={
          <Button onClick={() => setModalOpen(true)}>
            <Plus size={16} /> Nuevo Equipo
          </Button>
        }
      />

      {/* Tabs */}
      <div className="flex gap-1 mb-4 border-b border-slate-200">
        {TABS.map(({ val, label, count, Icon }) => (
          <button
            key={val}
            onClick={() => setLinea(val)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px
              ${linea === val ? 'border-emerald-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            <Icon size={15} />
            {label}
            <span className={`px-1.5 py-0.5 rounded-full text-xs tabular-nums ${linea === val ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              {count}
            </span>
          </button>
        ))}
      </div>

      {isLoading && <p className="text-slate-500 text-sm">Cargando equipos...</p>}
      {error && <p className="text-red-600 text-sm">Error al cargar equipos: {error.message}</p>}

      {!isLoading && !error && (
        <div className={`${SURFACE} overflow-hidden`}>
          {/* Toolbar */}
          <div className="border-b border-slate-200 p-3 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              <input
                className="w-full bg-white border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-900 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                placeholder="Buscar por nombre o código..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { val: '__flota__', label: 'En flota' },
                { val: 'operativo', label: '✓ Operativos' },
                { val: '__inop__', label: '⚠ Inoperativos' },
                { val: 'fuera_servicio', label: 'Fuera de servicio' },
                { val: '', label: 'Todos' },
              ].map(opt => (
                <button key={opt.val} onClick={() => setEstadoFil(opt.val)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    estadoFil === opt.val
                      ? opt.val === 'operativo' ? 'bg-emerald-600 text-white shadow-sm'
                        : opt.val === '__inop__' ? 'bg-amber-500 text-white shadow-sm'
                        : opt.val === 'fuera_servicio' ? 'bg-slate-600 text-white shadow-sm'
                        : 'bg-white text-slate-800 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}>
                  {opt.label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <ArrowUpDown size={14} aria-hidden /> Ordenar
              <select value={orden} onChange={e => setOrden(e.target.value)}
                className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500">
                {Object.entries(ORDENES).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}
              </select>
            </label>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={linea === 'blanca' ? Truck : Construction}
              title="No hay equipos en esta línea"
              text='Presiona "Nuevo Equipo" para agregar el primero'
            />
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 text-left">
                    <th className="px-4 py-3">Código</th>
                    <th className="px-4 py-3">Equipo</th>
                    <th className="px-4 py-3">Marca / Modelo</th>
                    <th className="px-4 py-3">Uso</th>
                    <th className="px-4 py-3">Próx. PM</th>
                    <th className="px-4 py-3">Vencimientos</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map(e => (
                    <EquipoRow key={e.id} equipo={e} done={e.ultimo_pm_num ?? pmCounts[e.id]} onEdit={handleEdit} onDelete={handleDelete} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <EquipoForm open={modalOpen} onClose={handleClose} equipo={selected} />
    </div>
  )
}
