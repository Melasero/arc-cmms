import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Plus, X, Wind, Search, Printer, Pencil } from 'lucide-react'
import { FormatoMonoxido } from '../components/monoxido/FormatoMonoxido'
import { PageHeader } from '../components/layout/PageHeader'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { FlechaOrden } from '../components/ui/FlechaOrden'
import { SURFACE, KpiCard, EmptyState, StatusDot } from '../components/ui/Card'
import {
  useMonoxido, useHistorialMonoxido, useRegistrarMonoxido, useEditarFechaMonoxido,
  MONOXIDO_INTERVALO, estadoIntervalo, diasDesde, porVencer,
} from '../hooks/useMonoxidoRT'

const ESTADO_UI = {
  ok:           { label: 'Al día',     cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', row: '' },
  proximo:      { label: 'Próximo',    cls: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-500',   row: 'bg-amber-50' },
  vencido:      { label: 'Vencido',    cls: 'bg-red-50 text-red-700 border-red-200',             dot: 'bg-red-500',     row: 'bg-red-50' },
  sin_registro: { label: 'Sin registro', cls: 'bg-slate-100 text-slate-500 border-slate-200',   dot: 'bg-slate-300',   row: '' },
}

function EstadoBadge({ estado }) {
  const { label } = ESTADO_UI[estado] ?? ESTADO_UI.sin_registro
  const tone = { ok: 'emerald', proximo: 'amber', vencido: 'red' }[estado] ?? 'slate'
  return <StatusDot tone={tone}>{label}</StatusDot>
}

// Fechas 'AAAA-MM-DD' en hora local (toISOString correría el día); '' si el input está vacío o a medias
const aDia = d => `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function sumarDias(dia, n) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return ''
  const d = new Date(dia + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return aDia(d)
}

// Modal para registrar nueva medición
function ModalRegistrar({ equipo, onClose }) {
  const [form, setForm] = useState({ fecha: new Date().toLocaleDateString('sv'), aprobado: true })
  const registrar = useRegistrarMonoxido()
  const [hoy] = useState(() => aDia(new Date()))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (form.fecha > hoy) return
    await registrar.mutateAsync({
      equipoId: equipo.id,
      fecha: form.fecha,
      aprobado: form.aprobado,
    })
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={`Registrar Monóxido — ${equipo.codigo}`}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="text-sm text-slate-500">{equipo.nombre}</p>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Fecha de medición</label>
          <input type="date" required min="2020-01-01" max={hoy} value={form.fecha} onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Resultado</label>
          <select value={form.aprobado} onChange={e => setForm(f => ({ ...f, aprobado: e.target.value === 'true' }))}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white">
            <option value="true">Aprobado ✓</option>
            <option value="false">Rechazado ✗</option>
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={registrar.isPending}
            className="px-4 py-2 text-sm text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
            {registrar.isPending ? 'Guardando…' : 'Registrar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// Modal para corregir la fecha del último control: vence = control + intervalo
function ModalEditarFecha({ equipo, ultimo, foco, onClose }) {
  const original = aDia(new Date(ultimo.fecha))
  const [control, setControl] = useState(original)
  const editar = useEditarFechaMonoxido()
  const { data: historial = [] } = useHistorialMonoxido(equipo.id)
  const [hoy] = useState(() => aDia(new Date()))
  // Si queda otro control más reciente que la fecha corregida, la fila mostrará ese
  const posterior = control && historial.find(h => h.id !== ultimo.id && aDia(new Date(h.fecha)) > control)
  const bloqueado = !control || control === original || editar.isPending

  const handleSubmit = (e) => {
    e.preventDefault()
    if (bloqueado || control > hoy) return
    editar.mutate({ id: ultimo.id, fecha: control }, { onSuccess: onClose })
  }

  const inputCls = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500'

  return (
    <Modal open onClose={onClose} title={`Corregir fecha — ${equipo.codigo}`}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="text-sm text-slate-500">{equipo.nombre}</p>

        <label className="block text-xs font-medium text-slate-700">
          <span className="block mb-1">Último control</span>
          <input type="date" required min="2020-01-01" autoFocus={foco === 'control'} max={hoy} value={control}
            onChange={e => setControl(e.target.value)} className={inputCls} />
        </label>

        <label className="block text-xs font-medium text-slate-700">
          <span className="block mb-1">Vence ({MONOXIDO_INTERVALO} días después)</span>
          <input type="date" required min="2020-01-01" autoFocus={foco === 'vence'} max={sumarDias(hoy, MONOXIDO_INTERVALO)}
            value={sumarDias(control, MONOXIDO_INTERVALO)}
            onChange={e => setControl(sumarDias(e.target.value, -MONOXIDO_INTERVALO))} className={inputCls} />
        </label>

        {posterior && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Hay otro control del {new Date(posterior.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })},
            posterior a esta fecha: la fila mostrará ese.
          </p>
        )}
        {editar.error && <p role="alert" className="text-sm text-red-600">No se pudo guardar: {editar.error.message}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={bloqueado}
            className="px-4 py-2 text-sm text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
            {editar.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function BotonEditar({ label, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className="p-1 rounded-md text-slate-500 hover:text-emerald-700 hover:bg-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
      <Pencil size={13} />
    </button>
  )
}

// Modal historial
function ModalHistorial({ equipo, onClose }) {
  const { data: historial = [], isLoading } = useHistorialMonoxido(equipo.id)
  return (
    <Modal open onClose={onClose} title={`Historial Monóxido — ${equipo.codigo}`}>
      <div className="flex flex-col gap-3">
        {isLoading && <p className="text-center py-8 text-slate-500 text-sm">Cargando…</p>}
        {!isLoading && historial.length === 0 && (
          <p className="text-center py-8 text-slate-500 text-sm">Sin registros</p>
        )}
        {!isLoading && historial.length > 0 && (
          <div className="overflow-hidden border border-slate-200 rounded-xl max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr className="text-xs text-slate-500 uppercase tracking-wide">
                  <th className="text-left px-3 py-2 font-medium">Fecha</th>
                  <th className="text-center px-3 py-2 font-medium">CO (ppm)</th>
                  <th className="text-center px-3 py-2 font-medium">Resultado</th>
                  <th className="text-left px-3 py-2 font-medium">Técnico</th>
                </tr>
              </thead>
              <tbody>
                {historial.map(h => (
                  <tr key={h.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                    <td className="px-3 py-2 text-slate-700 tabular-nums">
                      {new Date(h.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </td>
                    <td className="px-3 py-2 text-center font-mono font-semibold">
                      {h.nivel_co != null ? `${h.nivel_co} ppm` : '—'}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {h.aprobado === true
                        ? <span className="text-emerald-600 font-semibold text-xs">✓ Aprobado</span>
                        : h.aprobado === false
                        ? <span className="text-red-600 font-semibold text-xs">✗ Rechazado</span>
                        : <span className="text-slate-500 text-xs">—</span>}
                    </td>
                    <td className="px-3 py-2 text-slate-500 text-xs">{h.tecnico || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  )
}

function EquipoCard({ equipo, ultimo }) {
  const [modalReg, setModalReg] = useState(false)
  const [modalHist, setModalHist] = useState(false)
  const [editar, setEditar] = useState(null) // 'control' | 'vence'

  const dias = ultimo ? diasDesde(ultimo.fecha) : null
  const estado = estadoIntervalo(dias, MONOXIDO_INTERVALO)
  const ui = ESTADO_UI[estado]

  const fechaUltimaStr = ultimo
    ? new Date(ultimo.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null

  const fechaVencStr = ultimo
    ? new Date(new Date(ultimo.fecha).getTime() + MONOXIDO_INTERVALO * 86400000)
        .toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null

  // Fecha de vencimiento (como en RT), aunque ya haya pasado
  const fechaVenceStr = ultimo
    ? new Date(new Date(ultimo.fecha).getTime() + MONOXIDO_INTERVALO * 86400000)
        .toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null

  const diasRestantes = dias !== null ? Math.round(MONOXIDO_INTERVALO - dias) : null
  const inop = equipo.estado !== 'operativo'

  return (
    <>
      <div className={`flex items-center gap-3 px-4 py-3 border-b border-slate-100 last:border-b-0 hover:bg-slate-50/80 transition-colors ${ui.row} ${inop ? 'opacity-70' : ''}`}>
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${ui.dot}`} />

        {/* Equipo */}
        <div className="w-28 shrink-0">
          <p className="font-mono font-bold text-slate-900 text-sm">{equipo.codigo}</p>
          <p className="text-xs text-slate-500 truncate">{equipo.nombre}</p>
          {inop && <span className="text-[11px] font-semibold text-amber-600 uppercase">{equipo.estado?.replace(/_/g,' ')}</span>}
        </div>

        {/* Último control */}
        <div className="w-28 shrink-0">
          {fechaUltimaStr
            ? (
              <div className="flex items-center gap-1">
                <p className="text-sm text-slate-700 tabular-nums">{fechaUltimaStr}</p>
                <BotonEditar label={`Editar último control de ${equipo.codigo}`} onClick={() => setEditar('control')} />
              </div>
            )
            : <p className="text-xs text-slate-500 italic">Sin registro</p>}
          {dias !== null && <p className="text-xs text-slate-500 tabular-nums">{Math.round(dias)}d atrás</p>}
        </div>

        {/* Vence */}
        <div className="w-28 shrink-0">
          {fechaVencStr
            ? (
              <div className="flex items-center gap-1">
                <p className={`text-sm font-medium tabular-nums ${diasRestantes !== null && diasRestantes <= 0 ? 'text-red-600' : diasRestantes !== null && diasRestantes <= 3 ? 'text-amber-600' : 'text-slate-700'}`}>
                  {fechaVencStr}
                </p>
                <BotonEditar label={`Editar vencimiento de ${equipo.codigo}`} onClick={() => setEditar('vence')} />
              </div>
            )
            : <p className="text-xs text-slate-500">—</p>}
          {fechaVencStr && <p className="text-[12px] text-slate-500">vence</p>}
        </div>

        {/* Estado + días restantes */}
        <div className="flex-1 flex items-center gap-3">
          <EstadoBadge estado={estado} />
          {diasRestantes !== null && diasRestantes > 0 && (
            <span className="text-xs text-slate-500">Faltan {diasRestantes}d</span>
          )}
          {diasRestantes !== null && diasRestantes <= 0 && (
            <span className="text-xs text-red-600 font-medium flex items-center gap-1">
              <AlertTriangle size={11} /> {Math.abs(diasRestantes)}d vencido
            </span>
          )}
        </div>

        {/* Fecha de vencimiento */}
        <div className="w-32 shrink-0">
          {fechaVenceStr
            ? <p className="text-sm font-semibold text-slate-800 tabular-nums">{fechaVenceStr}</p>
            : <p className="text-xs text-slate-500">—</p>}
        </div>

        {/* Resultado */}
        <div className="shrink-0 w-24 text-center">
          {ultimo?.aprobado === true && <span className="text-emerald-600 text-xs font-semibold">✓ Aprobado</span>}
          {ultimo?.aprobado === false && <span className="text-red-600 text-xs font-semibold">✗ Rechazado</span>}
        </div>

        <div className="flex gap-1 shrink-0">
          <Button variant="ghost" size="sm" onClick={() => setModalHist(true)}>Historial</Button>
          <Button variant="secondary" size="sm" onClick={() => setModalReg(true)}>
            <Plus size={11} /> Registrar
          </Button>
        </div>
      </div>

      {modalReg && <ModalRegistrar equipo={equipo} onClose={() => setModalReg(false)} />}
      {editar && ultimo && <ModalEditarFecha equipo={equipo} ultimo={ultimo} foco={editar} onClose={() => setEditar(null)} />}
      {modalHist && <ModalHistorial equipo={equipo} onClose={() => setModalHist(false)} />}
    </>
  )
}

const FILTROS = ['Todos', 'Vencidos', 'Próximos', 'Al día']

export default function Monoxido() {
  const { equipos: todos, ultimos, isLoading, error } = useMonoxido()
  const equipos = todos.filter(e => e.estado !== 'fuera_servicio')
  const [filtro, setFiltro] = useState('Todos')
  const [linea, setLinea] = useState('todos')
  const [formato, setFormato] = useState(false)
  const [dir, setDir] = useState(0)

  const equiposFiltrados = equipos
    .filter(e => {
      if (linea !== 'todos' && e.linea !== linea) return false
      const dias = ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null
      const estado = estadoIntervalo(dias, MONOXIDO_INTERVALO)
      if (filtro === 'Vencidos' && estado !== 'vencido') return false
      if (filtro === 'Próximos' && estado !== 'proximo') return false
      if (filtro === 'Al día' && estado !== 'ok') return false
      return true
    })
    .sort(dir ? porVencer(ultimos, dir) : (a, b) => {
      if (a.estado === 'operativo' && b.estado !== 'operativo') return -1
      if (b.estado === 'operativo' && a.estado !== 'operativo') return 1
      const aDias = ultimos[a.id] ? diasDesde(ultimos[a.id].fecha) : -1
      const bDias = ultimos[b.id] ? diasDesde(ultimos[b.id].fecha) : -1
      return bDias - aDias
    })

  const kpis = {
    total: equipos.length,
    vencidos: equipos.filter(e => {
      const d = ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null
      return estadoIntervalo(d, MONOXIDO_INTERVALO) === 'vencido'
    }).length,
    proximos: equipos.filter(e => {
      const d = ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null
      return estadoIntervalo(d, MONOXIDO_INTERVALO) === 'proximo'
    }).length,
    sinRegistro: equipos.filter(e => !ultimos[e.id]).length,
  }

  return (
    <div className="flex flex-col h-full p-4 md:p-5 gap-4">
      <PageHeader
        title="Monóxido de Carbono"
        subtitle={`Control CO — cada ${MONOXIDO_INTERVALO} días por equipo`}
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0">
        <KpiCard icon={Wind} tone="slate" label="Total equipos" value={kpis.total} />
        <KpiCard icon={AlertTriangle} tone="red" label="Vencidos" value={kpis.vencidos} />
        <KpiCard icon={Clock} tone="amber" label="Próximos (≤ 3 días)" value={kpis.proximos} />
        <KpiCard icon={X} tone="slate" label="Sin registro" value={kpis.sinRegistro} />
      </div>

      {/* Filtros */}
      <div className="flex items-center gap-3 shrink-0 flex-wrap">
        <div className="flex gap-1 bg-white border border-slate-200 rounded-lg p-1">
          {FILTROS.map(f => (
            <button key={f} onClick={() => setFiltro(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filtro === f ? 'bg-emerald-600 text-white' : 'text-slate-500 hover:text-slate-700'
              }`}>
              {f}
            </button>
          ))}
        </div>
        <div className="flex gap-1 bg-white border border-slate-200 rounded-lg p-1">
          {['todos', 'blanca', 'amarilla'].map(l => (
            <button key={l} onClick={() => setLinea(l)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer capitalize ${
                linea === l ? 'bg-slate-700 text-white' : 'text-slate-500 hover:text-slate-700'
              }`}>
              {l === 'todos' ? 'Todas las líneas' : `Línea ${l}`}
            </button>
          ))}
        </div>
        <Button onClick={() => setFormato(true)}><Printer size={16} /> Formato de control</Button>
        <FormatoMonoxido open={formato} onClose={() => setFormato(false)} equipos={equipos} />
      </div>

      {/* Lista */}
      <div className={`flex-1 min-h-0 overflow-y-auto ${SURFACE}`}>
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wide shrink-0">
          <span className="w-2.5" />
          <span className="w-28">Equipo</span>
          <span className="w-28">Último control</span>
          <span className="w-28">Vence</span>
          <span className="flex-1"><FlechaOrden dir={dir} onChange={setDir}>Estado</FlechaOrden></span>
          <span className="w-32">Fecha de vencimiento</span>
          <span className="w-24 text-center">Resultado</span>
          <span className="shrink-0 w-32 text-right">Acciones</span>
        </div>

        {isLoading && <p className="text-center py-16 text-slate-500 text-sm">Cargando…</p>}
        {error && <p className="text-center py-8 text-red-600 text-sm">{error.message}</p>}

        {!isLoading && equiposFiltrados.length === 0 && (
          <EmptyState icon={Search} title="No hay equipos en este filtro" />
        )}

        {!isLoading && equiposFiltrados.map(e => (
          <EquipoCard key={e.id} equipo={e} ultimo={ultimos[e.id]} />
        ))}
      </div>
    </div>
  )
}
