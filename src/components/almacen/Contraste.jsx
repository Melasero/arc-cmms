import { useMemo, useState } from 'react'
import { ArrowLeft, Search } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { useSolpeds, useIngresosTodos, useSolpedHistorico } from '../../hooks/useRepuestos'
import { contrastar, indiceStock, lineasGuia, solpedsApp, solpedsHistoricas } from '../../lib/contraste'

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
  const [soloPend, setSoloPend] = useState(true)
  const [sel, setSel] = useState(null)

  const lineas = useMemo(() => lineasGuia(ing.data ?? []), [ing.data])
  const lista = useMemo(() => [...solpedsApp(app.data ?? []), ...solpedsHistoricas(hist.data ?? [])]
    .map((s) => {
      const r = contrastar(s, lineas, null)
      const n = (e) => r.filter((x) => x.estado === e).length
      return { ...s, n: { completo: n('completo'), parcial: n('parcial'), pendiente: n('pendiente') } }
    })
    .sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '') || Number(b.numero) - Number(a.numero)), [app.data, hist.data, lineas])
  const idx = useMemo(() => indiceStock(items), [items])
  const detalle = useMemo(() => (sel ? contrastar(sel, lineas, idx) : []), [sel, lineas, idx])

  const t = q.trim().toLowerCase()
  const vista = lista.filter((s) => (!soloPend || s.n.pendiente + s.n.parcial > 0)
    && (!t || s.numero.toLowerCase() === t || s.items.some((i) => [i.parte, i.descripcion, i.equipo].some((v) => v?.toLowerCase().includes(t)))))
  const cargando = app.isLoading || ing.isLoading || hist.isLoading

  return (
    <Modal open onClose={onClose} title="Contraste SOLPED · Guías · Stock" size="xl">
      {hist.error && <p className="mb-2 text-xs text-amber-700">Histórico del Excel no disponible ({hist.error.message}). Ejecuta add_solped_historico.sql en Supabase.</p>}
      {(app.error || ing.error) && <p className="mb-2 text-xs text-red-600">{(app.error || ing.error).message}</p>}
      {sel ? (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <button type="button" onClick={() => setSel(null)} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900 cursor-pointer"><ArrowLeft size={16} />Volver</button>
            <span className="font-mono font-semibold text-slate-900">SOLPED N° {sel.numero}</span>
            <span className="text-sm text-slate-500">{fmt(sel.fecha)} · {sel.fuente === 'app' ? 'App' : 'Histórico Excel'}</span>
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
                    <td className="px-2 py-2 text-xs text-slate-700">{x.guias.length ? x.guias.map((g) => <div key={g} className="font-mono">{g}</div>) : <span className="text-slate-400">—</span>}{x.posible && <Posible />}</td>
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
          <p className="mt-2 text-xs text-slate-500">Se cruza por N. parte; si no hay código, por descripción (marcado ¿posible?). Solo lectura: no cambia stock ni guías.</p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={soloPend} onChange={(e) => setSoloPend(e.target.checked)} className="accent-emerald-600" />Solo con pendientes
            </label>
            <span className="text-sm text-slate-500 tabular-nums">{vista.length} SOLPED</span>
            <div className="relative ml-auto w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N°, código, descripción, equipo…" aria-label="Buscar SOLPED"
                className="w-full border border-slate-200/80 rounded-lg pl-8 pr-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-500" />
            </div>
          </div>
          {cargando ? <p className="text-sm text-slate-500 py-6 text-center">Cargando…</p>
            : !vista.length ? <p className="text-sm text-slate-500 py-6 text-center">Sin resultados</p>
            : (
              <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-lg">
                {vista.map((s) => (
                  <button key={s.key} type="button" onClick={() => setSel(s)}
                    className="w-full flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm text-left tabular-nums hover:bg-violet-50 cursor-pointer">
                    <span className="font-mono font-semibold text-slate-900 w-16">N° {s.numero}</span>
                    <span className="text-slate-500 w-20">{fmt(s.fecha)}</span>
                    <span className={`rounded-full text-[11px] font-medium px-2 py-0.5 ${s.fuente === 'app' ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-600'}`}>{s.fuente === 'app' ? 'App' : 'Excel'}</span>
                    <span className="text-slate-500 min-w-0 flex-1 truncate">{s.items.length} ítem{s.items.length === 1 ? '' : 's'} · {s.items.map((i) => i.descripcion).join(' · ')}</span>
                    <span className="flex gap-1">{['completo', 'parcial', 'pendiente'].filter((e) => s.n[e]).map((e) => <Pill key={e} e={e} n={s.n[e]} />)}</span>
                  </button>
                ))}
              </div>
            )}
        </>
      )}
    </Modal>
  )
}
