import { useMemo, useState } from 'react'
import { ArrowLeft, Search } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { useSolpeds, useIngresosTodos, useSolpedHistorico } from '../../hooks/useRepuestos'
import { asignar, conStock, indiceStock, lineasGuia, solpedsApp, solpedsHistoricas, unirSolpeds } from '../../lib/contraste'

const fmt = (d) => (d ? d.split('-').reverse().join('/') : '—')
const TH = 'px-2 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'
const ESTADO = {
  completo: ['Completo', 'bg-emerald-50 text-emerald-700'],
  parcial: ['Parcial', 'bg-amber-50 text-amber-800'],
  pendiente: ['Pendiente', 'bg-red-50 text-red-700'],
  anulado: ['Anulado', 'bg-slate-100 text-slate-500'],
}
const Pill = ({ e, n }) => <span className={`rounded-full text-[11px] font-medium px-2 py-0.5 tabular-nums ${ESTADO[e][1]}`}>{n != null ? `${n} ` : ''}{ESTADO[e][0]}</span>
const Posible = () => <span className="ml-1 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold px-1 py-0.5" title="Coincide por descripción, no por código: revísalo">¿posible?</span>

// Contraste: elige una SOLPED (de la app o del histórico Excel) y mira si llegó en las guías y si hay stock. Solo lectura.
export function Contraste({ onClose, items }) {
  const app = useSolpeds(), ing = useIngresosTodos(), hist = useSolpedHistorico()
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('pend')
  const [sel, setSel] = useState(null)

  // Todas las SOLPED se reparten juntas: cada guía cargada se asigna una sola vez (a la SOLPED más antigua que la espera)
  const lista = useMemo(() => asignar(unirSolpeds(solpedsApp(app.data ?? []), solpedsHistoricas(hist.data ?? [])), lineasGuia(ing.data ?? []))
    .map((s) => {
      const n = (e) => s.items.filter((x) => x.estado === e).length
      return { ...s, n: { completo: n('completo'), parcial: n('parcial'), pendiente: n('pendiente'), guia: s.items.filter((x) => x.porGuiaApp).length } }
    })
    .sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '') || Number(b.numero) - Number(a.numero)), [app.data, hist.data, ing.data])
  const idx = useMemo(() => indiceStock(items), [items])
  const actual = sel && lista.find((s) => s.key === sel)
  const detalle = useMemo(() => (actual ? conStock(actual.items, idx) : []), [actual, idx])

  const t = q.trim().toLowerCase()
  const FILTROS = { pend: (s) => s.n.pendiente + s.n.parcial > 0, guia: (s) => s.n.guia > 0, todas: () => true }
  const vista = lista.filter((s) => FILTROS[filtro](s)
    && (!t || s.numero.toLowerCase() === t || s.items.some((i) => [i.parte, i.descripcion, i.equipo, ...i.guias.map((g) => g.guia)].some((v) => v?.toLowerCase().includes(t)))))
  const cargando = app.isLoading || ing.isLoading || hist.isLoading

  return (
    <Modal open onClose={onClose} title="Contraste SOLPED · Guías · Stock" size="xl">
      {hist.error && <p className="mb-2 text-xs text-amber-700">Histórico del Excel no disponible ({hist.error.message}). Ejecuta add_solped_historico.sql en Supabase.</p>}
      {(app.error || ing.error) && <p className="mb-2 text-xs text-red-600">{(app.error || ing.error).message}</p>}
      {actual ? (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <button type="button" onClick={() => setSel(null)} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900 cursor-pointer"><ArrowLeft size={16} />Volver</button>
            <span className="font-mono font-semibold text-slate-900">SOLPED N° {actual.numero}</span>
            <span className="text-sm text-slate-500">{fmt(actual.fecha)} · {actual.fuente === 'app' ? 'Creada en la app' : 'Histórico Excel'}</span>
            <span className="flex gap-1 ml-auto">{['completo', 'parcial', 'pendiente'].map((e) => <Pill key={e} e={e} n={detalle.filter((x) => x.estado === e).length} />)}</span>
          </div>
          <div className="overflow-x-auto border border-slate-200/80 rounded-lg">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50"><tr>
                <th className={TH}>Repuesto</th><th className={TH}>Pedido</th><th className={TH}>Llegó en guía</th>
                <th className={`${TH} text-right`}>Recibido</th><th className={`${TH} text-right`}>Stock hoy</th><th className={TH}>Estado</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {detalle.map((x, i) => (
                  <tr key={i} className="align-top">
                    <td className="px-2 py-2">
                      <div className="text-slate-900">{x.descripcion}</div>
                      <div className="text-[11px] text-slate-500">{x.cod && <span className="font-mono">{x.cod}</span>}{x.cod && x.equipo && ' · '}{x.equipo}</div>
                    </td>
                    <td className="px-2 py-2 tabular-nums whitespace-nowrap">{x.cantidad} {x.um}</td>
                    <td className="px-2 py-2 text-xs text-slate-700">{x.guias.length ? x.guias.map((g, j) => (
                      <div key={j} className="flex flex-wrap items-center gap-1 mb-0.5">
                        <span className="font-mono">{g.guia}</span>
                        {g.fecha && <span className="text-slate-500">{fmt(g.fecha)}</span>}
                        <span className="tabular-nums text-slate-500">({g.cantidad})</span>
                        {g.origen === 'app'
                          ? <span className="rounded bg-violet-100 text-violet-700 text-[10px] font-semibold px-1 py-0.5" title="Guía cargada en Ingresos de la app">guía cargada</span>
                          : <span className="rounded bg-slate-100 text-slate-500 text-[10px] font-semibold px-1 py-0.5" title="Anotada en el Excel de logística">Excel</span>}
                        {g.posible && <Posible />}
                      </div>
                    )) : <span className="text-slate-400">—</span>}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{x.recibido}</td>
                    <td className="px-2 py-2 text-right tabular-nums" title={x.stockDe ? `${x.stockDe.codigo_norm} - ${x.stockDe.descripcion}` : 'No está en el almacén'}>
                      <span className={x.stock > 0 ? 'font-semibold text-emerald-700' : 'text-slate-400'}>{x.stock}</span>{x.stockPosible && <Posible />}
                    </td>
                    <td className="px-2 py-2"><Pill e={x.estado} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">Cada guía cargada se asigna una sola vez, a la SOLPED más antigua que la espera. Se cruza por N. parte; si no hay código, por descripción (¿posible?: revísalo). Solo lectura: no cambia stock ni guías.</p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <div className="flex gap-1" role="group" aria-label="Filtrar SOLPED">
              {[['pend', 'Con pendientes'], ['guia', 'Llegó en guía cargada'], ['todas', 'Todas']].map(([k, txt]) => (
                <button key={k} type="button" onClick={() => setFiltro(k)} aria-pressed={filtro === k}
                  className={`rounded-full border text-xs font-medium px-3 py-1 cursor-pointer ${filtro === k ? 'border-violet-400 bg-violet-50 text-violet-700' : 'border-slate-200 text-slate-600 hover:border-violet-300'}`}>{txt}</button>
              ))}
            </div>
            <span className="text-sm text-slate-500 tabular-nums">{vista.length} SOLPED</span>
            <div className="relative ml-auto w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N°, código, descripción, equipo, guía…" aria-label="Buscar SOLPED"
                className="w-full border border-slate-200/80 rounded-lg pl-8 pr-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-500" />
            </div>
          </div>
          {cargando ? <p className="text-sm text-slate-500 py-6 text-center">Cargando…</p>
            : !vista.length ? <p className="text-sm text-slate-500 py-6 text-center">Sin resultados</p>
            : (
              <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-lg">
                {vista.map((s) => (
                  <button key={s.key} type="button" onClick={() => setSel(s.key)}
                    className="w-full flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm text-left tabular-nums hover:bg-violet-50 cursor-pointer">
                    <span className="font-mono font-semibold text-slate-900 w-16">N° {s.numero}</span>
                    <span className="text-slate-500 w-20">{fmt(s.fecha)}</span>
                    <span className={`rounded-full text-[11px] font-medium px-2 py-0.5 ${s.fuente === 'app' ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-600'}`}>{s.fuente === 'app' ? 'App' : 'Excel'}</span>
                    <span className="text-slate-500 min-w-0 flex-1 truncate">{s.items.length} ítem{s.items.length === 1 ? '' : 's'} · {s.items.map((i) => i.descripcion).join(' · ')}</span>
                    <span className="flex gap-1">{s.n.guia > 0 && <span className="rounded-full bg-violet-100 text-violet-700 text-[11px] font-medium px-2 py-0.5 tabular-nums" title="Ítems que llegaron en guías cargadas en la app">{s.n.guia} por guía</span>}{['completo', 'parcial', 'pendiente'].filter((e) => s.n[e]).map((e) => <Pill key={e} e={e} n={s.n[e]} />)}</span>
                  </button>
                ))}
              </div>
            )}
        </>
      )}
    </Modal>
  )
}
