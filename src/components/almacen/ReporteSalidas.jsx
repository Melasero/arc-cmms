import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Package, PackageMinus, Truck, ClipboardList } from 'lucide-react'
import { BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { SURFACE, KpiCard } from '../ui/Card'
import { useSalidas } from '../../hooks/useRepuestos'
import { rangoPeriodo, resumenSalidas, isoDia } from '../../lib/salidas'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const fmt = (d) => d.split('-').reverse().join('/')
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const TH = 'px-2 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'
const TIPOS = [['semana', 'Semanal'], ['mes', 'Mensual'], ['fechas', 'Por fechas']]
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

// Dashboard de salidas: qué repuestos salieron más en una semana, un mes o un rango de fechas
export function ReporteSalidas({ open, onClose }) {
  const { data = [], isLoading } = useSalidas()
  const [tipo, setTipo] = useState('semana')
  const [rango, setRango] = useState(() => rangoPeriodo('semana', isoDia(new Date())))
  const { desde, hasta } = rango
  const r = useMemo(() => resumenSalidas(data, desde, hasta), [data, desde, hasta])

  const elegirTipo = (t) => { setTipo(t); if (t !== 'fechas') setRango(rangoPeriodo(t, desde)) }
  const mover = (n) => setRango(rangoPeriodo(tipo, desde, n))
  const setFecha = (k) => (e) => { if (e.target.value) { setTipo('fechas'); setRango((x) => ({ ...x, [k]: e.target.value })) } }
  const titulo = tipo === 'mes'
    ? `${MESES[Number(desde.slice(5, 7)) - 1]} ${desde.slice(0, 4)}`
    : `${tipo === 'semana' ? 'Semana del' : 'Del'} ${fmt(desde)} al ${fmt(hasta)}`
  const top = r.ranking.filter((g) => g.cantidad > 0).slice(0, 10)

  const exportarExcel = async () => {
    const { default: writeExcelFile } = await import('write-excel-file/browser')
    const B = (value) => ({ value, fontWeight: 'bold' })
    await writeExcelFile([
      {
        sheet: 'Más salidos',
        data: [
          [B(`Salidas de almacén — ${titulo}`)],
          ['#', 'Código', 'Descripción', 'Cantidad', 'U.M.', 'Vales', 'Equipos'].map(B),
          ...r.ranking.map((g, i) => [i + 1, g.codigo, g.descripcion, g.cantidad, g.um, g.vales, g.equipos.join(', ')]),
        ],
        columns: [{ width: 5 }, { width: 16 }, { width: 45 }, { width: 10 }, { width: 7 }, { width: 7 }, { width: 40 }],
      },
      {
        sheet: 'Detalle',
        data: [
          ['Fecha', 'Vale', 'Código', 'Descripción', 'Despachado', 'Devuelto', 'U.M.', 'Equipo', 'Mecánico'].map(B),
          ...r.lineas.map((l) => [fmt(l.fecha), String(l.vale ?? ''), l.codigo ?? '', l.descripcion ?? '', Number(l.despachado) || 0, Number(l.devuelto) || 0, l.um ?? '', l.equipo ?? '', l.mecanico ?? '']),
        ],
        columns: [{ width: 11 }, { width: 10 }, { width: 16 }, { width: 45 }, { width: 11 }, { width: 9 }, { width: 7 }, { width: 12 }, { width: 22 }],
      },
    ]).toFile(`salidas_${desde}_${hasta}.xlsx`)
  }

  // PDF: ventana de impresión (Guardar como PDF), igual que el formato de Backlogs
  const exportarPdf = () => {
    const max = top[0]?.cantidad || 1
    const fila = (c) => `<tr>${c.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Salidas ${fmt(desde)} - ${fmt(hasta)}</title><style>
      body{font-family:Arial,sans-serif;margin:20px;font-size:11px;color:#0f172a}h2{margin:0}.sub{color:#64748b;margin:2px 0 14px}
      .kpis{display:flex;gap:10px;margin-bottom:14px}.kpi{flex:1;border:1px solid #cbd5e1;border-radius:6px;padding:8px}
      .kpi b{display:block;font-size:20px}.kpi span{color:#64748b;font-size:10px;text-transform:uppercase}
      h3{font-size:12px;margin:16px 0 6px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:3px 5px;text-align:left}
      th{background:#f1f5f9;font-size:10px}.bar{display:flex;align-items:center;gap:6px;margin:3px 0}.bar i{display:block;height:12px;background:#059669;border-radius:2px}
      .bar span{width:230px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}@media print{body{margin:10px}}
    </style></head><body>
      <h2>Reporte de salidas de almacén</h2><div class="sub">ANDAYCHAGUA · ${esc(titulo)}</div>
      <div class="kpis">
        <div class="kpi"><span>Vales</span><b>${nf(r.vales)}</b></div><div class="kpi"><span>Unidades entregadas</span><b>${nf(r.unidades)}</b></div>
        <div class="kpi"><span>Repuestos distintos</span><b>${nf(r.ranking.length)}</b></div><div class="kpi"><span>Equipos atendidos</span><b>${nf(r.equipos)}</b></div>
      </div>
      <h3>Top 10 repuestos más salidos</h3>
      ${top.map((g) => `<div class="bar"><span>${esc(g.descripcion)}</span><i style="width:${Math.round((g.cantidad / max) * 300)}px"></i>${nf(g.cantidad)} ${esc(g.um)}</div>`).join('') || '<p>Sin salidas en este periodo.</p>'}
      <h3>Repuestos que salieron</h3>
      <table><thead><tr><th>#</th><th>Código</th><th>Descripción</th><th>Cant.</th><th>U.M.</th><th>Vales</th><th>Equipos</th></tr></thead>
      <tbody>${r.ranking.map((g, i) => fila([i + 1, g.codigo, g.descripcion, nf(g.cantidad), g.um, g.vales, g.equipos.join(', ')])).join('')}</tbody></table>
      <h3>Detalle por vale</h3>
      <table><thead><tr><th>Fecha</th><th>Vale</th><th>Código</th><th>Descripción</th><th>Desp.</th><th>Dev.</th><th>Equipo</th><th>Mecánico</th></tr></thead>
      <tbody>${r.lineas.map((l) => fila([fmt(l.fecha), l.vale, l.codigo, l.descripcion, nf(l.despachado), l.devuelto ? nf(l.devuelto) : '', l.equipo, l.mecanico])).join('')}</tbody></table>
      <script>window.onload = () => window.print()</script></body></html>`
    const w = window.open('', '_blank', 'width=1000,height=750')
    if (!w) return alert('El navegador bloqueó la ventana del PDF: permite ventanas emergentes para esta página.')
    w.document.write(html)
    w.document.close()
  }

  return (
    <Modal open={open} onClose={onClose} title="Reporte de salidas" size="xl">
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50" role="group" aria-label="Periodo">
          {TIPOS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => elegirTipo(k)} aria-pressed={tipo === k}
              className={`px-3 py-1.5 text-sm rounded-md cursor-pointer ${tipo === k ? 'bg-white shadow-sm font-medium text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>{l}</button>
          ))}
        </div>
        {tipo !== 'fechas' && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => mover(-1)} title="Periodo anterior"><ChevronLeft size={16} aria-label="Anterior" /></Button>
            <span className="text-sm font-medium text-slate-700 min-w-44 text-center first-letter:uppercase">{titulo}</span>
            <Button variant="ghost" size="sm" onClick={() => mover(1)} title="Periodo siguiente"><ChevronRight size={16} aria-label="Siguiente" /></Button>
          </div>
        )}
        <Input label="Desde" type="date" value={desde} onChange={setFecha('desde')} />
        <Input label="Hasta" type="date" value={hasta} onChange={setFecha('hasta')} />
        <div className="flex gap-2 ml-auto">
          <Button variant="outline" onClick={exportarExcel} disabled={!r.lineas.length}><FileSpreadsheet size={16} />Excel</Button>
          <Button variant="outline" onClick={exportarPdf} disabled={!r.lineas.length}><FileText size={16} />PDF</Button>
        </div>
      </div>
      {desde > hasta && <p className="text-sm text-amber-700 mb-3">La fecha "Desde" es posterior a "Hasta".</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <KpiCard icon={ClipboardList} label="Vales" value={nf(r.vales)} tone="sky" />
        <KpiCard icon={PackageMinus} label="Unidades entregadas" value={nf(r.unidades)} tone="emerald" />
        <KpiCard icon={Package} label="Repuestos distintos" value={nf(r.ranking.length)} tone="violet" />
        <KpiCard icon={Truck} label="Equipos atendidos" value={nf(r.equipos)} tone="amber" />
      </div>

      {isLoading ? <p className="text-sm text-slate-500 py-10 text-center">Cargando salidas…</p>
        : !r.lineas.length ? <p className="text-sm text-slate-500 py-10 text-center">Sin salidas registradas en este periodo.</p>
        : (
          <div className="grid lg:grid-cols-2 gap-4">
            <div className={`${SURFACE} p-4`}>
              <h3 className="text-sm font-semibold text-slate-800 mb-2">Top 10 repuestos más salidos</h3>
              <ResponsiveContainer width="100%" height={top.length * 30 + 20}>
                <BarChart data={top} layout="vertical" margin={{ top: 0, right: 24, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="descripcion" width={170} tick={{ fill: '#475569', fontSize: 10 }} axisLine={false} tickLine={false}
                    tickFormatter={(v) => (v.length > 26 ? v.slice(0, 25) + '…' : v)} />
                  <Tooltip formatter={(v, _n, p) => [`${nf(v)} ${p.payload.um}`, 'Salieron']} />
                  <Bar dataKey="cantidad" fill="#059669" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className={`${SURFACE} overflow-auto max-h-[420px]`}>
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-slate-50 sticky top-0"><tr>
                  <th className={TH}>#</th><th className={TH}>Repuesto</th><th className={`${TH} text-right`}>Cant.</th><th className={`${TH} text-right`}>Vales</th><th className={TH}>Equipos</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {r.ranking.map((g, i) => (
                    <tr key={g.codigo + g.descripcion}>
                      <td className="p-2 text-slate-400">{i + 1}</td>
                      <td className="p-2"><span className="font-mono text-slate-500">{g.codigo || 'sin código'}</span><br />{g.descripcion}</td>
                      <td className="p-2 text-right whitespace-nowrap font-semibold">{nf(g.cantidad)} {g.um}</td>
                      <td className="p-2 text-right">{g.vales}</td>
                      <td className="p-2">{g.equipos.join(', ') || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
    </Modal>
  )
}
