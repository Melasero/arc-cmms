import { Link } from 'react-router-dom'
import { CalendarClock, ShieldCheck, Wind, Gauge, ClipboardList, CheckCircle2, ChevronRight } from 'lucide-react'
import { SURFACE } from '../ui/Card'
import { usePlanPM, calcNextPM } from '../../hooks/useMantenimiento'
import { useOrdenes } from '../../hooks/useOrdenes'
import {
  useMonoxido, useRevisionesTecnicas, useFrenosData,
  MONOXIDO_INTERVALO, RT_INTERVALO, FRENOS_INTERVALO, estadoIntervalo, diasDesde,
} from '../../hooks/useMonoxidoRT'

const PM_PENDIENTE_H = 150 // mismo umbral ámbar del Plan de Mantenimiento

// Agrupa equipos en vencidos / pendientes según la regla de intervalo en días (RT, CO, frenos)
function porIntervalo({ equipos = [], ultimos = {} }, intervalo) {
  const out = { vencidos: [], pendientes: [] }
  for (const e of equipos) {
    const est = estadoIntervalo(ultimos[e.id] ? diasDesde(ultimos[e.id].fecha) : null, intervalo)
    if (est === 'vencido') out.vencidos.push({ cod: e.codigo })
    else if (est === 'proximo') out.pendientes.push({ cod: e.codigo })
  }
  return out
}

function porPM({ equipos = [], pmCounts = {} }) {
  const out = { vencidos: [], pendientes: [] }
  for (const e of equipos) {
    if (e.horas_uso == null) continue
    const { horasRest } = calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, e.ultimo_pm_num ?? pmCounts[e.id] ?? 0, e.linea)
    if (horasRest <= 0) out.vencidos.push({ cod: e.codigo, det: `${Math.round(-horasRest)} h` })
    else if (horasRest <= PM_PENDIENTE_H) out.pendientes.push({ cod: e.codigo, det: `${Math.round(horasRest)} h` })
  }
  out.vencidos.sort((a, b) => parseInt(b.det) - parseInt(a.det))
  out.pendientes.sort((a, b) => parseInt(a.det) - parseInt(b.det))
  return out
}

function Chips({ items, cls }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i, k) => (
        <span key={k} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-mono font-semibold tabular-nums ${cls}`}>
          {i.cod}{i.det && <span className="font-normal opacity-80">· {i.det}</span>}
        </span>
      ))}
    </div>
  )
}

function Columna({ titulo, icon: Icon, to, vencidos, pendientes, lblV = 'Vencidos', lblP = 'Pendientes' }) {
  const ok = !vencidos.length && !pendientes.length
  return (
    <div className={`${SURFACE} p-4 flex flex-col gap-3 ${vencidos.length ? 'border-l-4 border-l-red-500' : pendientes.length ? 'border-l-4 border-l-amber-500' : ''}`}>
      <Link to={to} className="flex items-center justify-between gap-2 group">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Icon size={16} className="text-slate-500" aria-hidden /> {titulo}
        </span>
        <span className="flex items-center gap-1 text-xs tabular-nums">
          <span className="rounded-full bg-red-50 text-red-600 px-2 py-0.5 font-semibold">{vencidos.length}</span>
          <span className="rounded-full bg-amber-50 text-amber-600 px-2 py-0.5 font-semibold">{pendientes.length}</span>
          <ChevronRight size={14} className="text-slate-400 group-hover:text-slate-700 transition-colors" aria-hidden />
        </span>
      </Link>
      {ok ? (
        <p className="flex items-center gap-1.5 text-sm text-emerald-600"><CheckCircle2 size={14} aria-hidden /> Todo al día</p>
      ) : (
        <>
          {vencidos.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-red-600">{lblV}</p>
              <Chips items={vencidos} cls="bg-red-50 border-red-200 text-red-700" />
            </div>
          )}
          {pendientes.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">{lblP}</p>
              <Chips items={pendientes} cls="bg-amber-50 border-amber-200 text-amber-700" />
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function AlertasPanel() {
  const pm = porPM(usePlanPM())
  const rt = porIntervalo(useRevisionesTecnicas(), RT_INTERVALO)
  const co = porIntervalo(useMonoxido(), MONOXIDO_INTERVALO)
  const frD = useFrenosData()
  const fr = porIntervalo({ ...frD, equipos: frD.equipos.filter(e => e.linea !== 'amarilla') }, FRENOS_INTERVALO) // línea amarilla no tiene programa de frenos
  const { data: ordenes = [] } = useOrdenes()
  const ot = {
    vencidos: ordenes.filter(o => o.estado === 'abierta').map(o => ({ cod: o.equipo?.codigo ?? '—', det: o.numero })),
    pendientes: ordenes.filter(o => o.estado === 'en_proceso').map(o => ({ cod: o.equipo?.codigo ?? '—', det: o.numero })),
  }
  const totV = pm.vencidos.length + rt.vencidos.length + co.vencidos.length + fr.vencidos.length

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Vencido y pendiente</h2>
        <p className="text-xs text-slate-500">
          <span className="font-semibold text-red-600 tabular-nums">{totV}</span> vencidos ·
          PM pendiente = faltan ≤ {PM_PENDIENTE_H} h · RT/CO/Frenos pendiente = vence en ≤ 3 días
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        <Columna titulo="Preventivos PM" icon={CalendarClock} to="/mantenimiento" {...pm} />
        <Columna titulo="Revisión Técnica" icon={ShieldCheck} to="/revisiones-tecnicas" {...rt} />
        <Columna titulo="Monóxido CO" icon={Wind} to="/monoxido" {...co} />
        <Columna titulo="Frenos" icon={Gauge} to="/frenos" {...fr} />
        <Columna titulo="OT abiertas" icon={ClipboardList} to="/ordenes" {...ot} lblV="Sin iniciar" lblP="En proceso" />
      </div>
    </section>
  )
}
