import { useState } from 'react'
import { AlertTriangle, Plus, Disc3, Clock, X, Search, FileSpreadsheet } from 'lucide-react'
import { FormatoSemanal } from '../components/frenos/FormatoSemanal'
import { PageHeader } from '../components/layout/PageHeader'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { FlechaOrden } from '../components/ui/FlechaOrden'
import { SURFACE, KpiCard, EmptyState, StatusDot } from '../components/ui/Card'
import {
  useFrenosData, useHistorialFrenosData, useRegistrarFrenosData,
  FRENOS_INTERVALO, estadoIntervalo, diasDesde, porVencer,
} from '../hooks/useMonoxidoRT'

const RESULTADO_UI = {
  aprobado:  { label: 'Aprobado',  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  observado: { label: 'Observado', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  rechazado: { label: 'Rechazado', cls: 'bg-red-50 text-red-700 border-red-200' },
}

const ESTADO_UI = {
  ok:           { label: 'Al día',      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', row: '' },
  proximo:      { label: 'Próximo',     cls: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-500',   row: 'bg-amber-50' },
  vencido:      { label: 'Vencido',     cls: 'bg-red-50 text-red-700 border-red-200',             dot: 'bg-red-500',     row: 'bg-red-50' },
  sin_registro: { label: 'Sin registro', cls: 'bg-slate-100 text-slate-500 border-slate-200',    dot: 'bg-slate-300',   row: '' },
}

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

function ModalRegistrar({ equipo, onClose }) {
  const [form, setForm] = useState({ fecha: new Date().toLocaleDateString('sv'), resultado: 'aprobado' })
  const registrar = useRegistrarFrenosData()

  const handleSubmit = async (e) => {
    e.preventDefault()
    await registrar.mutateAsync({ equipoId: equipo.id, fecha: form.fecha, resultado: form.resultado })
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={`Registrar Frenos — ${equipo.codigo}`}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="text-sm text-slate-500">{equipo.nombre}</p>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Fecha de revisión</label>
          <input type="date" required value={form.fecha} onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Resultado</label>
          <select value={form.resultado} onChange={e => setForm(f => ({ ...f, resultado: e.target.value }))}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white">
            <option value="aprobado">Aprobado ✓</option>
            <option value="observado">Observado ⚠</option>
            <option value="rechazado">Rechazado ✗</option>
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

function ModalHistorial({ equipo, onClose }) {
  const { data: historial = [], isLoading } = useHistorialFrenosData(equipo.id)
  return (
    <Modal open onClose={onClose} title={`Historial Frenos — ${equipo.codigo}`}>
      <div className="flex flex-col gap-3">
        {isLoading && <p className="text-center py-8 text-slate-500 text-sm">Cargando…</p>}
        {!isLoading && historial.length === 0 && (
          <p className="text-center py-8 text-slate-500 text-sm">Sin registros</p>
        )}
        {!isLoading && historial.length > 0 && (
          <div className="border border-slate-200 rounded-xl max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr className="text-xs text-slate-500 uppercase tracking-wide">
                  <th className="text-left px-3 py-2 font-medium">Fecha</th>
                  <th className="text-center px-3 py-2 font-medium">Resultado</th>
                  <th className="text-left px-3 py-2 font-medium">Técnico</th>
                  <th className="text-left px-3 py-2 font-medium">Observaciones</th>
                </tr>
              </thead>
              <tbody>
                {historial.map(h => (
                  <tr key={h.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                    <td className="px-3 py-2.5 text-slate-700 tabular-nums">
                      {new Date(h.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </td>
                    <td className="px-3 py-2.5 text-center"><ResultadoBadge resultado={h.resultado} /></td>
                    <td className="px-3 py-2.5 text-slate-500 text-xs">{h.tecnico || '—'}</td>
                    <td className="px-3 py-2.5 text-slate-500 text-xs truncate max-w-[180px]">{h.observaciones || '—'}</td>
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

  const dias = ultimo ? diasDesde(ultimo.fecha) : null
  const estado = estadoIntervalo(dias, FRENOS_INTERVALO)
  const ui = ESTADO_UI[estado]
  const fechaStr = ultimo
    ? new Date(ultimo.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null
  const diasRestantes = dias !== null ? Math.round(FRENOS_INTERVALO - dias) : null
  // Fecha de vencimiento (como en RT), aunque ya haya pasado
  const fechaVenceStr = ultimo
    ? new Date(new Date(ultimo.fecha).getTime() + FRENOS_INTERVALO * 86400000)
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
          {fechaVenceStr
            ? <p className="text-sm font-semibold text-slate-800 tabular-nums">{fechaVenceStr}</p>
            : <p className="text-xs text-slate-500">—</p>}
        </div>
        <div className="flex gap-1 shrink-0">
          <Button variant="ghost" size="sm" onClick={() => setModalHist(true)}>Historial</Button>
          <Button variant="secondary" size="sm" onClick={() => setModalReg(true)}>
            <Plus size={11} /> Registrar
          </Button>
        </div>
      </div>
      {modalReg && <ModalRegistrar equipo={equipo} onClose={() => setModalReg(false)} />}
      {modalHist && <ModalHistorial equipo={equipo} onClose={() => setModalHist(false)} />}
    </>
  )
}

const FILTROS = ['Todos', 'Vencidos', 'Próximos', 'Al día']

export default function Frenos() {
  const { equipos: todos, ultimos, isLoading, error } = useFrenosData()
  const equipos = todos.filter(e => e.estado !== 'fuera_servicio' && e.linea !== 'amarilla') // línea amarilla no tiene programa de frenos
  const [filtro, setFiltro] = useState('Todos')
  const [formato, setFormato] = useState(false)
  const [dir, setDir] = useState(0)

  const equiposFiltrados = equipos
    .filter(e => {
      const dias = ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null
      const estado = estadoIntervalo(dias, FRENOS_INTERVALO)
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
      return estadoIntervalo(d, FRENOS_INTERVALO) === 'vencido'
    }).length,
    proximos: equipos.filter(e => {
      const d = ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null
      return estadoIntervalo(d, FRENOS_INTERVALO) === 'proximo'
    }).length,
    sinRegistro: equipos.filter(e => !ultimos[e.id]).length,
  }

  return (
    <div className="flex flex-col h-full p-4 md:p-5 gap-4">
      <PageHeader
        title="Control de Frenos"
        subtitle={`Revisión de frenos — cada ${FRENOS_INTERVALO} días por equipo`}
        action={<Button size="lg" onClick={() => setFormato(true)}><FileSpreadsheet size={16} /> Formato semanal (Excel)</Button>}
      />
      {formato && <FormatoSemanal onClose={() => setFormato(false)} />}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0">
        <KpiCard icon={Disc3} tone="slate" label="Total equipos" value={kpis.total} />
        <KpiCard icon={AlertTriangle} tone="red" label="Vencidos" value={kpis.vencidos} />
        <KpiCard icon={Clock} tone="amber" label="Próximos" value={kpis.proximos} />
        <KpiCard icon={X} tone="slate" label="Sin registro" value={kpis.sinRegistro} />
      </div>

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
      </div>

      <div className={`flex-1 min-h-0 overflow-y-auto ${SURFACE}`}>
        <div className="flex items-center gap-3 px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wide">
          <span className="w-2.5" />
          <span className="w-28">Equipo</span>
          <span className="w-36">Última revisión</span>
          <span className="w-28">Resultado</span>
          <span className="flex-1"><FlechaOrden dir={dir} onChange={setDir}>Estado</FlechaOrden></span>
          <span className="w-32">Fecha de vencimiento</span>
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
