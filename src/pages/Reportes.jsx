import { useState } from 'react'
import { BarChart, Bar, Cell, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { Download, TrendingUp, Activity, Clock, Gauge, BarChart3 } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { PeriodoSelect } from '../components/ui/PeriodoSelect'
import { useKpis, mesActual } from '../hooks/useKpis'
import { Card, CardHeader, KpiCard, EmptyState } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { TT, dmColor } from './Dashboard'

const ESTADO_LBL = { operativo: 'Operativo', fuera_servicio: 'Inoperativo', en_mantenimiento: 'En mantenimiento', stand_by: 'Stand-by' }
const fmt = (v) => (v == null ? '—' : v.toFixed(1))

function exportCSV(rows, mes) {
  const cols = ['Equipo', 'Estado', 'DM %', 'Horas op.', 'Horas parada', 'Fallas', 'Horas correctivo', 'MTBF h', 'MTTR h']
  const body = rows.map(r => [r.equipo, ESTADO_LBL[r.estado] ?? r.estado, r.dm_pct, r.horas_op, r.horas_inop, r.fallas, r.horas_corr, r.mtbf ?? '', r.mttr ?? ''].join(';'))
  const blob = new Blob(['﻿' + [cols.join(';'), ...body].join('\n')], { type: 'text/csv;charset=utf-8;' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
  a.download = `kpi_equipos_${mes}.csv`; a.click()
}

export default function Reportes() {
  const [mes, setMes] = useState(mesActual())
  const { globales: g, equipos, sistemas, periodo, meses, isLoading } = useKpis(mes)
  const meta = g.dm_meta ?? 88
  const porCodigo = [...equipos].sort((a, b) => a.equipo.localeCompare(b.equipo))

  return (
    <div className="p-4 md:p-6 bg-slate-50 min-h-screen space-y-6">
      <PageHeader title="Reportes e Indicadores"
        subtitle={periodo.ini ? `DM, MTBF y MTTR por equipo · ${periodo.horas} h calendario` : 'Cargando…'}
        action={
          <div className="flex gap-2">
            <PeriodoSelect value={mes} onChange={setMes} meses={meses} />
            <Button variant="outline" size="sm" onClick={() => exportCSV(porCodigo, mes)}>
              <Download size={15} aria-hidden /> CSV
            </Button>
          </div>
        } />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        <KpiCard icon={Gauge} label="DM flota" value={isLoading ? '…' : `${fmt(g.dm_global)} %`} sub={`${g.cumplen_meta ?? 0}/${g.total_equipos ?? 0} equipos cumplen ${meta}%`}
          tone={g.dm_global >= meta ? 'emerald' : 'red'} />
        <KpiCard icon={TrendingUp} label="MTBF" value={isLoading ? '…' : `${fmt(g.mtbf_global)} h`} sub="Horas operativas / fallas" tone="sky" />
        <KpiCard icon={Clock} label="MTTR" value={isLoading ? '…' : `${fmt(g.mttr_global)} h`} sub="Horas correctivo / fallas" tone="amber" />
        <KpiCard icon={Activity} label="Fallas" value={isLoading ? '…' : (g.total_fallas ?? 0)} sub={`${fmt(g.horas_inop)} h de parada total`} tone="violet" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="DM por equipo" subtitle={`Meta ${meta}%`} />
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={porCodigo} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="equipo" tick={{ fill: '#64748b', fontSize: 9 }} axisLine={false} tickLine={false} interval={0} angle={-45} textAnchor="end" height={50} />
              <YAxis domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <ReferenceLine y={meta} stroke="#d97706" strokeDasharray="4 4" />
              <Tooltip {...TT} formatter={(v) => [`${v}%`, 'DM']} />
              <Bar dataKey="dm_pct" radius={[6, 6, 0, 0]}>
                {porCodigo.map(e => <Cell key={e.equipo} fill={dmColor(e.dm_pct, meta)} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card>
          <CardHeader title="Fallas por sistema" subtitle="Pareto del período" />
          {sistemas.length === 0
            ? <EmptyState icon={BarChart3} title="Sin fallas" text="No hay fallas registradas en el período." />
            : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={sistemas} layout="vertical" margin={{ top: 0, right: 16, left: 40, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="sistema" width={110} tick={{ fill: '#64748b', fontSize: 9 }} axisLine={false} tickLine={false} />
                  <Tooltip {...TT} formatter={(v, k) => [v, k === 'fallas' ? 'Fallas' : 'Horas']} />
                  <Bar dataKey="fallas" fill="#f7931e" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Indicadores por equipo" subtitle="DM, horas, fallas, MTBF y MTTR" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                {['Equipo', 'Estado', 'DM %', 'H. op.', 'H. parada', 'Fallas', 'MTBF h', 'MTTR h'].map(h =>
                  <th key={h} className="pb-2 pr-4 font-medium whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums text-xs">
              {porCodigo.map(r => (
                <tr key={r.equipo} className="hover:bg-slate-50 transition-all duration-150">
                  <td className="py-2 pr-4 text-sky-700 font-semibold">{r.equipo}<span className="text-slate-500 font-sans ml-2">{r.tipo}</span></td>
                  <td className={`py-2 pr-4 font-sans ${r.estado === 'operativo' ? 'text-emerald-600' : 'text-red-600'}`}>{ESTADO_LBL[r.estado] ?? r.estado}</td>
                  <td className="py-2 pr-4 font-semibold" style={{ color: dmColor(r.dm_pct, meta) }}>{r.dm_pct.toFixed(1)}</td>
                  <td className="py-2 pr-4 text-slate-700">{fmt(r.horas_op)}</td>
                  <td className="py-2 pr-4 text-slate-700">{fmt(r.horas_inop)}</td>
                  <td className="py-2 pr-4 text-slate-700">{r.fallas}</td>
                  <td className="py-2 pr-4 text-slate-700">{fmt(r.mtbf)}</td>
                  <td className="py-2 pr-4 text-slate-700">{fmt(r.mttr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          DM = (horas calendario − horas de parada) / horas calendario. Parada = toda intervención (correctivo, preventivo, inspección) + tiempo inoperativo.
          Falla = correctivo o emergencia. MTBF = horas operativas / fallas. MTTR = horas de correctivo / fallas.
        </p>
      </Card>
    </div>
  )
}
