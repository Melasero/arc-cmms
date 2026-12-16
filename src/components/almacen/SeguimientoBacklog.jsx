import { useMemo } from 'react'
import { PackageCheck } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { useRepuestosBacklogs, useSeguimiento } from '../../hooks/useBacklogs'
import { DISPONIBLE } from '../../lib/contraste'
import { filaVacia } from '../../lib/salidas'

const fmt = (d) => (d ? d.split('-').reverse().join('/') : '—')
const SEG = {
  entregado: ['Entregado', 'bg-slate-100 text-slate-600 border-slate-200'],
  llego: ['Llegó', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  parcial: ['Llegó parcial', 'bg-amber-50 text-amber-800 border-amber-200'],
  pedido: ['Pedido', 'bg-sky-50 text-sky-700 border-sky-200'],
  almacen: ['En almacén', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  sin: ['Sin SOLPED', 'bg-white text-slate-500 border-slate-200'],
}

// Etiqueta del estado de un repuesto de backlog; al hacer clic abre/cierra el detalle
export function SegBadge({ s, abierto, onClick }) {
  if (!s) return <span className="text-[11px] text-slate-400">…</span>
  const [txt, cls] = SEG[s.estado]
  return (
    <button type="button" onClick={onClick} aria-expanded={abierto} title="Ver de dónde viene"
      className={`no-underline whitespace-nowrap rounded-full border text-[11px] font-semibold px-2 py-0.5 cursor-pointer hover:brightness-95 ${cls}`}>
      {txt}{s.estado === 'almacen' && ` (${s.stock})`}{s.posible && ' ¿?'}
    </button>
  )
}

// Detalle: SOLPED, guías en que llegó, vales de salida y stock de hoy
export function SegDetalle({ s, equipo, fecha }) {
  const L = 'flex flex-wrap gap-x-2'
  return (
    <div className="mt-1.5 mb-1 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 flex flex-col gap-1 no-underline">
      {s.solped ? (
        <div className={L}>
          <b>SOLPED N° {s.solped.numero}</b><span>del {fmt(s.solped.fecha)}</span>
          <span className="text-slate-500">({s.solped.fuente === 'app' ? 'app' : 'Excel'}) · pedido {s.it.cantidad} · recibido {s.it.recibido}</span>
          {s.posible && <span className="rounded bg-amber-100 text-amber-800 font-semibold px-1" title="Coincide por descripción, no por código">¿posible? revísalo</span>}
        </div>
      ) : (
        <div className="text-slate-500">No figura en ninguna SOLPED de {equipo || 'este equipo'} desde el {fmt(fecha)}. Para que se cruce, en la SOLPED pon el equipo en "Categoría" y el N. parte.</div>
      )}
      {s.it?.guias.map((g, i) => (
        <div key={i} className={L}>
          <span>Llegó en guía <b className="font-mono">{g.guia}</b></span>{g.fecha && <span>del {fmt(g.fecha)}</span>}
          <span className="tabular-nums">· {g.cantidad} und</span>
          <span className={`rounded px-1 font-semibold ${g.origen === 'app' ? 'bg-violet-100 text-violet-700' : 'bg-slate-200 text-slate-600'}`}>{g.origen === 'app' ? 'guía cargada' : 'Excel'}</span>
        </div>
      ))}
      {s.entregas.map((v, i) => (
        <div key={i} className={L}><span>Entregado en vale <b className="font-mono">{v.vale}</b></span><span>del {fmt(v.fecha)}</span><span className="tabular-nums">· {v.cantidad} und</span></div>
      ))}
      <div className="text-slate-500 tabular-nums">Stock hoy en almacén: <b className={s.stock > 0 ? 'text-emerald-700' : ''}>{s.stock}</b></div>
    </div>
  )
}

const ABIERTO = new Set(['pendiente', 'en_gestion', 'aprobado'])

// Repuestos de backlogs abiertos que ya están en almacén y no se han entregado
export function usePorEntregar() {
  const reps = useRepuestosBacklogs()
  const seg = useSeguimiento(reps)
  return useMemo(() => (seg ? reps.filter((r) => ABIERTO.has(r.backlog.estado) && DISPONIBLE.has(seg.get(r.id)?.estado)).map((r) => ({ ...r, s: seg.get(r.id) })) : null), [reps, seg])
}

// Almacén: qué entregar a cada equipo. onEntregar(filas) abre el vale de salida ya llenado.
export function PorEntregar({ onClose, lista, onEntregar }) {
  const grupos = useMemo(() => {
    const m = new Map()
    for (const r of lista ?? []) m.set(r.equipo ?? 'Sin equipo', [...(m.get(r.equipo ?? 'Sin equipo') ?? []), r])
    return [...m].sort(([a], [b]) => a.localeCompare(b))
  }, [lista])
  const entregar = (eq, rs) => onEntregar(rs.map((r) => ({ ...filaVacia(), codigo: r.codigo ?? '', descripcion: r.descripcion ?? '', solicitado: r.cantidad, despachado: r.cantidad, equipo: eq === 'Sin equipo' ? '' : eq })))

  return (
    <Modal open onClose={onClose} title="Por entregar a backlogs" size="lg">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">Repuestos pedidos en backlogs abiertos que <b>ya llegaron</b> o ya hay en almacén. Al dar la salida al equipo, desaparecen de esta lista.</p>
        {!lista && <p className="text-sm text-slate-500">Cargando…</p>}
        {lista?.length === 0 && <p className="text-sm text-slate-500 py-4 text-center">No hay repuestos pendientes de entrega.</p>}
        {grupos.map(([eq, rs]) => (
          <section key={eq} className="border border-slate-200 rounded-xl overflow-hidden">
            <header className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2">
              <span className="font-semibold font-mono text-slate-900">{eq}<span className="ml-2 font-sans font-normal text-xs text-slate-500">{rs.length} repuesto{rs.length > 1 ? 's' : ''}</span></span>
              <Button size="sm" onClick={() => entregar(eq, rs)}><PackageCheck size={14} />Entregar (vale de salida)</Button>
            </header>
            <ul className="divide-y divide-slate-100">
              {rs.map((r) => (
                <li key={r.id} className="px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm text-slate-800">
                      {r.codigo && <span className="text-xs font-mono bg-slate-100 px-1.5 py-0.5 rounded mr-2">{r.codigo}</span>}{r.descripcion}
                      <div className="text-xs text-slate-500">Backlog del {fmt(r.fecha)} · {r.backlog.descripcion}</div>
                    </div>
                    <span className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">x{r.cantidad}<SegBadge s={r.s} /></span>
                  </div>
                  <SegDetalle s={r.s} equipo={r.equipo} fecha={r.fecha} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  )
}
