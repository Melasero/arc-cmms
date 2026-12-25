import { useState } from 'react'
import { AlertTriangle, Plus, ShieldCheck, Clock, X, Search, Trash2, FileText } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { SURFACE, KpiCard, EmptyState, StatusDot } from '../components/ui/Card'
import {
  useRevisionesTecnicas, useHistorialRT, useRegistrarRT, useBorrarRT,
  RT_INTERVALO, estadoIntervalo, diasDesde,
} from '../hooks/useMonoxidoRT'
import { InformeRT } from '../components/revisiones/InformeRT'

const RESULTADO_UI = {
  aprobado:   { label: 'Aprobado',   cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  observado:  { label: 'Observado',  cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  rechazado:  { label: 'Rechazado',  cls: 'bg-red-50 text-red-700 border-red-200' },
}

const ESTADO_UI = {
  ok:           { label: 'Al día',      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', row: '' },
  proximo:      { label: 'Próximo',     cls: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-500',   row: 'bg-amber-50' },
  vencido:      { label: 'Vencido',     cls: 'bg-red-50 text-red-700 border-red-200',             dot: 'bg-red-500',     row: 'bg-red-50' },
  sin_registro: { label: 'Sin registro', cls: 'bg-slate-100 text-slate-500 border-slate-200',    dot: 'bg-slate-300',   row: '' },
}

// Fuera de la tabla equipos (igual que en el formato de monóxido): solo se les arma el informe, no se registra la RT.
const OTRAS = [{ id: 'extra-032', codigo: 'ARC-032', nombre: 'Camioneta', tipo: 'camioneta', placa: 'BYE-858', soloInforme: true }]

function EstadoBadge({ estado }) {
  const { label } = ESTADO_UI[estado] ?? ESTADO_UI.sin_registro
  const tone = { ok: 'emerald', proximo: 'amber', vencido: 'red' }[estado] ?? 'slate'
  return <StatusDot tone={tone}>{label}</StatusDot>
}

function ResultadoBadge({ resultado }) {
  if (!resultado) return <span className="text-slate-500 text-xs">—</span>
  const { label } = RESULTADO_UI[resultado] ?? {}
  const tone = { aprobado: 'emerald', observado: 'amber', rechazado: 'red' }[resultado] ?? 'slate'
  return <StatusDot tone={tone}>{label}</StatusDot>
}

function ModalRegistrar({ equipo, onClose, onGuardado }) {
  const [form, setForm] = useState({ fecha: new Date().toLocaleDateString('en-CA'), resultado: 'aprobado', tecnico: '', observaciones: '' })
  const registrar = useRegistrarRT()
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!equipo.soloInforme) await registrar.mutateAsync({
      equipoId: equipo.id,
      fecha: form.fecha,
      resultado: form.resultado,
      tecnico: form.tecnico,
      observaciones: form.observaciones,
    })
    onClose()
    onGuardado(form)
  }

  return (
    <Modal open onClose={onClose} title={`${equipo.soloInforme ? 'Informe técnico' : 'Registrar RT'} — ${equipo.codigo}`}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="text-sm text-slate-500">{equipo.nombre}</p>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Fecha de revisión</label>
          <input type="date" required value={form.fecha} onChange={set('fecha')}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Resultado</label>
          <select value={form.resultado} onChange={set('resultado')}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white">
            <option value="aprobado">Aprobado ✓</option>
            <option value="observado">Observado ⚠</option>
            <option value="rechazado">Rechazado ✗</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Técnico</label>
          <input type="text" value={form.tecnico} onChange={set('tecnico')}
            placeholder="Nombre del técnico..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Observaciones</label>
          <textarea value={form.observaciones} onChange={set('observaciones')}
            rows={3} placeholder="Detalles de la revisión..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 resize-none" />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={registrar.isPending}
            className="px-4 py-2 text-sm text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
            {registrar.isPending ? 'Guardando…' : equipo.soloInforme ? 'Continuar al informe' : 'Registrar RT'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ModalHistorial({ equipo, onClose, onInforme }) {
  const { data: historial = [], isLoading } = useHistorialRT(equipo.id)
  const borrar = useBorrarRT()
  const fmt = f => new Date(f).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const eliminar = h => {
    if (!confirm(`¿Eliminar la RT del ${fmt(h.fecha)} de ${equipo.codigo}?`)) return
    borrar.mutate(h.id, { onError: e => alert('No se pudo eliminar: ' + e.message) })
  }
  return (
    <Modal open onClose={onClose} title={`Historial RT — ${equipo.codigo}`}>
      <div className="flex flex-col gap-3">
        {isLoading && <p className="text-center py-8 text-slate-500 text-sm">Cargando…</p>}
        {!isLoading && historial.length === 0 && (
          <p className="text-center py-8 text-slate-500 text-sm">Sin revisiones registradas</p>
        )}
        {!isLoading && historial.length > 0 && (
          <div className="overflow-hidden border border-slate-200 rounded-xl max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr className="text-xs text-slate-500 uppercase tracking-wide">
                  <th className="text-left px-3 py-2 font-medium">Fecha</th>
                  <th className="text-center px-3 py-2 font-medium">Resultado</th>
                  <th className="text-left px-3 py-2 font-medium">Técnico</th>
                  <th className="text-left px-3 py-2 font-medium">Observaciones</th>
                  <th className="px-2 py-2"><span className="sr-only">Eliminar</span></th>
                </tr>
              </thead>
              <tbody>
                {historial.map(h => (
                  <tr key={h.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                    <td className="px-3 py-2.5 text-slate-700 tabular-nums">
                      {new Date(h.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <ResultadoBadge resultado={h.resultado} />
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 text-xs">{h.tecnico || '—'}</td>
                    <td className="px-3 py-2.5 text-slate-500 text-xs truncate max-w-[180px]">{h.observaciones || '—'}</td>
                    <td className="px-2 py-2.5 text-right whitespace-nowrap">
                      <button type="button" onClick={() => onInforme(h)}
                        title="Informe técnico en PDF" aria-label={`Informe técnico de la RT del ${fmt(h.fecha)}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 cursor-pointer">
                        <FileText size={15} />
                      </button>
                      <button type="button" onClick={() => eliminar(h)} disabled={borrar.isPending}
                        title="Eliminar esta RT" aria-label={`Eliminar RT del ${fmt(h.fecha)}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-40">
                        <Trash2 size={15} />
                      </button>
                    </td>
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
  const [informe, setInforme] = useState(null) // RT de la que se arma el informe

  const dias = ultimo ? diasDesde(ultimo.fecha) : null
  const estado = estadoIntervalo(dias, RT_INTERVALO)
  const ui = ESTADO_UI[estado]
  const fechaStr = ultimo
    ? new Date(ultimo.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null
  const diasRestantes = dias !== null ? Math.round(RT_INTERVALO - dias) : null
  const fechaVencStr = ultimo
    ? new Date(new Date(ultimo.fecha).getTime() + RT_INTERVALO * 86400000)
        .toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null

  return (
    <>
      <div className={`flex items-center gap-3 px-4 py-3 border-b border-slate-100 last:border-b-0 hover:bg-slate-50/80 transition-colors ${ui.row}`}>
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${ui.dot}`} />

        <div className="w-28 shrink-0">
          <p className="font-mono font-bold text-slate-900 text-sm">{equipo.codigo}</p>
          <p className="text-xs text-slate-500 truncate">{equipo.nombre}</p>
        </div>

        <div className="w-36 shrink-0">
          {fechaStr
            ? <p className="text-sm text-slate-700 tabular-nums">{fechaStr}</p>
            : <p className="text-xs text-slate-500 italic">Sin registro</p>}
          {dias !== null && <p className="text-xs text-slate-500 tabular-nums">{Math.round(dias)} día{Math.round(dias) !== 1 ? 's' : ''} atrás</p>}
        </div>

        <div className="w-28 shrink-0">
          <ResultadoBadge resultado={ultimo?.resultado} />
        </div>

        <div className="flex-1 flex items-center gap-3">
          <EstadoBadge estado={estado} />
          {diasRestantes !== null && diasRestantes > 0 && (
            <span className="text-xs text-slate-500">Faltan {diasRestantes} día{diasRestantes !== 1 ? 's' : ''}</span>
          )}
          {diasRestantes !== null && diasRestantes <= 0 && (
            <span className="text-xs text-red-600 font-medium flex items-center gap-1">
              <AlertTriangle size={11} /> Vencido {Math.abs(diasRestantes)} día{Math.abs(diasRestantes) !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        <div className="w-32 shrink-0">
          {fechaVencStr
            ? <p className={`text-sm font-semibold tabular-nums ${estado === 'vencido' ? 'text-red-600' : estado === 'proximo' ? 'text-amber-600' : 'text-slate-800'}`}>{fechaVencStr}</p>
            : <p className="text-xs text-slate-500">—</p>}
        </div>

        <div className="flex gap-1 shrink-0">
          {ultimo && <Button variant="ghost" size="sm" onClick={() => setInforme(ultimo)}><FileText size={12} /> Informe</Button>}
          <Button variant="ghost" size="sm" onClick={() => setModalHist(true)}>Historial</Button>
          <Button variant="secondary" size="sm" onClick={() => setModalReg(true)}>
            <Plus size={11} /> Registrar
          </Button>
        </div>
      </div>

      {modalReg && <ModalRegistrar equipo={equipo} onClose={() => setModalReg(false)} onGuardado={setInforme} />}
      {modalHist && <ModalHistorial equipo={equipo} onClose={() => setModalHist(false)} onInforme={h => { setModalHist(false); setInforme(h) }} />}
      {informe && <InformeRT equipo={equipo} rt={informe} onClose={() => setInforme(null)} />}
    </>
  )
}

function OtraFila({ equipo }) {
  const [abierto, setAbierto] = useState(false)
  const [informe, setInforme] = useState(null)
  return (
    <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 last:border-b-0">
      <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-slate-300" />
      <div className="w-28 shrink-0">
        <p className="font-mono font-bold text-slate-900 text-sm">{equipo.codigo}</p>
        <p className="text-xs text-slate-500 truncate">{equipo.nombre}</p>
      </div>
      <p className="flex-1 text-xs text-slate-500">Otras líneas · solo informe</p>
      <Button variant="secondary" size="sm" onClick={() => setAbierto(true)}><FileText size={12} /> Informe</Button>
      {abierto && <ModalRegistrar equipo={equipo} onClose={() => setAbierto(false)} onGuardado={setInforme} />}
      {informe && <InformeRT equipo={equipo} rt={informe} onClose={() => setInforme(null)} />}
    </div>
  )
}

const FILTROS = ['Todos', 'Vencidos', 'Próximos', 'Al día']

export default function RevisionesTecnicas() {
  const { equipos: todos, ultimos, isLoading, error } = useRevisionesTecnicas()
  const equipos = todos.filter(e => e.estado !== 'fuera_servicio')
  const [filtro, setFiltro] = useState('Todos')
  const [linea, setLinea] = useState('todos')

  const equiposFiltrados = equipos
    .filter(e => {
      if (linea !== 'todos' && e.linea !== linea) return false
      const dias = ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null
      const estado = estadoIntervalo(dias, RT_INTERVALO)
      if (filtro === 'Vencidos' && estado !== 'vencido') return false
      if (filtro === 'Próximos' && estado !== 'proximo') return false
      if (filtro === 'Al día' && estado !== 'ok') return false
      return true
    })
    .sort((a, b) => {
      if (a.estado === 'operativo' && b.estado !== 'operativo') return -1
      if (b.estado === 'operativo' && a.estado !== 'operativo') return 1
      const aDias = ultimos[a.id] ? diasDesde(ultimos[a.id].fecha) : -1
      const bDias = ultimos[b.id] ? diasDesde(ultimos[b.id].fecha) : -1
      return bDias - aDias
    })

  const otras = filtro === 'Todos' && ['todos', 'otras'].includes(linea) ? OTRAS : []

  const kpis = {
    total: equipos.length,
    vencidos: equipos.filter(e => {
      const d = ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null
      return estadoIntervalo(d, RT_INTERVALO) === 'vencido'
    }).length,
    proximos: equipos.filter(e => {
      const d = ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null
      return estadoIntervalo(d, RT_INTERVALO) === 'proximo'
    }).length,
    sinRegistro: equipos.filter(e => !ultimos[e.id]).length,
  }

  return (
    <div className="flex flex-col h-full p-4 md:p-5 gap-4">
      <PageHeader
        title="Revisiones Técnicas"
        subtitle={`Control RT — cada ${RT_INTERVALO} días por equipo`}
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0">
        <KpiCard icon={ShieldCheck} tone="slate" label="Total equipos" value={kpis.total} />
        <KpiCard icon={AlertTriangle} tone="red" label="Vencidos" value={kpis.vencidos} />
        <KpiCard icon={Clock} tone="amber" label="Próximos" value={kpis.proximos} />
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
          {['todos', 'blanca', 'amarilla', 'otras'].map(l => (
            <button key={l} onClick={() => setLinea(l)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer capitalize ${
                linea === l ? 'bg-slate-700 text-white' : 'text-slate-500 hover:text-slate-700'
              }`}>
              {l === 'todos' ? 'Todas las líneas' : l === 'otras' ? 'Otras líneas' : `Línea ${l}`}
            </button>
          ))}
        </div>
      </div>

      {/* Lista */}
      <div className={`flex-1 min-h-0 overflow-y-auto ${SURFACE}`}>
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wide shrink-0">
          <span className="w-2.5" />
          <span className="w-28">Equipo</span>
          <span className="w-36">Última RT</span>
          <span className="w-28">Resultado</span>
          <span className="flex-1">Estado</span>
          <span className="w-32">Fecha de vencimiento</span>
          <span className="shrink-0 w-56 text-right">Acciones</span>
        </div>

        {isLoading && <p className="text-center py-16 text-slate-500 text-sm">Cargando…</p>}
        {error && <p className="text-center py-8 text-red-600 text-sm">{error.message}</p>}

        {!isLoading && equiposFiltrados.length + otras.length === 0 && (
          <EmptyState icon={Search} title="No hay equipos en este filtro" />
        )}

        {!isLoading && equiposFiltrados.map(e => (
          <EquipoCard key={e.id} equipo={e} ultimo={ultimos[e.id]} />
        ))}
        {!isLoading && otras.map(e => <OtraFila key={e.id} equipo={e} />)}
      </div>
    </div>
  )
}
