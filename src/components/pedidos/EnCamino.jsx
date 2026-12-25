import { useState } from 'react'
import { ChevronDown, Truck } from 'lucide-react'
import { Card, EmptyState, StatusDot } from '../ui/Card'
import { Button } from '../ui/Button'
import { AREAS, TRAMOS } from '../../lib/pedidos'
import { costear, totalTxt } from '../../lib/costos'

const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString('es-PE')
const NOMBRE = Object.fromEntries(AREAS.map((a) => [a.k, a.nombre]))
const POR_VEZ = 40

// SOLPED emitidas con algo sin llegar, la más nueva primero. s.items ya viene filtrado; s.pend = todo lo pendiente de la SOLPED
export function EnCamino({ solpeds, tramo, setTramo, precioDe }) {
  const [n, setN] = useState(POR_VEZ)
  const costo = (its) => costear(its.map((it) => ({ cod: it.cod, desc: it.desc, n: it.falta })), precioDe)
  // lo de más de 60 días va aparte: mucho ya habrá llegado sin registrarse
  const [recientes, viejos] = [false, true].map((v) => solpeds.filter((s) => (s.tramo === 3) === v).flatMap((s) => s.items))
  return (<>
    <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Días de espera">
      {[['', 'Todas'], ...TRAMOS.map(([t], i) => [i, `${t}${i ? ' días' : ''}`])].map(([v, t]) => (
        <button key={t} type="button" aria-pressed={tramo === v} onClick={() => setTramo(v)}
          className={`min-h-11 rounded-lg border px-3 text-sm ${tramo === v ? 'border-emerald-600 bg-emerald-50 font-medium text-emerald-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{t}</button>
      ))}
    </div>
    {tramo === 3 && <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">Muchas de estas seguramente ya llegaron y nadie lo registró. Se cierran o anulan en Almacén → Contraste.</p>}
    {precioDe && solpeds.length > 0 && <div className="mb-3 space-y-0.5 text-sm text-slate-800">
      {recientes.length > 0 && <p>Costo estimado de lo que falta llegar (hasta 60 días): <b>{totalTxt(costo(recientes), recientes.length)}</b></p>}
      {viejos.length > 0 && <p className="text-amber-900">Aparte, de más de 60 días sin llegar (no sumado arriba): <b>{totalTxt(costo(viejos), viejos.length)}</b></p>}
    </div>}
    {!solpeds.length && <Card><EmptyState icon={Truck} title="Nada en camino con este filtro" /></Card>}
    <div className="space-y-2">
      {solpeds.slice(0, n).map((s) => {
        const llegaron = s.total - s.pend, areas = [...new Set(s.items.map((it) => it.area))]
        return (
          <details key={s.key} className="group overflow-hidden rounded-xl border border-slate-200 bg-white">
            <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
              <span className="w-32"><b className="block text-sm text-slate-900">SOLPED N° {s.numero}</b><span className="text-xs text-slate-600">{s.fecha ? s.fecha.slice(0, 10).split('-').reverse().join('/') : 'sin fecha'}</span></span>
              <StatusDot tone={s.tramo === 3 ? 'red' : s.tramo === 2 ? 'amber' : 'slate'}>{s.dias == null ? 'sin fecha' : `hace ${s.dias} ${s.dias === 1 ? 'día' : 'días'}`}</StatusDot>
              <span className="w-44">
                <span className="flex h-2.5 overflow-hidden rounded bg-slate-200" aria-hidden><span className="bg-emerald-600" style={{ width: `${(llegaron / s.total) * 100}%` }} /></span>
                <span className="mt-1 block text-xs text-slate-600">{llegaron} de {s.total} ítems completos</span>
                {precioDe && <span className="block text-xs font-medium text-slate-800">{totalTxt(costo(s.items), s.items.length)}</span>}
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap gap-1">{areas.map((a) => <span key={a} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{NOMBRE[a]}</span>)}</span>
              <ChevronDown size={18} className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="divide-y divide-slate-100 border-t border-slate-200">
              {s.items.map((it, i) => (
                <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1 basis-56 break-words text-slate-900">{it.desc}{it.equipo && <span className="ml-2 text-xs text-slate-600">{it.equipo}</span>}</span>
                  <span className="text-xs text-slate-600"><b className="text-slate-900">faltan {fmt(it.falta)}</b> de {fmt(it.cantidad)}</span>
                </li>
              ))}
            </ul>
          </details>
        )
      })}
    </div>
    {solpeds.length > n && <div className="mt-4 text-center"><Button variant="outline" className="min-h-11" onClick={() => setN(n + POR_VEZ)}>Ver más ({solpeds.length - n})</Button></div>}
  </>)
}
