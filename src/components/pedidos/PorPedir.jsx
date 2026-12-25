import { AlertTriangle, CheckCircle2, CircleDot, ClipboardList, FilePlus2, Hammer, PackageCheck, Warehouse, Wrench } from 'lucide-react'
import { Card, EmptyState, StatusDot } from '../ui/Card'
import { Button } from '../ui/Button'
import { Costo, PreciosFaltantes } from '../costos/PreciosFaltantes'
import { AREAS } from '../../lib/pedidos'
import { costear, totalTxt } from '../../lib/costos'

const ORIGEN = { PM: ['PM', Wrench], BACKLOG: ['Backlog', ClipboardList], ALMACEN: ['Consumo', Warehouse], TALLER: ['Taller', Hammer], LLANTAS: ['Cocada', CircleDot] }
const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString('es-PE')
const mes = (f) => (f ? `${f.slice(5, 7)}/${f.slice(0, 4)}` : 'sin fecha')

function Fila({ r, on, toggle, valor, setValor, costo }) {
  const pct = (n) => `${Math.min(100, (n / (r.necesita || 1)) * 100)}%`
  const id = r.cod || r.desc
  return (
    <li className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-3 py-3 lg:grid-cols-[auto_minmax(0,1fr)_230px_110px] lg:items-center ${on ? 'bg-emerald-50/60' : ''}`}>
      <label className="flex size-11 cursor-pointer items-center justify-center"><input type="checkbox" className="size-5" aria-label={`Pedir ${id}`} checked={on} onChange={toggle} /></label>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {r.urgente && <StatusDot tone="red">Urgente</StatusDot>}
          {r.soloAprobar && <StatusDot tone="amber">Falta aprobar</StatusDot>}
          {[...new Set(r.dem.map((d) => d.origen))].map((o) => { const [t, I] = ORIGEN[o]; return <span key={o} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700"><I size={12} aria-hidden />{t}</span> })}
        </div>
        <p className="mt-1 break-words text-sm font-medium text-slate-900">{r.cod && <span className="mr-2 font-mono text-slate-600">{r.cod}</span>}{r.desc}</p>
        <ul className="mt-0.5 text-xs text-slate-600">
          {r.dem.slice(0, 3).map((d) => <li key={d.id} className="break-words">{d.nota}</li>)}
          {r.dem.length > 3 && <li title={r.dem.slice(3).map((d) => d.nota).join('\n')}>y {r.dem.length - 3} más</li>}
        </ul>
        {r.viejas.length > 0 && <p className="mt-1 flex items-start gap-1 text-xs text-amber-800"><AlertTriangle size={14} className="shrink-0" aria-hidden />
          <span>Ya se pidió hace más de 60 días y no figura que llegó: {r.viejas.slice(0, 3).map((p) => `N° ${p.numero} (${mes(p.fecha)}, ${fmt(p.falta)})`).join(', ')}{r.viejas.length > 3 ? ` y ${r.viejas.length - 3} más` : ''}. Confirma antes de pedir otra vez.</span></p>}
      </div>
      <div className="col-start-2 min-w-0 lg:col-start-3">
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded bg-slate-200" aria-hidden>
          {r.stock > 0 && <span className="bg-emerald-600" style={{ width: pct(r.stock) }} />}
          {r.tr > 0 && <span className="bg-sky-400" style={{ width: pct(r.tr) }} />}
        </div>
        <p className="mt-1 text-xs text-slate-600">Necesita {fmt(r.necesita)}{r.stock != null && ` · stock ${fmt(r.stock)}`}{r.tr > 0 && ` · en camino ${fmt(r.tr)}`} · <b className="text-red-700">faltan {fmt(r.falta)}</b></p>
      </div>
      <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 lg:col-start-4 lg:flex-col lg:items-stretch">
        <label className="flex items-center gap-2 text-xs text-slate-600 lg:flex-col lg:items-stretch lg:gap-0.5">A pedir ({r.u})
          <input type="number" min="0" inputMode="numeric" aria-label={`Cantidad ${id}`} value={valor} onChange={(e) => setValor(e.target.value)} className="min-h-11 w-20 rounded-lg border border-slate-300 bg-white px-2 text-right text-sm text-slate-900 lg:w-full" />
        </label>
        {costo}
      </div>
    </li>
  )
}

export function PorPedir({ filas, iconos, sel, setSel, cant, setCant, elegidos, generar, conKit, borradores, cantDe, precioDe }) {
  const costo = (l) => costear(l.map((r) => ({ cod: r.cod, desc: r.desc, u: r.u, n: cantDe(r) })), precioDe)
  const todo = precioDe && filas.length ? costo(filas) : null
  const marcar = (ks, v) => setSel((s) => { const n = new Set(s); for (const k of ks) { if (v) n.add(k); else n.delete(k) } return n })
  return (<>
    {borradores.length > 0 && <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">SOLPED en borrador (aún no emitidas, no se descuentan): N° {borradores.map((s) => s.numero).join(', ')}.</p>}
    {conKit.length > 0 && <p className="mb-3 flex items-start gap-2 rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-800"><PackageCheck size={16} className="mt-0.5 shrink-0" aria-hidden />Con kit de PM armado en almacén, no se piden aquí: {conKit.map((x) => `${x.e.codigo} ${x.p.tipo}`).join(', ')}.</p>}
    {!filas.length && <Card><EmptyState icon={CheckCircle2} title="Nada por pedir con este filtro" text="Lo que se necesita está en almacén o ya viene en camino." /></Card>}
    {filas.length > 0 && <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      <span className="font-medium">Barra de cada repuesto:</span>
      {[['bg-emerald-600', 'en stock'], ['bg-sky-400', 'en camino'], ['bg-slate-200', 'falta']].map(([c, t]) => <span key={t} className="inline-flex items-center gap-1.5"><span className={`size-2.5 rounded-sm ${c}`} aria-hidden />{t}</span>)}
    </p>}
    {todo && <>
      <p className="mb-2 text-sm text-slate-800">Costo estimado de lo que falta pedir: <b>{totalTxt(todo, filas.length)}</b>{todo.parecidos > 0 && ` · ${todo.parecidos} estimados por productos parecidos`}</p>
      <PreciosFaltantes costo={todo} />
    </>}
    <div className="space-y-4">
      {AREAS.map((a) => {
        const l = filas.filter((r) => r.area === a.k), Icon = iconos[a.k], todos = l.every((r) => sel.has(r.k))
        if (!l.length) return null
        return (
          <section key={a.k} aria-label={a.nombre} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon size={18} className="text-slate-500" aria-hidden />{a.nombre}<span className="font-normal text-slate-600">{l.length} por pedir{precioDe && ` · ${totalTxt(costo(l), l.length)}`}</span></h2>
              <Button variant="outline" className="min-h-11" onClick={() => marcar(l.map((r) => r.k), !todos)}>{todos ? 'Desmarcar' : 'Marcar todo'}</Button>
            </header>
            <ul className="divide-y divide-slate-100">
              {l.map((r) => <Fila key={r.k} r={r} on={sel.has(r.k)} toggle={() => marcar([r.k], !sel.has(r.k))} valor={cant[r.k] ?? String(r.falta)} setValor={(v) => setCant((m) => ({ ...m, [r.k]: v }))}
                costo={precioDe && <Costo precio={precioDe(r.cod, r.desc)} n={cantDe(r)} />} />)}
            </ul>
          </section>
        )
      })}
    </div>
    {elegidos.length > 0 && (
      <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white p-3 shadow-lg">
        <span className="text-sm text-slate-700" aria-live="polite"><b>{elegidos.length}</b> {elegidos.length === 1 ? 'repuesto marcado' : 'repuestos marcados'}{new Set(elegidos.map((r) => r.area)).size > 1 && ` de ${new Set(elegidos.map((r) => r.area)).size} áreas`}{precioDe && <> · <b>{totalTxt(costo(elegidos), elegidos.length)}</b></>}</span>
        <span className="flex gap-2">
          <Button variant="outline" className="min-h-11" onClick={() => setSel(new Set())}>Limpiar</Button>
          <Button className="min-h-11" onClick={generar}><FilePlus2 size={16} aria-hidden />Generar SOLPED ({elegidos.length})</Button>
        </span>
      </div>
    )}
  </>)
}
