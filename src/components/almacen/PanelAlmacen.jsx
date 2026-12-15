import { AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { PackagePlus, PackageMinus, Undo2, AlertTriangle, XCircle, CheckCircle2 } from 'lucide-react'
import { useIngresos, useSalidas } from '../../hooks/useRepuestos'
import { SURFACE, CardHeader } from '../ui/Card'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const dia = (d) => d.toLocaleDateString('en-CA') // yyyy-mm-dd en hora local
const unidSalida = (s) => s.items.reduce((a, i) => a + (Number(i.despachado) || 0) - (Number(i.devuelto) || 0), 0)
const ALERTAS_MAX = 8

// Movimientos de los últimos 7 días + alertas de stock bajo + actividad reciente
export function PanelAlmacen({ items, onVerBajos }) {
  const { data: ingresos = [] } = useIngresos()
  const { data: salidas = [] } = useSalidas()

  const dias = Array.from({ length: 7 }, (_, k) => { const d = new Date(); d.setDate(d.getDate() - 6 + k); return d })
  const serie = dias.map(d => ({ key: dia(d), label: d.toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit' }), ingresos: 0, salidas: 0 }))
  const porDia = Object.fromEntries(serie.map(s => [s.key, s]))
  for (const g of ingresos) { const s = porDia[g.fecha ?? g.created_at?.slice(0, 10)]; if (s) s.ingresos += g.items.reduce((a, i) => a + (Number(i.cantidad) || 0), 0) }
  for (const v of salidas) { const s = !v.anulado && porDia[v.fecha ?? v.created_at?.slice(0, 10)]; if (s) s.salidas += unidSalida(v) }
  const totIn = serie.reduce((a, s) => a + s.ingresos, 0), totOut = serie.reduce((a, s) => a + s.salidas, 0)

  const conMin = items.filter(f => f.minimo > 0)
  const bajos = conMin.filter(f => f.stock <= f.minimo).sort((a, b) => a.stock / a.minimo - b.stock / b.minimo)

  const actividad = [
    ...ingresos.map(g => ({ id: `i${g.id}`, t: g.created_at, tipo: 'ingreso', titulo: `Guía ${g.guia}`, detalle: `${g.items.length} ítems · +${nf(g.items.reduce((a, i) => a + (Number(i.cantidad) || 0), 0))} unid.` })),
    ...salidas.map(s => ({ id: `s${s.id}`, t: s.created_at, tipo: s.anulado ? 'anulado' : 'salida', titulo: `Vale ${s.vale}`, detalle: `${[...new Set(s.items.map(i => i.equipo).filter(Boolean))].join(', ') || 'Sin equipo'} · −${nf(unidSalida(s))} unid.` })),
  ].sort((a, b) => (b.t ?? '').localeCompare(a.t ?? '')).slice(0, 8)

  return (
    <div className="flex flex-col gap-4">
      <section className={`${SURFACE} p-5`}>
        <CardHeader title="Movimientos de stock (7 días)" subtitle="Unidades que entraron por guías y salieron por vales"
          action={<div className="flex gap-4 text-xs tabular-nums">
            <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-emerald-600" aria-hidden />Ingresos <b className="text-slate-900">{nf(totIn)}</b></span>
            <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-amber-600" aria-hidden />Salidas <b className="text-slate-900">{nf(totOut)}</b></span>
          </div>} />
        <div className="h-56" role="img" aria-label={`Últimos 7 días: ${nf(totIn)} unidades ingresadas y ${nf(totOut)} despachadas`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={serie} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#059669" stopOpacity={0.25} /><stop offset="100%" stopColor="#059669" stopOpacity={0} /></linearGradient>
                <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#d97706" stopOpacity={0.2} /><stop offset="100%" stopColor="#d97706" stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip content={<Globo />} cursor={{ stroke: '#cbd5e1' }} />
              <Area type="monotone" dataKey="ingresos" name="Ingresos" stroke="#059669" strokeWidth={2} fill="url(#gIn)" dot={{ r: 3, fill: '#059669' }} activeDot={{ r: 5 }} />
              <Area type="monotone" dataKey="salidas" name="Salidas" stroke="#d97706" strokeWidth={2} strokeDasharray="5 4" fill="url(#gOut)" dot={{ r: 3, fill: '#d97706' }} activeDot={{ r: 5 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${SURFACE} p-5`}>
          <CardHeader title="Alertas de stock bajo" subtitle="Repuestos en o por debajo de su stock mínimo"
            action={bajos.length > ALERTAS_MAX && <button type="button" onClick={onVerBajos} className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer">Ver los {nf(bajos.length)}</button>} />
          {!conMin.length ? <p className="text-sm text-slate-500 py-6 text-center">Aún no hay mínimos definidos. Ponlos con el lápiz en la columna <b>Mínimo</b> de la tabla.</p>
            : !bajos.length ? <p className="flex items-center justify-center gap-2 text-sm text-emerald-700 py-6"><CheckCircle2 size={16} aria-hidden />Todo está por encima del mínimo</p>
            : <ul className="divide-y divide-slate-100">
              {bajos.slice(0, ALERTAS_MAX).map(f => {
                const sin = f.stock <= 0
                return (
                  <li key={f.key} className="py-2.5 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-xs text-slate-900 shrink-0">{f.codigo}</span>
                        <span className="text-sm text-slate-700 truncate">{f.descripcion}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={f.minimo} aria-valuenow={f.stock} aria-label={`Stock de ${f.codigo}`}>
                          <div className={`h-full rounded-full ${sin ? 'bg-red-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(100, (f.stock / f.minimo) * 100)}%` }} />
                        </div>
                        <span className="text-xs tabular-nums text-slate-600 shrink-0">{nf(f.stock)} / {nf(f.minimo)}</span>
                      </div>
                    </div>
                    {sin
                      ? <span className="inline-flex items-center gap-1 rounded-full bg-red-50 text-red-700 text-xs font-medium px-2 py-0.5 shrink-0"><XCircle size={12} aria-hidden />Sin stock</span>
                      : <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 text-xs font-medium px-2 py-0.5 shrink-0"><AlertTriangle size={12} aria-hidden />Bajo mínimo</span>}
                  </li>
                )
              })}
            </ul>}
        </section>

        <section className={`${SURFACE} p-5`}>
          <CardHeader title="Actividad reciente" subtitle="Últimas guías de ingreso y vales de salida" />
          {!actividad.length ? <p className="text-sm text-slate-500 py-6 text-center">Aún no hay movimientos.</p> : (
            <ol className="relative ml-3 border-l border-slate-200">
              {actividad.map(a => {
                const { Icon, cls, txt } = TIPOS[a.tipo]
                return (
                  <li key={a.id} className="relative pl-6 pb-3 last:pb-0">
                    <span className={`absolute -left-3 top-0 w-6 h-6 rounded-full ring-4 ring-white flex items-center justify-center ${cls}`} aria-hidden><Icon size={12} /></span>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className={`text-sm font-medium text-slate-800 ${a.tipo === 'anulado' ? 'line-through text-slate-500' : ''}`}>
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 mr-1.5">{txt}</span>{a.titulo}
                      </p>
                      <time className="text-xs tabular-nums text-slate-500 shrink-0" dateTime={a.t}>{a.t ? new Date(a.t).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</time>
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums truncate">{a.detalle}</p>
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}

const TIPOS = {
  ingreso: { Icon: PackagePlus, cls: 'bg-emerald-100 text-emerald-700', txt: 'Ingreso' },
  salida: { Icon: PackageMinus, cls: 'bg-amber-100 text-amber-700', txt: 'Salida' },
  anulado: { Icon: Undo2, cls: 'bg-slate-100 text-slate-500', txt: 'Anulado' },
}

function Globo({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-md text-xs tabular-nums">
      <p className="font-semibold text-slate-800 mb-1 capitalize">{label}</p>
      {payload.map(p => (
        <p key={p.dataKey} className="flex items-center gap-2 text-slate-600">
          <span className="w-2 h-2 rounded-full" style={{ background: p.stroke }} aria-hidden />{p.name}: <b className="text-slate-900">{nf(p.value)}</b> unid.
        </p>
      ))}
    </div>
  )
}
