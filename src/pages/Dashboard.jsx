import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, AlertTriangle, LayoutDashboard, ScanLine, Clock, TrendingUp, Wrench, AlertCircle, OctagonX, ClipboardList, CheckCircle2, BarChart3 } from 'lucide-react'
import {
  BarChart, Bar, LineChart, Line, CartesianGrid,
  XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, ReferenceLine,
} from 'recharts'
import { PageHeader } from '../components/layout/PageHeader'
import { AlertasPanel } from '../components/dashboard/AlertasPanel'
import { Card, CardHeader, KpiCard, EmptyState, SURFACE } from '../components/ui/Card'
import { PeriodoSelect } from '../components/ui/PeriodoSelect'
import { useKpis, mesActual } from '../hooks/useKpis'
import Disponibilidad, { DmOpsUltimoDia } from './Disponibilidad'
import Reportes from './Reportes'

export const TT = {
  contentStyle: { background: '#0f172a', border: 'none', borderRadius: 8, color: '#fff', fontSize: 12 },
  itemStyle: { color: '#fff' },
  labelStyle: { color: '#94a3b8' },
  cursor: { fill: '#f1f5f9' },
}

export const dmColor = (v, meta) => (v >= meta ? '#059669' : v >= meta - 5 ? '#d97706' : '#dc2626')
const fmtH = (v) => (v == null ? '—' : v.toFixed(1))
const fmtFecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' }) : '—')

function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded bg-slate-200 ${className}`} />
}

export function Panel({ title, hint, children, className = '' }) {
  return (
    <Card className={className}>
      {title && <CardHeader title={title} subtitle={hint} />}
      {children}
    </Card>
  )
}

function GaugeDM({ value, meta, isLoading }) {
  const cumple = value >= meta
  const color = dmColor(value, meta)
  const r = 54, cx = 70, cy = 70
  const circ = 2 * Math.PI * r
  const pct  = Math.min(1, Math.max(0, value / 100))
  const dash = pct * circ * 0.75
  const gap  = circ - dash

  return (
    <div className="flex flex-col items-center justify-center gap-2">
      {isLoading ? <Skeleton className="w-36 h-36 rounded-full" /> : (
        <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label={`DM global ${value.toFixed(1)}%, meta ${meta}%`}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e2e8f0" strokeWidth="10"
            strokeDasharray={`${circ * 0.75} ${circ}`} strokeDashoffset={-circ * 0.125} strokeLinecap="round" />
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth="10"
            strokeDasharray={`${dash} ${gap + circ * 0.25}`} strokeDashoffset={-circ * 0.125} strokeLinecap="round"
            style={{ transition: 'stroke-dasharray 1s ease' }} />
          <text x={cx} y={cy - 6} textAnchor="middle" fill={color}
            fontSize="22" fontWeight="700" fontFamily="JetBrains Mono, monospace">{value.toFixed(1)}%</text>
          <text x={cx} y={cy + 12} textAnchor="middle" fill="#64748b" fontSize="10">DM Flota</text>
          <text x={cx} y={cy + 26} textAnchor="middle" fill={cumple ? '#059669' : '#dc2626'} fontSize="9">
            Meta {meta}% {cumple ? '✓' : '✗'}
          </text>
        </svg>
      )}
    </div>
  )
}

const TIPO_CLS = {
  correctivo: 'bg-orange-100 text-orange-700 border-orange-200',
  emergencia: 'bg-red-100 text-red-700 border-red-200',
  preventivo: 'bg-violet-100 text-violet-700 border-violet-200',
  inspeccion: 'bg-cyan-100 text-cyan-700 border-cyan-200',
}
export function TipoBadge({ tipo }) {
  return (
    <span className={`inline-flex px-1.5 py-0.5 rounded text-[12px] font-medium border uppercase ${TIPO_CLS[tipo] ?? 'bg-slate-100 text-slate-500 border-slate-200'}`}>
      {tipo === 'inspeccion' ? 'inspección' : tipo}
    </span>
  )
}

export { KpiCard }

const PAGINA = 'p-4 md:p-6 bg-slate-50 min-h-screen space-y-6'

export default function Dashboard() {
  const [vista, setVista] = useState('resumen')
  const tabs = (
    <div className="flex flex-wrap gap-2">
      {[['resumen', 'Resumen', LayoutDashboard], ['disponibilidad', 'Disponibilidad Ops', ScanLine], ['reportes', 'Reportes', BarChart3]].map(([v, l, Icon]) => (
        <button key={v} onClick={() => setVista(v)}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer transition-colors ${vista === v ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
          <Icon size={15} aria-hidden /> {l}
        </button>
      ))}
    </div>
  )
  if (vista === 'resumen') return <Resumen tabs={tabs} />
  if (vista === 'reportes') return <Reportes tabs={tabs} />
  return (
    <div className={PAGINA}>
      <PageHeader title="Dashboard Ejecutivo" subtitle="Conciliación del reporte diario de Operaciones vs OTs del CMMS" />
      {tabs}
      <Disponibilidad embebido />
    </div>
  )
}

function Resumen({ tabs }) {
  const [mes, setMes] = useState(mesActual())
  const { globales: g, equipos, intervenciones, tendencia, backlog, inoperativos, periodo, meses, isLoading, error } = useKpis(mes)
  const metaDm = g.dm_meta ?? 88
  const dm = g.dm_global ?? 0

  return (
    <div className={PAGINA}>
      <PageHeader
        title="Dashboard Ejecutivo"
        subtitle={periodo.ini ? `Período ${fmtFecha(periodo.ini)} → ${fmtFecha(periodo.fin)} · ${periodo.horas} h calendario por equipo` : 'Cargando datos…'}
        action={<PeriodoSelect value={mes} onChange={setMes} meses={meses} />}
      />
      {tabs}

      {error && (
        <div className="flex items-center gap-2 text-red-700 text-sm bg-red-50 border border-red-200 rounded-lg p-3">
          <AlertCircle size={16} aria-hidden /> Error al cargar datos: {error.message}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-6 gap-6">
        <div className={`${SURFACE} col-span-2 flex items-center justify-center py-4`}>
          <GaugeDM value={dm} meta={metaDm} isLoading={isLoading} />
        </div>
        <KpiCard icon={TrendingUp} label="MTBF" value={isLoading ? '…' : `${fmtH(g.mtbf_global)} h`}
          sub="Horas operativas / fallas" tone="sky" />
        <KpiCard icon={Clock} label="MTTR" value={isLoading ? '…' : `${fmtH(g.mttr_global)} h`}
          sub={`${g.total_fallas ?? 0} fallas en el período`} tone="amber" />
        <KpiCard icon={Activity} label="Equipos operativos" value={isLoading ? '…' : `${g.operativos ?? 0}/${g.total_equipos ?? 0}`}
          sub={`${g.disponibilidad_flota ?? 0}% de la flota hoy`} tone={g.fuera_servicio ? 'red' : 'emerald'} />
        <KpiCard icon={AlertTriangle} label="Backlog" value={isLoading ? '…' : (g.backlog ?? 0)}
          sub={`${g.intervenciones ?? 0} intervenciones en el período`} tone="violet" />
      </div>

      <DmOpsUltimoDia />

      {/* Inoperativos */}
      {inoperativos.length > 0 && (
        <section className="bg-red-50 border border-red-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-red-700 mb-3 flex items-center gap-1.5">
            <OctagonX size={13} aria-hidden /> {inoperativos.length} equipos inoperativos — cuentan como parada en la DM
          </h2>
          <div className="flex flex-wrap gap-2">
            {inoperativos.map(e => (
              <div key={e.equipo} className="bg-white border border-red-200 rounded-lg px-3 py-2">
                <p className="text-sm font-mono text-red-700 font-semibold">{e.equipo}</p>
                <p className="text-xs text-slate-500">
                  {e.nombre.replace(` ${e.equipo}`, '')} · {e.desde ? `desde ${new Date(e.desde).toLocaleDateString('es-PE')} (${e.dias} d)` : 'sin fecha'}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <AlertasPanel />

      {/* Tendencias */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel title="DM diaria de flota" hint="% disponibilidad mecánica" className="xl:col-span-2">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={tendencia} margin={{ top: 4, right: 40, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="dia" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis domain={[(min) => Math.max(0, Math.floor(Math.min(min, metaDm) / 10) * 10), 100]}
                tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <ReferenceLine y={metaDm} stroke="#d97706" strokeDasharray="4 4"
                label={{ value: `Meta ${metaDm}%`, fill: '#d97706', fontSize: 9, position: 'right' }} />
              <Tooltip {...TT} formatter={(v) => [`${v}%`, 'DM']} labelFormatter={(d) => `Día ${d}`} />
              <Line type="monotone" dataKey="dm_pct" stroke="#0891b2" strokeWidth={2}
                dot={{ fill: '#0891b2', r: 2 }} activeDot={{ r: 5, fill: '#0891b2' }} />
            </LineChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Intervenciones por día">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={tendencia} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="dia" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip {...TT} labelFormatter={(d) => `Día ${d}`} />
              <Bar dataKey="correctivo" name="Correctivo" stackId="a" fill="#f7931e" />
              <Bar dataKey="preventivo" name="Preventivo" stackId="a" fill="#7c3aed" />
              <Bar dataKey="inspeccion" name="Inspección" stackId="a" fill="#0891b2" radius={[6, 6, 0, 0]} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: '#64748b' }} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      {/* DM por equipo + intervenciones + backlog */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel title="DM por equipo" hint="peor primero">
          <div className="max-h-80 overflow-y-auto pr-1">
            {isLoading
              ? [...Array(6)].map((_, i) => <Skeleton key={i} className="h-7 w-full mb-2" />)
              : equipos.map(eq => {
                const color = dmColor(eq.dm_pct, metaDm)
                const inop = eq.estado !== 'operativo' && eq.estado !== 'stand_by'
                return (
                  <div key={eq.equipo} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 transition-all duration-150"
                    title={`${eq.horas_inop} h parado · ${eq.fallas} fallas`}>
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${inop ? 'bg-red-500' : 'bg-emerald-500'}`}
                      aria-label={inop ? 'inoperativo' : 'operativo'} />
                    <span className="text-xs font-mono text-slate-700 w-16 shrink-0">{eq.equipo}</span>
                    <div className="flex-1 bg-slate-100 rounded h-2">
                      <div className="h-2 rounded" style={{ width: `${eq.dm_pct}%`, background: color }} />
                    </div>
                    <span className="text-xs font-mono tabular-nums w-12 text-right font-semibold" style={{ color }}>{eq.dm_pct.toFixed(1)}%</span>
                  </div>
                )
              })}
          </div>
        </Panel>

        <Panel title="Últimas intervenciones" className="overflow-hidden">
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200">
                  <th className="pb-2 text-left font-medium">Fecha</th>
                  <th className="pb-2 text-left font-medium">Equipo</th>
                  <th className="pb-2 text-left font-medium">Tipo</th>
                  <th className="pb-2 text-left font-medium">Sistema</th>
                  <th className="pb-2 text-right font-medium">Hrs</th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? [...Array(6)].map((_, i) => <tr key={i}><td colSpan={5}><Skeleton className="h-7 w-full my-1" /></td></tr>)
                  : intervenciones.length === 0
                    ? <tr><td colSpan={5}><EmptyState icon={ClipboardList} title="Sin intervenciones" text="No hay intervenciones registradas en el período." /></td></tr>
                    : intervenciones.map(iv => (
                      <tr key={iv.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50 transition-all duration-150" title={iv.titulo}>
                        <td className="py-1.5 text-slate-500 font-mono tabular-nums">{fmtFecha(iv.fecha)}</td>
                        <td className="py-1.5 font-mono font-semibold text-sky-700">{iv.equipo}</td>
                        <td className="py-1.5"><TipoBadge tipo={iv.tipo} /></td>
                        <td className="py-1.5 text-slate-500 max-w-[110px] truncate">{iv.sistema ?? '—'}</td>
                        <td className="py-1.5 text-right text-slate-700 font-mono tabular-nums">{fmtH(iv.horas)}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Card>
          <CardHeader title={`Backlog — ${backlog.length} OTs sin cerrar`} subtitle="Órdenes pendientes de cierre" />
          <div className="space-y-1 overflow-y-auto max-h-80">
            {isLoading
              ? [...Array(4)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)
              : backlog.length === 0
                ? (
                  <EmptyState icon={CheckCircle2} title="Sin OTs pendientes" text="No hay órdenes de trabajo abiertas."
                    action={<Link to="/ordenes" className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all duration-150">Crear OT</Link>} />
                )
                : backlog.slice(0, 20).map(item => (
                  <div key={item.id} className="flex items-start gap-2 p-2 rounded-lg hover:bg-slate-50 transition-all duration-150">
                    <Wrench size={14} className="text-orange-500 shrink-0 mt-0.5" aria-hidden />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-sky-700">{item.equipo}</span>
                        <TipoBadge tipo={item.tipo} />
                        <span className="text-xs text-slate-500 tabular-nums">{fmtFecha(item.fecha)}</span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">{item.titulo || item.sistema || '—'}</p>
                    </div>
                  </div>
                ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
