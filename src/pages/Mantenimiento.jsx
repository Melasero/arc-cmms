import { useState, useRef } from 'react'
import { Truck, Construction, AlertTriangle, CheckCircle2, Clock, Check, X, History, Pencil, Search, MoreVertical, Wrench, CalendarDays, ChevronLeft, ChevronRight, Printer, ClipboardList, Package, ShoppingCart } from 'lucide-react'
import EditarCartilla from '../components/mantenimiento/EditarCartilla'
import CicloPM from '../components/mantenimiento/CicloPM'
import { htmlPlanMensual } from '../components/mantenimiento/formatoPlanMensual'
import { htmlCartilla, htmlRepuestos, sumarRepuestos, abrirHtml, claveStock } from '../components/mantenimiento/formatoCartilla'
import { useGdsDe, useItemsAlmacen, useKitsPM, useSolpeds } from '../hooks/useRepuestos'
import { usePedidos } from '../components/control/PedidosAlmacen'
import { conProximoPM, solpedsDelPM } from '../components/pedidos/PedidoPM'
import { RepuestoPM, RevisionSolped, SolpedExcel, filaFaltante } from '../components/pedidos/RevisionSolped'
import { Solped } from '../components/almacen/Solped'
import { preparacionPM } from '../lib/pedidos'
import { usoDiario } from '../lib/programaPM'
import { CUBRE, ENTREGA_DIAS, HORIZONTE, costoPM, fechasPM, loQueSeAcaba, proyectarPM } from '../lib/proyeccion'
import { costear, usdAprox } from '../lib/costos'
import { usePrecios } from '../hooks/usePrecios'
import { Costo, PreciosFaltantes } from '../components/costos/PreciosFaltantes'
import { codigoDe } from '../lib/contraste'
import { cartillaDe } from '../data/cartillasPM'
import { sumar } from '../lib/predictivo'
import { useRevisionesTecnicas, useMonoxido, useFrenosData } from '../hooks/useMonoxidoRT'
import { PageHeader } from '../components/layout/PageHeader'
import { Modal } from '../components/ui/Modal'
import { SURFACE, KpiCard } from '../components/ui/Card'
import {
  usePlanPM, useHistorialPM, useRegistrarPM, useUpdateHorometro, useCorregirCicloPM, useEditarPM,
  pmTipo, cicloPM, intervaloPM, calcNextPM, pmVis, planMes, horasDia,
} from '../hooks/useMantenimiento'

const PM_STYLE = {
  PM1: 'bg-blue-100 text-blue-700 border-blue-200',
  PM2: 'bg-violet-100 text-violet-700 border-violet-200',
  PM3: 'bg-orange-100 text-orange-700 border-orange-200',
  PM4: 'bg-rose-100 text-rose-700 border-rose-200',
}

function PmBadge({ tipo }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border ${PM_STYLE[tipo] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
      {tipo}
    </span>
  )
}

// Semáforo por horas restantes al próximo PM: crítico < 30 h (o vencido), próximo 30–150 h, normal > 150 h
const NIVELES = {
  critico: { label: 'Críticos', rango: '< 30 h o vencido', txt: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', bar: 'bg-red-500', ring: 'ring-red-500', row: 'bg-red-50/70 border-l-red-500', Icon: AlertTriangle },
  proximo: { label: 'Próximos', rango: '30 – 150 h', txt: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', bar: 'bg-amber-500', ring: 'ring-amber-500', row: 'bg-amber-50/50 border-l-amber-500', Icon: Clock },
  ok: { label: 'Al día', rango: '> 150 h', txt: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200', bar: 'bg-emerald-500', ring: 'ring-emerald-500', row: 'border-l-transparent', Icon: CheckCircle2 },
}
const nivelDe = (r) => (r == null ? null : r < 30 ? 'critico' : r <= 150 ? 'proximo' : 'ok')
const nivelEquipo = (e, pmCounts) => e.horas_uso == null ? null
  : nivelDe(calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, e.ultimo_pm_num ?? pmCounts[e.id] ?? 0, e.linea).horasRest)

function HorasStatus({ horasRest, horas, linea }) {
  if (!horas && horas !== 0) return <span className="text-slate-500 text-xs">Sin horómetro</span>
  const rest = Math.round(horasRest)
  // desgaste del intervalo: cuanto menos falta, más llena la barra
  const iv = intervaloPM(linea)
  const pct = Math.min(100, Math.max(0, ((iv - horasRest) / iv) * 100))
  const s = NIVELES[nivelDe(horasRest)]
  return (
    <div className="flex flex-col gap-1.5 min-w-[140px]">
      <span className={`inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full border text-sm font-bold leading-none ${s.bg} ${s.border} ${s.txt} ${rest <= 0 ? 'animate-pulse' : ''}`}>
        <s.Icon size={14} />
        {rest <= 0 ? `VENCIDO ${Math.abs(rest)} h` : <>{rest} h <span className="font-medium opacity-80">faltan</span></>}
      </span>
      <div className="h-1.5 w-24 bg-slate-100 rounded-full overflow-hidden" title={`${Math.round(pct)}% del ciclo de ${iv} h`}>
        <div className={`h-full ${s.bar} rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

// Stepper: nodos unidos por una línea; el paso actual lleva anillo del color de urgencia

// Celda de horómetro editable inline
function HorometroCell({ equipo }) {
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState('')
  const [fecha, setFecha] = useState('')
  const updateH = useUpdateHorometro()
  const inputRef = useRef(null)

  const startEdit = (e) => {
    e.stopPropagation()
    setVal(equipo.horas_uso != null ? String(equipo.horas_uso) : '')
    setFecha(new Date().toLocaleDateString('en-CA'))
    setEditing(true)
    setTimeout(() => inputRef.current?.select(), 0)
  }

  const save = async (e) => {
    e?.stopPropagation()
    const h = parseFloat(val)
    if (!isNaN(h) && h >= 0 && fecha) {
      try { await updateH.mutateAsync({ equipoId: equipo.id, horas: h, fecha }) }
      catch (err) { alert('No se guardó el horómetro: ' + err.message); return }
    }
    setEditing(false)
  }

  const onKey = (e) => {
    if (e.key === 'Enter') save()
    if (e.key === 'Escape') setEditing(false)
    e.stopPropagation()
  }

  if (editing) {
    return (
      <div className="flex flex-col items-center gap-1" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-1">
          <input
            ref={inputRef}
            type="number"
            value={val}
            onChange={e => setVal(e.target.value)}
            onKeyDown={onKey}
            className="w-24 px-2 py-1 border-2 border-sky-400 rounded-lg text-sm font-mono text-center focus:outline-none"
            placeholder="0"
            autoFocus
          />
          <span className="text-xs text-slate-500">h</span>
        </div>
        <input
          type="date"
          value={fecha}
          onChange={e => setFecha(e.target.value)}
          onKeyDown={onKey}
          className="w-32 px-1 py-0.5 border border-slate-300 rounded text-xs focus:outline-none focus:border-sky-400"
        />
        <div className="flex gap-1">
          <button onClick={save} disabled={updateH.isPending} title="Guardar"
            className="w-7 h-6 flex items-center justify-center rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
            <Check size={12} />
          </button>
          <button onClick={() => setEditing(false)} title="Cancelar"
            className="w-7 h-6 flex items-center justify-center rounded border border-slate-300 text-slate-500 hover:bg-slate-50 cursor-pointer">
            <X size={12} />
          </button>
        </div>
      </div>
    )
  }

  return (
    <button
      onClick={startEdit}
      title="Click para actualizar horómetro"
      className="group relative flex flex-col items-center gap-0.5 cursor-pointer hover:bg-sky-50 pl-2 pr-6 py-1 rounded-lg transition-colors border border-dashed border-slate-300 hover:border-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
    >
      {equipo.horas_uso != null
        ? <>
          <span className="font-mono tabular-nums font-semibold text-slate-800 text-sm">{equipo.horas_uso.toLocaleString()} h</span>
          <span className="text-[12px] text-slate-500 tabular-nums">
            {equipo.fecha_horometro ? new Date(String(equipo.fecha_horometro).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : 'sin fecha'}
          </span>
        </>
        : <span className="text-slate-500 text-xs italic">click para ingresar</span>
      }
      <Pencil size={13} className="absolute right-1.5 top-1.5 text-slate-500 opacity-40 group-hover:opacity-100 group-hover:text-sky-600 transition-opacity" />
    </button>
  )
}

const hoyLocal = () => new Date().toLocaleDateString('sv')
const dm = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`

// Modal para registrar ejecución de PM
function ModalRegistrarPM({ equipo, nextNum, tipo, currentHoras, nextHoras, base, onClose }) {
  const [horometro, setHorometro] = useState(String(nextHoras ?? currentHoras ?? ''))
  const [fecha, setFecha] = useState(hoyLocal())
  const registrar = useRegistrarPM()

  const handleConfirm = () => {
    const h = parseFloat(horometro)
    if (isNaN(h) || h < 0) return
    if (!fecha || registrar.isPending) return
    registrar.mutate({ equipoId: equipo.id, pmNum: nextNum, tipo, horometro: h, fecha, horasActual: equipo.horas_uso }, { onSuccess: onClose })
  }

  return (
    <Modal open onClose={onClose} title={`Ejecutar PM#${pmVis(nextNum, base)} — ${tipo}`}>
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div>
            <p className="font-mono font-bold text-slate-900">{equipo.codigo}</p>
            <p className="text-xs text-slate-500 truncate">{equipo.nombre}</p>
          </div>
          <div className="ml-auto">
            <PmBadge tipo={tipo} />
            <p className="text-[12px] text-slate-500 text-right mt-0.5">PM #{pmVis(nextNum, base)}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Fecha de ejecución</label>
            <input type="date" value={fecha} onChange={e => setFecha(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Horómetro al ejecutar</label>
            <div className="flex items-center gap-2">
              <input type="number" value={horometro} onChange={e => setHorometro(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleConfirm()}
                placeholder="Ej: 1500"
                className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 font-mono"
                autoFocus />
              <span className="text-sm text-slate-500">h</span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {nextHoras != null && <>Programado: {nextHoras.toLocaleString()} h · </>}
              {currentHoras != null && <>Actual: {currentHoras.toLocaleString()} h</>}
            </p>
          </div>
        </div>

        {registrar.error && <p role="alert" className="text-sm text-red-700">No se guardó: {registrar.error.message}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          {cartillaDe(equipo, tipo) && (
            <button onClick={() => abrirHtml(htmlCartilla(equipo, tipo, { pmNum: pmVis(nextNum, base), horometro, fecha }))}
              className="mr-auto px-4 py-2 text-sm text-sky-700 bg-white border border-sky-300 rounded-lg hover:bg-sky-50 transition-colors cursor-pointer flex items-center gap-2">
              <ClipboardList size={14} /> Imprimir cartilla {tipo}
            </button>
          )}
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer">
            Cancelar
          </button>
          <button
            onClick={handleConfirm}
            disabled={registrar.isPending || !horometro}
            className="px-4 py-2 text-sm text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer flex items-center gap-2">
            <Check size={14} />
            {registrar.isPending ? 'Guardando…' : 'Confirmar ejecución'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

// Modal historial de PMs por equipo
function ModalHistorial({ equipo, pmDone, base, onClose }) {
  const { data: historial = [], isLoading } = useHistorialPM(equipo.id)
  const editar = useEditarPM()
  const [edit, setEdit] = useState(null) // { id, horometro, fecha }
  const guardar = () => {
    if (!edit || edit.horometro === '' || !edit.fecha) return
    editar.mutate({ ...edit, equipoId: equipo.id }, { onSuccess: () => setEdit(null), onError: e => alert(e.message) })
  }
  const inputCls = 'rounded border border-sky-300 px-1.5 py-1 text-sm tabular-nums'

  return (
    <Modal open onClose={onClose} title={`Historial PM — ${equipo.codigo}`}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-slate-500">{equipo.nombre} · {historial.length} PM{historial.length !== 1 ? 's' : ''} ejecutado{historial.length !== 1 ? 's' : ''}</p>

        {isLoading && <p className="text-center py-8 text-slate-500 text-sm">Cargando…</p>}

        {!isLoading && historial.length === 0 && (
          <p className="text-center py-8 text-slate-500 text-sm">No hay PMs registrados para este equipo</p>
        )}

        {!isLoading && historial.length > 0 && (
          <div className="overflow-hidden border border-slate-200 rounded-xl">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase tracking-wide">
                  <th className="text-center px-3 py-2 font-medium">#</th>
                  <th className="text-left px-3 py-2 font-medium">Tipo</th>
                  <th className="text-center px-3 py-2 font-medium">Horómetro</th>
                  <th className="text-left px-3 py-2 font-medium">Fecha</th>
                  <th className="px-2 py-2"><span className="sr-only">Editar</span></th>
                </tr>
              </thead>
              <tbody>
                {historial.map((h) => {
                  const pmN = h.titulo?.match(/PM#(\d+)/)?.[1] ?? '?'
                  const tipoMatch = h.titulo?.match(/—\s*(PM\d)/)
                  const tipo = tipoMatch ? tipoMatch[1] : pmTipo(pmN, equipo.linea, equipo.codigo)
                  const fecha = h.fecha_cierre
                    ? new Date(h.fecha_cierre).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
                    : '—'
                  const enEdicion = edit?.id === h.id
                  return (
                    <tr key={h.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                      <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-500">#{pmN === '?' ? pmN : pmVis(pmN, base)}</td>
                      <td className="px-3 py-2.5">
                        <PmBadge tipo={tipo} />
                      </td>
                      {enEdicion ? (
                        <>
                          <td className="px-2 py-1.5 text-center">
                            <input type="number" autoFocus aria-label="Horómetro del PM" value={edit.horometro}
                              onChange={e => setEdit({ ...edit, horometro: e.target.value })}
                              onKeyDown={e => { if (e.key === 'Enter') guardar(); if (e.key === 'Escape') setEdit(null) }}
                              className={`${inputCls} w-24 text-right`} />
                          </td>
                          <td className="px-2 py-1.5">
                            <input type="date" aria-label="Fecha del PM" value={edit.fecha}
                              onChange={e => setEdit({ ...edit, fecha: e.target.value })}
                              className={inputCls} />
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            <button type="button" onClick={guardar} disabled={editar.isPending} aria-label="Guardar cambios del PM"
                              className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50 cursor-pointer disabled:opacity-50"><Check size={15} /></button>
                            <button type="button" onClick={() => setEdit(null)} aria-label="Cancelar edición"
                              className="rounded p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"><X size={15} /></button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums font-semibold text-slate-900">
                            {h.horometro_cierre != null ? `${h.horometro_cierre.toLocaleString()} h` : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 tabular-nums">{fecha}</td>
                          <td className="px-2 py-2.5 text-center">
                            <button type="button" aria-label={`Editar PM#${pmN === '?' ? pmN : pmVis(pmN, base)}`}
                              onClick={() => setEdit({ id: h.id, horometro: h.horometro_cierre ?? '', fecha: h.fecha_cierre?.slice(0, 10) ?? '' })}
                              className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-sky-600 cursor-pointer"><Pencil size={14} /></button>
                          </td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  )
}

// Menú ⋮ con posición fija para que no lo recorte el overflow de la tabla
function MenuAcciones({ onHistorial }) {
  const [pos, setPos] = useState(null)
  const abrir = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    setPos({ top: r.bottom + 4, right: window.innerWidth - r.right })
  }
  return (
    <>
      <button onClick={abrir} title="Más acciones" aria-label="Más acciones" aria-haspopup="menu"
        className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer">
        <MoreVertical size={16} />
      </button>
      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPos(null)} />
          <div role="menu" style={{ top: pos.top, right: pos.right }}
            className="fixed z-50 w-52 bg-white border border-slate-200 rounded-lg shadow-lg py-1 text-sm text-left">
            <button role="menuitem" onClick={() => { setPos(null); onHistorial() }}
              className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 cursor-pointer">
              <History size={14} /> Ver historial
            </button>
            <button role="menuitem" disabled
              className="w-full flex items-center gap-2 px-3 py-2 text-slate-500 cursor-not-allowed">
              <X size={14} /> Omitir / reprogramar <span className="text-[11px]">(próx.)</span>
            </button>
          </div>
        </>
      )}
    </>
  )
}

// Corregir ciclo: mueve el "último PM" adelante/atrás para que el siguiente sea el correcto
function ModalCorregirCiclo({ equipo, pmDone, base, onClose }) {
  const [n, setN] = useState(pmDone)
  const corregir = useCorregirCicloPM()
  const btn = 'w-10 h-10 rounded-lg border border-slate-300 text-lg font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer'
  return (
    <Modal open onClose={onClose} title={`Corregir ciclo PM — ${equipo.codigo}`}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">Usa las flechas hasta que el <b>siguiente PM</b> sea el que realmente le toca. Los PM del historial se renumeran con el mismo salto.</p>
        <div className="flex items-center justify-center gap-4">
          <button className={btn} disabled={n <= 0} onClick={() => setN(n - 1)} aria-label="Retroceder un PM">‹</button>
          <div className="text-center min-w-48">
            <p className="text-xs text-slate-500">Último ejecutado</p>
            <p className="flex items-center justify-center gap-1.5 font-mono font-bold">{n > 0 ? <>PM#{pmVis(n, base)} <PmBadge tipo={pmTipo(n, equipo.linea, equipo.codigo)} /></> : '—'}</p>
            <p className="text-xs text-slate-500 mt-2">Siguiente</p>
            <p className="flex items-center justify-center gap-1.5 font-mono font-bold text-emerald-700">PM#{pmVis(n + 1, base)} <PmBadge tipo={pmTipo(n + 1, equipo.linea, equipo.codigo)} /></p>
          </div>
          <button className={btn} onClick={() => setN(n + 1)} aria-label="Avanzar un PM">›</button>
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">Cancelar</button>
          <button disabled={corregir.isPending}
            onClick={() => corregir.mutate({ equipoId: equipo.id, pmNum: n, linea: equipo.linea, codigo: equipo.codigo }, { onSuccess: onClose, onError: (e) => alert('No se pudo guardar: ' + e.message) })}
            className="px-4 py-2 text-sm text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer flex items-center gap-2">
            <Check size={14} />{corregir.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function EquipoRow({ equipo, hDia, pmDone, base, fechas, onHistorial, onRegistrar }) {
  const [corrigiendo, setCorrigiendo] = useState(false)
  const horas = equipo.horas_uso ?? null
  const { nextHoras, horasRest, nextNum, tipo } = horas != null
    ? calcNextPM(horas, equipo.ultima_hora_pm ?? null, pmDone, equipo.linea, equipo.codigo)
    : { nextHoras: null, horasRest: null, nextNum: pmDone + 1, tipo: pmTipo(pmDone + 1, equipo.linea, equipo.codigo) }

  // solo línea amarilla: corregir en qué PM del ciclo va el equipo
  const lapiz = equipo.linea === 'amarilla' && (
    <button type="button" onClick={e => { e.stopPropagation(); setCorrigiendo(true) }}
      title="Corregir último PM" aria-label={`Corregir último PM de ${equipo.codigo}`}
      className="rounded p-1 text-slate-400 hover:bg-sky-50 hover:text-sky-600 cursor-pointer"><Pencil size={13} /></button>
  )
  const fechaEst = horasRest == null ? null : fechasPM(equipo, horasRest, hDia, hoyLocal())
  const nivel = nivelDe(horasRest)
  const rowBg = `border-l-4 ${nivel ? NIVELES[nivel].row : 'border-l-transparent'} ${nivel === 'ok' || !nivel ? 'hover:bg-slate-50/80' : ''}`

  return (
    <tr className={`border-b border-slate-100 transition-colors cursor-pointer ${rowBg}`}
      onClick={() => onHistorial(equipo, pmDone)}>
      {/* Equipo */}
      <td className="px-4 py-3 align-middle">
        <div className="font-bold text-slate-900 font-mono text-sm">{equipo.codigo}</div>
        <div className="text-xs text-slate-500 truncate max-w-[180px] capitalize">{equipo.tipo ?? equipo.nombre}</div>
      </td>
      {/* Último PM ejecutado */}
      <td className="px-4 py-3">
        {corrigiendo && <ModalCorregirCiclo equipo={equipo} pmDone={pmDone} base={base} onClose={() => setCorrigiendo(false)} />}
        {pmDone > 0 ? (
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1.5">
              <PmBadge tipo={fechas?.[pmDone]?.t ?? pmTipo(pmDone, equipo.linea, equipo.codigo)} />
              {equipo.placa && <span className="text-xs font-semibold text-slate-600">{equipo.placa}</span>}
              {lapiz}
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {equipo.fecha_ultima_pm ? new Date(String(equipo.fecha_ultima_pm).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'}
              {equipo.ultima_hora_pm != null && <> · {Number(equipo.ultima_hora_pm).toLocaleString()} h</>}
            </span>
          </div>
        ) : <span className="inline-flex items-center gap-1.5 text-slate-400 text-xs">— {lapiz}</span>}
      </td>
      {/* Horómetro actual — editable */}
      <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
        <HorometroCell equipo={equipo} />
      </td>
      {/* Ciclo visual */}
      <td className="px-4 py-3">
        <CicloPM pmDone={pmDone} nextNum={nextNum} nextHoras={nextHoras} ring={NIVELES[nivel ?? 'ok'].ring} base={base} linea={equipo.linea} codigo={equipo.codigo} fechas={fechas} notas={equipo.obs_pm ?? {}} />
      </td>
      {/* Acción */}
      <td className="px-3 py-3 text-center" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={() => onRegistrar(equipo, nextNum, tipo, nextHoras)}
            title={`Registrar PM#${pmVis(nextNum, base)} como ejecutado`}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${nivel === 'critico'
              ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-600 hover:text-white hover:border-emerald-600'}`}>
            <Wrench size={13} /> Registrar PM
          </button>
          <MenuAcciones onHistorial={() => onHistorial(equipo, pmDone)} />
        </div>
      </td>
      {/* Próximo PM */}
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <PmBadge tipo={tipo} />
          {nextHoras != null && (
            <span className="text-xs text-slate-500 tabular-nums">a las {nextHoras.toLocaleString()} h</span>
          )}
        </div>
        {fechaEst && (
          <p className="text-xs text-slate-500 mt-1 tabular-nums" title={`Según ${hDia.toLocaleString('es-PE', { maximumFractionDigits: 1 })} h/día de este equipo`}>
            {horasRest <= 0 ? 'Debió ser: ya vencido' : fechaEst.parado ? <>Parado: no antes del <b className="text-slate-700">{dm(fechaEst.prom)}</b></>
              : <>≈ <b className="text-slate-700">{dm(fechaEst.prom)}</b> <span className="text-slate-500">({dm(fechaEst.desde)} – {dm(fechaEst.hasta)})</span></>}
          </p>
        )}
      </td>
      {/* Estado */}
      <td className="px-4 py-3">
        <HorasStatus horasRest={horasRest} horas={horas} linea={equipo.linea} />
      </td>
    </tr>
  )
}

function TablaLinea({ equipos, hDia, pmCounts, pmBase, pmFechas, linea, filtro, busqueda }) {
  const [modalRegistrar, setModalRegistrar] = useState(null) // { equipo, nextNum, tipo }
  const [modalHistorial, setModalHistorial] = useState(null) // { equipo, pmDone }

  const [orden, setOrden] = useState({ col: 'estado', dir: 1 })
  const ordenar = (col) => setOrden(o => ({ col, dir: o.col === col ? -o.dir : 1 }))

  const done = (e) => e.ultimo_pm_num ?? pmCounts[e.id] ?? 0
  const calc = (e) => calcNextPM(e.horas_uso ?? 0, e.ultima_hora_pm ?? null, done(e), e.linea, e.codigo)
  const valor = {
    equipo: e => e.codigo,
    ultimo: e => (e.fecha_ultima_pm ? String(e.fecha_ultima_pm).slice(0, 10) : null),
    horometro: e => e.horas_uso,
    proximo: e => calc(e).nextHoras,
    estado: e => calc(e).horasRest,
  }[orden.col]
  // sin dato siempre al final, sea cual sea la dirección
  const lista = equipos
    .filter(e => linea === 'todas' || e.linea === linea)
    .filter(e => !filtro || nivelEquipo(e, pmCounts) === filtro)
    .filter(e => !busqueda || e.codigo.toLowerCase().includes(busqueda.trim().toLowerCase()))
    .sort((a, b) => {
      const va = valor(a), vb = valor(b)
      if (va == null && vb == null) return 0
      if (va == null) return 1
      if (vb == null) return -1
      return (va < vb ? -1 : va > vb ? 1 : 0) * orden.dir
    })

  const Th = ({ col, className, children }) => (
    <th className={`${className} font-medium`}>
      <button onClick={() => ordenar(col)} className="inline-flex items-center gap-1 uppercase hover:text-slate-800 cursor-pointer">
        {children}
        <span className={orden.col === col ? 'text-blue-600' : 'text-slate-500'}>
          {orden.col === col ? (orden.dir === 1 ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  )

  if (!lista.length) return (
    <div className="text-center py-16 text-slate-500">
      <p className="text-sm">{filtro || busqueda ? 'Ningún equipo coincide con el filtro' : 'No hay equipos en esta línea'}</p>
    </div>
  )

  return (
    <div>
      <div className={`${SURFACE} overflow-hidden overflow-x-auto`}>
        <table className="w-full min-w-[1000px] text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase tracking-wide">
              <Th col="equipo" className="text-left px-4 py-3">Equipo</Th>
              <Th col="ultimo" className="text-left px-4 py-3">Último PM</Th>
              <Th col="horometro" className="text-center px-4 py-3">Horómetro actual</Th>
              <th className="text-left px-4 py-3 font-medium">Ciclo PM</th>
              <th className="text-center px-3 py-3 font-medium">Acción</th>
              <Th col="proximo" className="text-left px-4 py-3">Próximo PM</Th>
              <Th col="estado" className="text-left px-4 py-3">Estado</Th>
            </tr>
          </thead>
          <tbody>
            {lista.map(e => (
              <EquipoRow
                key={e.id}
                equipo={e}
                hDia={hDia(e)}
                pmDone={done(e)}
                base={pmBase[e.id]}
                fechas={pmFechas[e.id]}
                onHistorial={(eq, done) => setModalHistorial({ equipo: eq, pmDone: done })}
                onRegistrar={(eq, nextNum, tipo, nextHoras) => setModalRegistrar({ equipo: eq, nextNum, tipo, nextHoras })}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* Leyenda */}
      {(linea === 'todas' ? ['blanca', 'amarilla'] : [linea]).map(l => (
      <div key={l} className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <span className="font-bold">Ciclo {linea === 'todas' ? `línea ${l} ` : ''}(cada {intervaloPM(l)} h):</span>
        </div>
        {cicloPM(l).map((t, i) => (
          <div key={i} className="flex items-center gap-1">
            <span className={`inline-flex px-1.5 py-0.5 rounded border text-[12px] font-bold ${PM_STYLE[t]}`}>{t}</span>
            <span>→</span>
          </div>
        ))}
        <span className="text-slate-500">(se repite)</span>
      </div>
      ))}
      <p className="mt-2 text-xs text-slate-500">Click en equipo para ver historial · Click en horómetro para actualizar</p>

      {/* Modals */}
      {modalRegistrar && (
        <ModalRegistrarPM
          equipo={modalRegistrar.equipo}
          nextNum={modalRegistrar.nextNum}
          tipo={modalRegistrar.tipo}
          currentHoras={modalRegistrar.equipo.horas_uso}
          nextHoras={modalRegistrar.nextHoras}
          base={pmBase[modalRegistrar.equipo.id]}
          onClose={() => setModalRegistrar(null)}
        />
      )}
      {modalHistorial && (
        <ModalHistorial
          equipo={modalHistorial.equipo}
          pmDone={modalHistorial.pmDone}
          base={pmBase[modalHistorial.equipo.id]}
          onClose={() => setModalHistorial(null)}
        />
      )}
    </div>
  )
}

// Repuestos para los PM proyectados entre dos fechas + cruce con stock de almacén (solo lectura)
function RepuestosPM({ equipos, hechos, pmCounts, pmBase, hoy, ym }) {
  const finMes = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(y, mm, 0).getDate()).padStart(2, '0')}` }
  const [desde, setDesde] = useState(ym === hoy.slice(0, 7) ? hoy : ym + '-01')
  const [hasta, setHasta] = useState(finMes(ym))
  const pms = []
  for (let m = desde.slice(0, 7); m <= hasta.slice(0, 7); ) {
    for (const f of planMes(equipos, hechos, pmCounts, pmBase, m, hoy)) if (f.estado !== 'hecho' && f.fecha >= desde && f.fecha <= hasta) pms.push(f)
    const [y, mm] = m.split('-').map(Number); const t = new Date(y, mm, 1); m = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`
  }
  const { filas, sinCartilla } = sumarRepuestos(pms)
  const [conStock, setConStock] = useState(true)
  // en almacén el mismo código puede estar con y sin guion (1R-0749 / 1R0749): se buscan ambos y se suman
  const { data: gds, isLoading: cargandoStock } = useGdsDe(filas.filter(r => r.c).flatMap(r => [r.c.trim(), claveStock(r.c)]))
  const stock = new Map()
  for (const g of gds || []) stock.set(claveStock(g.codigo_norm), (stock.get(claveStock(g.codigo_norm)) || 0) + (g.stock_gds || 0))
  const st = (r) => (r.c && stock.get(claveStock(r.c))) || 0
  const rango = (d, h) => { setDesde(d); setHasta(h) }
  const sem = (() => { const t = new Date(hoy + 'T12:00:00'); t.setDate(t.getDate() + 6); return t.toLocaleDateString('sv') })()
  const inp = 'px-2 py-1.5 border border-slate-300 rounded-lg text-sm'
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <label className="text-xs font-medium text-slate-600">Desde<input type="date" value={desde} onChange={e => e.target.value && setDesde(e.target.value)} className={`block ${inp}`} /></label>
        <label className="text-xs font-medium text-slate-600">Hasta<input type="date" value={hasta} min={desde} onChange={e => e.target.value && setHasta(e.target.value)} className={`block ${inp}`} /></label>
        {[['Hoy', hoy, hoy], ['Próximos 7 días', hoy, sem], ['Resto del mes', hoy, finMes(hoy.slice(0, 7))], ['Mes completo', ym + '-01', finMes(ym)]].map(([l, d, h]) => (
          <button key={l} onClick={() => rango(d, h)} className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${desde === d && hasta === h ? 'bg-sky-600 border-sky-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{l}</button>
        ))}
        <label className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer"><input type="checkbox" checked={conStock} onChange={e => setConStock(e.target.checked)} /> Imprimir con stock y solicitar</label>
        <button onClick={() => abrirHtml(htmlRepuestos(pms, desde, hasta, conStock ? stock : null))} disabled={!pms.length || (conStock && cargandoStock)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"><Printer size={14} /> Imprimir solicitud</button>
      </div>
      <p className="text-sm text-slate-600 mb-3"><b className="text-slate-900">{pms.length}</b> PM en el rango · <b className="text-slate-900">{filas.length}</b> repuestos/lubricantes
        {sinCartilla.length > 0 && <span className="text-amber-700"> · Sin cartilla (no sumados): {sinCartilla.join(', ')}</span>}</p>
      <div className={`${SURFACE} overflow-x-auto mb-4`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase"><tr><th className="px-3 py-2">Código</th><th className="px-3 py-2">Descripción</th><th className="px-3 py-2">Und</th><th className="px-3 py-2 text-right">Cantidad</th><th className="px-3 py-2 text-right">Stock almacén</th><th className="px-3 py-2 text-right">Solicitar</th><th className="px-3 py-2">Para</th></tr></thead>
          <tbody>
            {filas.map(r => (
              <tr key={(r.c || r.d) + r.u} className="border-t border-slate-100">
                <td className="px-3 py-2 font-mono font-semibold text-slate-900">{r.c || '—'}</td>
                <td className="px-3 py-2 text-slate-700">{r.d}</td>
                <td className="px-3 py-2 text-slate-500">{r.u}</td>
                <td className="px-3 py-2 text-right font-bold text-slate-900">{r.n}</td>
                <td className={`px-3 py-2 text-right ${st(r) ? 'text-emerald-700 font-semibold' : 'text-slate-400'}`}>{cargandoStock ? '…' : st(r)}</td>
                <td className={`px-3 py-2 text-right font-bold ${r.n - st(r) > 0 ? 'text-red-600' : 'text-emerald-700'}`}>{cargandoStock ? '…' : Math.max(0, Math.round((r.n - st(r)) * 10) / 10)}</td>
                <td className="px-3 py-2 text-xs text-slate-500">{r.para.join(', ')}</td>
              </tr>
            ))}
            {!filas.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">No hay PM proyectados en ese rango.</td></tr>}
          </tbody>
        </table>
      </div>
      {pms.length > 0 && <div className="flex flex-wrap gap-2">{pms.map((p, i) => (
        <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
          <b>{p.equipo.codigo}</b> <PmBadge tipo={p.tipo} /> {p.fecha.split('-').reverse().slice(0, 2).join('/')}{p.estado === 'vencido' && <span className="text-red-600 font-semibold">vencido</span>}
        </span>))}</div>}
    </div>
  )
}

// Proyectado del mes: el formato imprimible (blanca y amarilla juntas) mostrado en la página
function PlanMensual({ equipos, hechos, pmCounts, pmBase, busqueda }) {
  const hoy = new Date().toLocaleDateString('sv') // fecha local (Perú), no UTC
  const [ym, setYm] = useState(hoy.slice(0, 7))
  const frame = useRef(null)
  const mover = d => { const [y, m] = ym.split('-').map(Number); const t = new Date(y, m - 1 + d, 1); setYm(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`) }
  const eqs = equipos.filter(e => !busqueda || e.codigo.toLowerCase().includes(busqueda.trim().toLowerCase()))
  const filas = planMes(eqs, hechos, pmCounts, pmBase, ym, hoy)
  const hechosN = filas.filter(f => f.estado === 'hecho').length, total = filas.length
  const pct = total ? Math.round(hechosN / total * 100) : 0
  const { ultimos: rt } = useRevisionesTecnicas(), { ultimos: co } = useMonoxido(), { ultimos: fr } = useFrenosData()
  const titulo = new Date(ym + '-15T12:00:00').toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
  const ajustar = () => { const d = frame.current?.contentDocument; if (d) frame.current.style.height = d.documentElement.scrollHeight + 'px' }
  const [vista, setVista] = useState('programa')
  const [borr, setBorr] = useState({}) // repuestos editados sin guardar
  const tabsVista = (
    <div role="group" aria-label="Vista del proyectado" className="inline-flex rounded-lg border border-slate-200 overflow-hidden mb-4">
      {[['programa', 'Programa', CalendarDays], ['repuestos', 'Repuestos a pedir', Package], ['editar', 'Editar cartillas', Pencil]].map(([v, l, I], i) => (
        <button key={v} onClick={() => setVista(v)} aria-pressed={vista === v}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold cursor-pointer ${i ? 'border-l border-slate-200' : ''} ${vista === v ? 'bg-sky-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}><I size={14} /> {l}</button>
      ))}
    </div>
  )
  if (vista === 'editar') return <div>{tabsVista}<EditarCartilla equipos={equipos} borr={borr} setBorr={setBorr} /></div>
  if (vista === 'repuestos') return <div>{tabsVista}<RepuestosPM equipos={eqs} hechos={hechos} pmCounts={pmCounts} pmBase={pmBase} hoy={hoy} ym={ym} /></div>
  return (
    <div>
      {tabsVista}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
          <button onClick={() => mover(-1)} aria-label="Mes anterior" className="p-2 hover:bg-slate-50 cursor-pointer"><ChevronLeft size={16} /></button>
          <span className="px-3 text-sm font-semibold capitalize text-slate-800 min-w-36 text-center">{titulo}</span>
          <button onClick={() => mover(1)} aria-label="Mes siguiente" className="p-2 hover:bg-slate-50 cursor-pointer"><ChevronRight size={16} /></button>
        </div>
        <div className="flex gap-4 text-sm">
          <span>PM programados: <b className="text-slate-900">{total}</b></span>
          <span>Realizados: <b className="text-emerald-700">{hechosN}</b></span>
          <span>Faltan: <b className="text-amber-700">{total - hechosN}</b></span>
        </div>
        <div className="flex items-center gap-2 min-w-48 flex-1 max-w-sm">
          <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: pct + '%' }} /></div>
          <span className="text-sm font-bold text-slate-700">{pct}%</span>
        </div>
        <button onClick={() => frame.current?.contentWindow?.print()} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"><Printer size={14} /> Imprimir formato</button>
      </div>
      <div className={`${SURFACE} overflow-x-auto`}>
        <iframe ref={frame} title={`Programa de mantenimiento preventivo ${titulo}`} onLoad={ajustar}
          srcDoc={htmlPlanMensual(eqs, filas, ym, { rt, co, fr }, hoy, false)}
          className="block w-full min-w-[1100px] border-0" style={{ height: 1200 }} />
      </div>
    </div>
  )
}

const TABS = [
  { val: 'todas', label: 'Todos', Icon: Wrench },
  { val: 'blanca', label: 'Línea Blanca', Icon: Truck },
  { val: 'amarilla', label: 'Línea Amarilla', Icon: Construction },
]

// ¿Ya están los repuestos del próximo PM? Cruza cartilla, kits, stock y SOLPED (solo lectura)
const PREPARACION = {
  listo: { txt: 'Repuestos listos', Icon: CheckCircle2, caja: 'border-emerald-300 bg-emerald-50', icono: 'bg-emerald-600', color: 'text-emerald-800' },
  pedido: { txt: 'Pedido hecho', Icon: Truck, caja: 'border-sky-300 bg-sky-50', icono: 'bg-sky-600', color: 'text-sky-800' },
  falta: { txt: 'Falta pedir', Icon: ShoppingCart, caja: 'border-dashed border-amber-400 bg-amber-50', icono: 'bg-amber-600', color: 'text-amber-800' },
}
// Total de un costear(): sin ningún precio no se muestra un US$ 0 que engañe; si faltan algunos, es parcial
const monto = (c) => !c.conPrecio && c.sin.length ? 'sin precio' : usdAprox(c.total)
const faltanPrecios = (c) => c.sin.length > 0 && `${c.sin.length === 1 ? 'falta 1 precio' : `faltan ${c.sin.length} precios`}`
const porPedir = (rs) => rs.map(r => ({ cod: r.cod, desc: r.desc, u: r.u, n: r.pedir }))

// Costo estimado de los preventivos: lo que consumen (cartillas) y, aparte, lo que hay que comprar. Solo analítica
function CostoPMs({ pms, comprar, stockDe }) {
  // mismo código y nombre que usa el pedido (un número de parte reemplazado cuenta con el vigente)
  const item = (r) => { const s = r.c ? stockDe(r.c) : null; return { cod: s?.codigo ?? r.c, desc: s?.descripcion || r.d, u: r.u, n: r.n } }
  const { precioDe, listo, error } = usePrecios(pms.flatMap(y => y.reps.map(item)))
  const aviso = error ? 'No se pudieron leer los precios; no se muestra el costo de los preventivos.' : !listo && 'Calculando costo de los preventivos...'
  if (aviso) return <p className={`mb-3 text-xs ${error ? 'text-red-700' : 'text-slate-500'}`}>{aviso}</p>
  const c = costoPM(pms, precioDe, hoyLocal(), item), compra = costear(porPedir(comprar), precioDe)
  const cifra = (titulo, x, detalle) => (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <dt className="font-semibold text-slate-700">{titulo}</dt>
      <dd className="text-lg font-bold tabular-nums text-slate-900">{monto(x)}</dd>
      <dd className="text-slate-600">{detalle}{x.sin.length > 0 && <b className="text-amber-800"> · parcial, {faltanPrecios(x)}</b>}</dd>
    </div>
  )
  return (
    <div className="mb-3 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-700">
      <h3 className="mb-2 text-sm font-bold text-slate-900">Costo estimado de los preventivos</h3>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {cifra('Consumen en 30 días', c.mes, `${c.mes.pms} PM`)}
        {cifra(`Consumen en ${HORIZONTE} días`, c.todo, `${c.todo.pms} PM`)}
        {cifra('Por comprar en los próximos 30 días', compra, `${comprar.length} repuestos, descontado almacén y SOLPED; cada pedido cubre ${CUBRE} días de trabajo`)}
      </dl>
      <p className="mt-1.5 text-slate-600">Consumen = toda la cartilla de cada PM, haya o no en almacén. Precio de catálogo, escrito a mano o estimado por productos parecidos, no de factura; no incluye mano de obra.</p>
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Ver costo por PM ({c.lista.length})</summary>
        <ul className="divide-y divide-slate-200">{c.lista.map(y => (
          <li key={`${y.e.id}-${y.k}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
            <b className="text-slate-900">{y.e.codigo}</b> <PmBadge tipo={y.p.tipo} /> <span>{dm(y.fecha)}{y.parado && ' · parado'}</span>
            <span className="ml-auto text-right"><b className="tabular-nums text-slate-900">{monto(y.costo)}</b>{y.costo.sin.length > 0 && <span className="text-amber-800"> · parcial, {faltanPrecios(y.costo)}</span>}</span>
          </li>
        ))}</ul>
      </details>
      <PreciosFaltantes costo={c.todo} />
    </div>
  )
}

// Qué repuestos de PM no alcanzan en los próximos meses, con quién se acaban y hasta cuándo pedirlos (toda la flota)
function LoQueSeAcaba({ pedir, vienen, parados, onPedir }) {
  const n = (x) => x.toLocaleString('es-PE', { maximumFractionDigits: 1 }), pm = (y) => <b>{y.p.tipo} de {y.e.codigo} ({dm(y.fecha)})</b>
  const semana = pedir.filter(r => r.antes <= sumar(hoyLocal(), 7))
  const { precioDe, listo, error } = usePrecios(pedir.map(r => ({ cod: r.cod, desc: r.desc })))
  const conCosto = listo && !error, deSemana = conCosto && costear(porPedir(semana), precioDe)
  const fila = (r) => (
    <li key={r.norm} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-bold text-slate-900">{r.cod} {r.desc}</p>
        <p className="mt-0.5">{r.stock > 0 ? <>Hay {n(r.stock)} {r.u}. {r.acaba && <>Se {r.stock === 1 ? 'acaba' : 'acaban'} en el {pm(r.acaba)}. </>}</> : 'No hay en almacén. '}
          {r.viene.length > 0 && `${r.viene[0][1] === 1 ? 'Ya viene' : 'Ya vienen'} ${r.viene.map(([num, c]) => `${n(c)} en la SOLPED ${num}`).join(' y ')}. `}
          {r.falta === r.acaba ? 'Ahí ya no alcanza.' : <>No alcanza para el {pm(r.falta)}.</>}
          {r.total > r.pedir && ` En ${HORIZONTE} días harán falta ${n(r.total)}.`}
          {r.viejas.length > 0 && ` Pedido antiguo por confirmar: SOLPED ${r.viejas.map(v => v.numero).join(', ')}.`}</p>
        {conCosto && <p className="mt-0.5">Costo del pedido: <Costo precio={precioDe(r.cod, r.desc)} n={r.pedir} /></p>}
      </div>
      <p className={`rounded-full px-2.5 py-1 font-bold ${r.atraso || r.antes <= hoyLocal() ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-950'}`}>{r.antes <= hoyLocal() ? 'Pedir hoy' : `Pedir hasta el ${dm(r.antes)}`}</p>
      <button type="button" onClick={() => onPedir([r])} aria-label={`Pedir ${r.pedir} ${r.u} de ${r.cod}`}
        className="min-h-11 cursor-pointer rounded-lg border border-amber-700 bg-white px-3 text-sm font-semibold text-amber-900 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">Pedir {n(r.pedir)} {r.u}</button>
    </li>
  )
  return (
    <div className="mb-3 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-700">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="flex-1 basis-56 text-sm font-bold text-slate-900">Lo que se va a acabar primero</h3>
        {semana.length > 1 && <button type="button" onClick={() => onPedir(semana)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-amber-700 px-3 text-sm font-semibold text-white hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"><ShoppingCart size={16} aria-hidden />Pedir los {semana.length} de esta semana</button>}
        {semana.length > 1 && deSemana && <p>Estimado: <b className="text-sm tabular-nums text-slate-900">{monto(deSemana)}</b>{deSemana.sin.length > 0 && ` (parcial, ${faltanPrecios(deSemana)})`}</p>}
      </div>
      {pedir.length ? <ul className="divide-y divide-slate-200">{pedir.slice(0, 3).map(fila)}</ul> : <p className="py-1">Los repuestos alcanzan para todos los PM de los próximos {HORIZONTE} días.</p>}
      {pedir.length > 3 && <details className="border-t border-slate-200"><summary className="cursor-pointer py-3 text-sm font-semibold">Ver {pedir.length === 4 ? 'uno más' : `los otros ${pedir.length - 3}`}</summary><ul className="divide-y divide-slate-200">{pedir.slice(3).map(fila)}</ul></details>}
      <p className="mt-1 text-slate-600">PM de los próximos {HORIZONTE} días según las horas por día de cada equipo. Cada pedido cubre {CUBRE} días, para no comprar todo de golpe.{vienen > 0 && ` ${vienen === 1 ? 'Otro repuesto depende' : `Otros ${vienen} dependen`} de una SOLPED que ya está en camino.`}
        {parados.length > 0 && ` De los equipos parados (${parados.join(', ')}) solo cuenta su próximo PM.`} La fecha para pedir supone {ENTREGA_DIAS} días de entrega, la más lenta de solo 4 que se pudieron medir.</p>
    </div>
  )
}

function PreparacionPM({ todos, pmCounts, hDia, visible }) {
  const { res, error } = usePedidos()
  const kits = useKitsPM()
  const solApp = useSolpeds().data
  const { items } = useItemsAlmacen()
  const [verTodos, setVerTodos] = useState(false)
  const [abierta, setAbierta] = useState(null) // SOLPED abierta desde un cuadro: { equipo, s, inicial, prellenado }
  // con datos ya cargados, un corte de red no cierra la SOLPED que se está editando
  const err = (!res && error) || (!kits.data && kits.error)
  if (err) return <p className="mb-4 text-sm text-red-700">No se pudo revisar los repuestos de los PM: {err.message}</p>
  if (!res || !kits.data) return <p className="mb-4 text-sm text-slate-500">Revisando repuestos de los próximos PM...</p>
  const prox = conProximoPM(todos, pmCounts)
  // el reparto se hace con todos los PM que vienen de toda la flota, por fecha; el filtro de la página solo decide qué se muestra
  const hoy = hoyLocal(), pms = proyectarPM(prox, hDia, hoy), reparto = preparacionPM(pms, kits.data, res, hoy)
  const lista = reparto.filter(x => x.k === 0 && visible(x.e, x.p))
  const sinCartilla = prox.filter(x => x.p && !x.ok && visible(x.e, x.p)).map(x => x.e.codigo)
  if (!lista.length && !sinCartilla.length && !abierta) return null
  const abrir = (e, numero) => {
    const s = res.solpeds.find(x => x.numero === numero)
    setAbierta({ equipo: e.id, s, inicial: solApp?.find(r => `a${r.id}` === s.key) })
  }
  const pedirFalta = (e, p, sin) => setAbierta({ equipo: e.id, prellenado: {
    filas: sin.map(f => filaFaltante(f, e, p)), origen: [{ equipo: e.codigo, pm: p.tipo, horometro: Math.round(e.horas_uso ?? 0) }],
    avisos: sin.flatMap(f => f.viejas.map(v => `${f.cod} ${f.desc} — en la SOLPED N° ${v.numero} del ${v.fecha?.split('-').reverse().join('/') ?? 'sin fecha'}, faltan ${v.falta}`)),
  } })
  // SOLPED con lo que se acaba en el horizonte: una fila por repuesto con la cantidad para los PM de CUBRE días
  const pedirAcaba = (rs) => setAbierta({ equipo: rs[0].falta.e.id, prellenado: {
    filas: rs.map(r => filaFaltante({ ...r, sin: r.pedir }, { codigo: 'MANTENIMIENTO PROGRAMADO' }, { tipo: `PM de ${CUBRE} días` })),
    origen: [...new Set(rs.flatMap(r => r.pms))].filter(y => y.k === 0).map(y => ({ equipo: y.e.codigo, pm: y.p.tipo, horometro: Math.round(y.e.horas_uso ?? 0) })),
    avisos: rs.flatMap(r => [...r.viejas.map(v => `${r.cod} ${r.desc} — en la SOLPED N° ${v.numero} del ${v.fecha?.split('-').reverse().join('/') ?? 'sin fecha'}, faltan ${v.falta}`),
      ...(solApp ?? []).filter(s => s.cabecera?.emitida === false && s.filas?.some(f => codigoDe(f) && res.vigente(codigoDe(f)) === r.norm)).map(s => `${r.cod} ${r.desc} — ya está en el borrador N° ${s.numero}`)]),
  } })
  const revision = (props) => <RevisionSolped res={res} kits={kits.data} pms={pms} equipo={abierta.equipo} {...props} />
  const cerca = lista.filter(x => x.p.horasRest <= 150) // críticos y próximos; el resto, con el botón
  const hayMas = cerca.length > 0 && cerca.length < lista.length
  return (
    <section className="mb-5" aria-labelledby="prep-pm">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h2 id="prep-pm" className="text-sm font-bold text-slate-800">Repuestos del próximo PM</h2>
        <p className="text-xs text-slate-600">{Object.entries(PREPARACION).map(([k, v]) => `${v.txt}: ${lista.filter(x => x.estado === k).length}`).join(' · ')}
          {sinCartilla.length > 0 && ` · Sin cartilla: ${sinCartilla.join(', ')}`}</p>
        {hayMas && <button onClick={() => setVerTodos(v => !v)} aria-expanded={verTodos}
          className="ml-auto cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500">
          {verTodos ? 'Ver solo los próximos 150 h' : `Ver los ${lista.length} equipos`}</button>}
      </div>
      <LoQueSeAcaba {...loQueSeAcaba(reparto, hoy)} parados={prox.filter(x => x.ok && x.e.estado !== 'operativo').map(x => x.e.codigo)} onPedir={pedirAcaba} />
      <CostoPMs pms={pms} stockDe={res.stockDe} comprar={loQueSeAcaba(reparto, hoy).pedir.filter(r => r.antes <= sumar(hoy, 30))} />
      <ul className="grid grid-cols-1 items-start gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {(hayMas && !verTodos ? cerca : lista).map(({ e, p, fecha, parado, estado, kit, filas, solpeds }) => {
          const { txt, Icon, caja, icono, color } = PREPARACION[estado]
          const sin = filas.filter(f => f.sin > 0), enAlm = filas.filter(f => f.hay >= f.n).length, h = Math.round(p.horasRest)
          const partes = [[enAlm, 'en almacén', 'bg-emerald-600'], [filas.length - enAlm - sin.length, 'en SOLPED', 'bg-sky-500'], [sin.length, sin.length === 1 ? 'falta pedir' : 'faltan pedir', 'bg-amber-500']].filter(([n]) => n)
          const borrador = sin.length > 0 && solpedsDelPM(solApp, e, p.tipo).find(({ x }) => x.cabecera?.emitida === false)?.x
          return (
            <li key={e.id} className={`rounded-lg border px-3 py-2 text-xs text-slate-700 ${caja}`}>
              <div className="flex items-center gap-2.5">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${icono}`}><Icon size={18} aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 font-semibold text-slate-800">{e.codigo} <PmBadge tipo={p.tipo} /></p>
                  <p className={`text-base font-bold leading-tight ${color}`}>{kit ? 'Kit armado' : estado === 'falta' ? `${txt} ${sin.length}` : txt}</p>
                </div>
                <p className="shrink-0 text-right"><b className={h < 30 ? 'text-red-700' : ''}>{h <= 0 ? `Vencido ${-h} h` : `En ${h} h`}</b><br />{h <= 0 ? 'Toca ya' : `${parado ? 'Parado, desde' : 'aprox.'} ${dm(fecha)}`}</p>
              </div>
              {kit ? <p className="mt-2">{kit.descripcion}{kit.ubicacion && ` · ${kit.ubicacion}`}</p> : <>
                <div className="mb-1 mt-2 flex h-2 gap-0.5" aria-hidden>{partes.map(([n, t, c]) => <div key={t} className={`rounded-full ${c}`} style={{ flexGrow: n }} />)}</div>
                <p className="flex flex-wrap gap-x-3">{partes.map(([n, t, c]) => <span key={t} className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${c}`} aria-hidden /><b>{n}</b> {t}</span>)}</p>
              </>}
              {solpeds.map(s => (
                <button key={s.numero} type="button" onClick={() => abrir(e, s.numero)} title="Abrir para revisar o corregir"
                  className="mt-2 flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-left hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500">
                  <span className="min-w-0 flex-1"><b className="text-sm text-sky-800">SOLPED {s.numero}</b> · {s.fecha.slice(8, 10)}/{s.fecha.slice(5, 7)} · {s.dias === 0 ? 'hoy' : `hace ${s.dias} d`}
                    <span className="block">Trae para este PM: {filas.flatMap(f => f.de.filter(d => d.numero === s.numero).map(d => `${d.n} ${f.u} ${f.desc}`)).join(' · ')}</span></span>
                  <Pencil size={16} className="shrink-0 text-sky-700" aria-hidden />
                </button>
              ))}
              {sin.length > 0 && (
                <button type="button" onClick={() => (borrador ? setAbierta({ equipo: e.id, inicial: borrador }) : pedirFalta(e, p, sin))}
                  className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-amber-700 px-3 text-sm font-semibold text-white hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1">
                  <ShoppingCart size={16} aria-hidden />{borrador ? `Abrir borrador N° ${borrador.numero}` : 'Pedir lo que falta'}
                </button>
              )}
              {filas.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer py-2 font-semibold">Ver los {filas.length} repuestos</summary>
                  <ul className="divide-y divide-slate-200">{[...filas].sort((a, b) => (b.sin > 0) - (a.sin > 0)).map((f, i) => <RepuestoPM key={i} f={f} abrir={n => abrir(e, n)} />)}</ul>
                </details>
              )}
            </li>
          )
        })}
      </ul>
      {abierta && (abierta.s && !abierta.inicial
        ? <SolpedExcel s={abierta.s} onClose={() => setAbierta(null)}>{revision({ clave: abierta.s.key })}</SolpedExcel>
        : <Solped items={items} inicial={abierta.inicial} prellenado={abierta.prellenado} onClose={() => setAbierta(null)}
            panel={({ id, ...ed }) => revision({ ...ed, clave: `a${id}` })} />)}
    </section>
  )
}

export default function Mantenimiento() {
  const [linea, setLinea] = useState('todas')
  const [filtro, setFiltro] = useState(null) // 'critico' | 'proximo' | 'ok' | null
  const [busqueda, setBusqueda] = useState('')
  const [estadoF, setEstadoF] = useState('todos') // 'operativo' | 'inoperativo' | 'todos'
  const [mensual, setMensual] = useState(false)
  const { equipos: todos, pmCounts, pmBase, pmFechas, pmHechos, isLoading, error } = usePlanPM()
  const uso = usoDiario(pmHechos), hDia = (e) => uso[e.id] ?? horasDia(e.linea).prom // ritmo real del equipo; sin historial, el de su línea
  // fuera_servicio siempre oculto; el resto se muestra todos por defecto (En vivo no afecta PM)
  const base = todos.filter(e => e.estado !== 'fuera_servicio')
  const equipos = estadoF === 'todos' ? base : base.filter(e => (e.estado === 'operativo') === (estadoF === 'operativo'))
  const lineaCount = { todas: equipos.length, blanca: equipos.filter(e => e.linea === 'blanca').length, amarilla: equipos.filter(e => e.linea === 'amarilla').length }
  const conteo = { critico: 0, proximo: 0, ok: 0 }
  let sinDatos = 0
  for (const e of equipos) if (linea === 'todas' || e.linea === linea) { const n = nivelEquipo(e, pmCounts); if (n) conteo[n]++; else sinDatos++ }

  return (
    <div className="p-4 md:p-5">
      <PageHeader
        title="Plan de Mantenimiento"
        subtitle={linea === 'todas'
          ? `Línea blanca cada ${intervaloPM('blanca')} h · Línea amarilla cada ${intervaloPM('amarilla')} h · Click en equipo = historial · Horómetro editable`
          : `Ciclo ${cicloPM(linea).join(' → ')} cada ${intervaloPM(linea)} h · Click en equipo = historial · Horómetro editable`}
      />

      {/* KPIs clicables = filtro rápido */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        {Object.entries(NIVELES).map(([key, s]) => (
          <KpiCard key={key} icon={s.Icon} label={s.label} value={conteo[key]} sub={s.rango}
            tone={{ critico: 'red', proximo: 'amber', ok: 'emerald' }[key]}
            active={filtro === key}
            onClick={() => setFiltro(filtro === key ? null : key)} />
        ))}
      </div>

      {sinDatos > 0 && <p className="-mt-3 mb-4 text-xs text-slate-500">{sinDatos} equipo{sinDatos !== 1 ? 's' : ''} sin horómetro (no incluido{sinDatos !== 1 ? 's' : ''} en los indicadores)</p>}

      <div className="flex flex-wrap items-end justify-between gap-3 mb-5 border-b border-slate-200">
      <div className="flex gap-1">
        {TABS.map(({ val, label, Icon }) => {
          const count = lineaCount[val]
          return (
            <button
              key={val}
              onClick={() => setLinea(val)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px
                ${linea === val ? 'border-sky-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            >
              <Icon size={15} />
              {label}
              <span className={`px-1.5 py-0.5 rounded-full text-xs ${linea === val ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-500'}`}>
                {count}
              </span>
            </button>
          )
        })}
        <div role="group" aria-label="Equipos a mostrar" className="ml-2 mb-2 self-center inline-flex rounded-lg border border-slate-200 overflow-hidden">
          {[['todos', 'Todos'], ['operativo', 'Operativos'], ['inoperativo', 'En taller / inop']].map(([v, lbl], i) => (
            <button key={lbl} onClick={() => setEstadoF(v)} aria-pressed={estadoF === v}
              className={`px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${i ? 'border-l border-slate-200' : ''} ${estadoF === v ? 'bg-sky-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
              {lbl}
            </button>
          ))}
        </div>
        <button onClick={() => setMensual(m => !m)} aria-pressed={mensual}
          className={`ml-2 mb-2 self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${mensual ? 'bg-sky-600 border-sky-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
          <CalendarDays size={14} /> Proyectado
        </button>
      </div>
        <div className="relative mb-2">
          <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar equipo (ARC-012)"
            aria-label="Buscar por código de equipo"
            className="w-56 pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-sm text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500" />
        </div>
      </div>

      {isLoading && <p className="text-slate-500 text-sm py-8 text-center">Cargando plan de mantenimiento…</p>}
      {error && <p className="text-red-600 text-sm">{error.message}</p>}

      {!isLoading && !error && mensual && (
        <PlanMensual equipos={equipos} hechos={pmHechos} pmCounts={pmCounts} pmBase={pmBase} busqueda={busqueda} />
      )}
      {!isLoading && !error && !mensual && (
        <PreparacionPM todos={todos} pmCounts={pmCounts} hDia={hDia} visible={(e, p) => equipos.includes(e) && (linea === 'todas' || e.linea === linea)
          && (!filtro || nivelDe(p.horasRest) === filtro) && e.codigo.toLowerCase().includes(busqueda.trim().toLowerCase())} />
      )}
      {!isLoading && !error && !mensual && (
        <TablaLinea equipos={equipos} hDia={hDia} pmCounts={pmCounts} pmBase={pmBase} pmFechas={pmFechas} linea={linea} filtro={filtro} busqueda={busqueda} />
      )}
    </div>
  )
}

