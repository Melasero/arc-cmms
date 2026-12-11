import { useEffect, useState } from 'react'
import { BarChart, Bar, Cell, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { Download, TrendingUp, Activity, Clock, Gauge, BarChart3, Camera, Printer, NotebookPen } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { PeriodoSelect } from '../components/ui/PeriodoSelect'
import { useKpis, mesActual } from '../hooks/useKpis'
import { Card, CardHeader, KpiCard, EmptyState } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { TT, dmColor } from './Dashboard'
import { DigitalizarCuaderno } from '../components/reportes/DigitalizarCuaderno'
import { usePartesTurno } from '../hooks/usePartesTurno'

const ESTADO_LBL = { operativo: 'Operativo', fuera_servicio: 'Inoperativo', en_mantenimiento: 'En mantenimiento', stand_by: 'Stand-by' }
const fmt = (v) => (v == null ? '—' : v.toFixed(1))

function exportCSV(rows, mes) {
  const cols = ['Equipo', 'Estado', 'DM %', 'Horas op.', 'Horas parada', 'Fallas', 'Horas correctivo', 'MTBF h', 'MTTR h']
  const body = rows.map(r => [r.equipo, ESTADO_LBL[r.estado] ?? r.estado, r.dm_pct, r.horas_op, r.horas_inop, r.fallas, r.horas_corr, r.mtbf ?? '', r.mttr ?? ''].join(';'))
  const blob = new Blob(['﻿' + [cols.join(';'), ...body].join('\n')], { type: 'text/csv;charset=utf-8;' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
  a.download = `kpi_equipos_${mes}.csv`; a.click()
}

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const fmtF = (f) => f.split('-').reverse().join('/')

function imprimirParte(p) {
  const w = window.open('', '_blank')
  if (!w) return
  const filas = p.trabajos.map((t) => `<tr><td>${esc(t.equipo)}</td><td>${esc(t.sistema)}</td><td>${esc(t.descripcion)}${
    [t.posiciones?.length && `<br><small>Neumáticos pos. ${esc(t.posiciones.join(', '))}</small>`, t.frenos && '<br><small>Regulación de frenos</small>',
      t.canibalizadaDe && `<br><small>Pieza canibalizada de ${esc(t.canibalizadaDe)}</small>`].filter(Boolean).join('')}</td><td>${t.horas ?? ''}</td></tr>`).join('')
  const pend = p.pendientes.map((x) => `<li><b>${esc(x.equipo)}</b> — ${esc(x.descripcion)}</li>`).join('')
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Parte ${fmtF(p.fecha)} ${p.turno}</title>
<style>body{font:13px system-ui,sans-serif;margin:24px;color:#0f172a}table{border-collapse:collapse;width:100%}td,th{border:1px solid #cbd5e1;padding:6px;text-align:left;vertical-align:top}th{background:#f1f5f9}small{color:#475569}</style>
<h2>Parte de turno — ${fmtF(p.fecha)} · Turno ${p.turno === 'NOCHE' ? 'Noche' : 'Día'}</h2>
<h3>Trabajos realizados</h3><table><tr><th>Equipo</th><th>Sistema</th><th>Trabajo</th><th>Horas</th></tr>${filas || '<tr><td colspan="4">Sin trabajos</td></tr>'}</table>
<h3>Pendientes siguiente turno</h3>${pend ? `<ul>${pend}</ul>` : '<p>Sin pendientes</p>'}`)
  w.document.close(); w.focus(); w.print()
}

function PartesTurno() {
  const partes = usePartesTurno()
  if (partes.error) return null // tabla aún no creada: no ensuciar Reportes
  return (
    <Card>
      <CardHeader title="Partes de turno" subtitle="Digitalizados desde el cuaderno" />
      {!partes.data?.length
        ? <EmptyState icon={NotebookPen} title="Sin partes" text="Usa «Digitalizar Cuaderno» para registrar el primero." />
        : (
          <div className="divide-y divide-slate-100">
            {partes.data.map((p) => (
              <div key={p.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="font-semibold text-slate-800 tabular-nums w-24">{fmtF(p.fecha)}</span>
                <span className="text-slate-600 w-16">{p.turno === 'NOCHE' ? 'Noche' : 'Día'}</span>
                <span className="text-slate-500 tabular-nums flex-1">{p.trabajos.length} trabajos · {p.pendientes.length} pendientes</span>
                <Button size="sm" variant="secondary" onClick={() => imprimirParte(p)}><Printer size={14} /> Imprimir / PDF</Button>
              </div>
            ))}
          </div>
        )}
    </Card>
  )
}

export default function Reportes() {
  const [mes, setMes] = useState(mesActual())
  const [cuaderno, setCuaderno] = useState(false)
  const [aviso, setAviso] = useState(null)
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), 5000); return () => clearTimeout(t) }, [aviso])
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
            <Button variant="outline" size="sm" onClick={() => setCuaderno(true)}>
              <Camera size={15} aria-hidden /> Digitalizar Cuaderno
            </Button>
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

      <PartesTurno />

      <DigitalizarCuaderno open={cuaderno} onClose={() => setCuaderno(false)} onGuardado={setAviso} />
      {aviso && (
        <div role="status" className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white text-sm rounded-xl px-4 py-3 shadow-lg max-w-sm">{aviso}</div>
      )}
    </div>
  )
}
