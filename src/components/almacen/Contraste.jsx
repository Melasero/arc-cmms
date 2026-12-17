import { Fragment, useMemo, useState } from 'react'
import { ArrowLeft, Search, Pencil, Lock } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { useSolpeds, useIngresosTodos, useSolpedHistorico, useSolpedControl, useGuardarSolpedControl } from '../../hooks/useRepuestos'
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

// Contraste: elige una SOLPED (de la app o del histórico Excel) y mira si llegó en las guías y si hay stock.
// Lo único que guarda: recibido registrado a mano por ítem y el cierre de la SOLPED (tabla solped_control).
export function Contraste({ onClose, items }) {
  const app = useSolpeds(), ing = useIngresosTodos(), hist = useSolpedHistorico(), ctl = useSolpedControl()
  const guardar = useGuardarSolpedControl()
  const [edit, setEdit] = useState(null) // por ítem: [{ cantidad, guia, fecha }] mientras se edita la SOLPED
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('pend')
  const [sel, setSel] = useState(null)

  // Todas las SOLPED se reparten juntas: cada guía cargada se asigna una sola vez (a la SOLPED más antigua que la espera)
  const lista = useMemo(() => asignar(unirSolpeds(solpedsApp(app.data ?? []), solpedsHistoricas(hist.data ?? [])), lineasGuia(ing.data ?? []), ctl.data ?? [])
    .map((s) => {
      const n = (e) => s.items.filter((x) => x.estado === e).length
      return { ...s, n: { completo: n('completo'), parcial: n('parcial'), pendiente: n('pendiente'), guia: s.items.filter((x) => x.porGuiaApp).length } }
    })
    .sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '') || Number(b.numero) - Number(a.numero)), [app.data, hist.data, ing.data, ctl.data])
  const idx = useMemo(() => indiceStock(items), [items])
  const actual = sel && lista.find((s) => s.key === sel)
  const detalle = useMemo(() => (actual ? conStock(actual.items, idx) : []), [actual, idx])

  const t = q.trim().toLowerCase()
  const FILTROS = { pend: (s) => !s.cerrada && s.n.pendiente + s.n.parcial > 0, guia: (s) => s.n.guia > 0, cerr: (s) => s.cerrada, todas: () => true }
  // guarda en solped_control conservando lo que ya tenía esa SOLPED
  const fila = (numero) => (ctl.data ?? []).find((c) => String(c.numero) === String(numero)) ?? { numero, cerrada: false, cerrada_at: null, manual: {} }
  const onErr = { onError: (e) => alert(`No se guardó: ${e.message}`) }
  const hoy = new Date().toLocaleDateString('sv-SE')
  // lo que falta de cada ítem sin contar lo manual (para proponer la cantidad al poner la guía)
  const falta = (x) => Math.max(0, x.cantidad - (x.recibido - (Number(x.manual?.cantidad) || 0)))
  const editar = () => setEdit(detalle.map((x) => ({ cantidad: x.manual?.cantidad ?? '', guia: x.manual?.guia ?? '', fecha: x.manual?.fecha || hoy })))
  // Escribir la guía (o la fecha) en un ítem la copia a los demás que estén vacíos o tenían la misma
  const cambiar = (i, campo, v) => setEdit((ed) => ed.map((e, j) => {
    if (detalle[j].estado === 'anulado') return e
    const copia = j === i || ((campo === 'guia' || campo === 'fecha') && (e[campo] === '' || e[campo] === ed[i][campo] || (campo === 'fecha' && !e.guia)))
    if (!copia) return e
    const n = { ...e, [campo]: v }
    if (campo === 'guia' && v.trim() && n.cantidad === '') n.cantidad = falta(detalle[j]) || ''
    return n
  }))
  const guardarManual = () => {
    const c = fila(actual.numero), manual = {}
    detalle.forEach((x, i) => {
      if (x.estado === 'anulado') { if (c.manual?.[i]) manual[i] = c.manual[i]; return }
      const e = edit[i], cant = Number(e.cantidad) || 0, guia = e.guia.trim().toUpperCase()
      if (cant > 0 || guia) manual[i] = { cantidad: cant, guia, fecha: e.fecha }
    })
    guardar.mutate({ ...c, manual }, { ...onErr, onSuccess: () => setEdit(null) })
  }
  const cerrar = (cerrada) => guardar.mutate({ ...fila(actual.numero), cerrada, cerrada_at: cerrada ? new Date().toISOString() : null }, onErr)
  const Cerrada = () => <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 text-white text-[11px] font-medium px-2 py-0.5"><Lock size={10} aria-hidden />Cerrada</span>
  const vista = lista.filter((s) => FILTROS[filtro](s)
    && (!t || s.numero.toLowerCase() === t || s.items.some((i) => [i.parte, i.descripcion, i.equipo, ...i.guias.map((g) => g.guia)].some((v) => v?.toLowerCase().includes(t)))))
  const cargando = app.isLoading || ing.isLoading || hist.isLoading

  return (
    <Modal open onClose={onClose} title="Contraste SOLPED · Guías · Stock" size="xl">
      {hist.error && <p className="mb-2 text-xs text-amber-700">Histórico del Excel no disponible ({hist.error.message}). Ejecuta add_solped_historico.sql en Supabase.</p>}
      {ctl.error && <p className="mb-2 text-xs text-amber-700">Registro manual y cierre no disponibles ({ctl.error.message}). Ejecuta add_solped_control.sql en Supabase.</p>}
      {(app.error || ing.error) && <p className="mb-2 text-xs text-red-600">{(app.error || ing.error).message}</p>}
      {actual ? (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <button type="button" onClick={() => { setSel(null); setEdit(null) }} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900 cursor-pointer"><ArrowLeft size={16} />Volver</button>
            <span className="font-mono font-semibold text-slate-900">SOLPED N° {actual.numero}</span>
            <span className="text-sm text-slate-500">{fmt(actual.fecha)} · {actual.fuente === 'app' ? 'Creada en la app' : 'Histórico Excel'}</span>
            {actual.cerrada && <><Cerrada />{actual.cerradaAt && <span className="text-xs text-slate-500">el {new Date(actual.cerradaAt).toLocaleDateString('es-PE')}</span>}</>}
            {!edit && <Button variant="outline" onClick={editar} disabled={!!ctl.error} className="ml-auto"><Pencil size={14} aria-hidden />Editar guía y recibido</Button>}
            <span className={`flex gap-1 ${edit ? 'ml-auto' : ''}`}>{['completo', 'parcial', 'pendiente'].map((e) => <Pill key={e} e={e} n={detalle.filter((x) => x.estado === e).length} />)}</span>
          </div>
          <div className="overflow-x-auto border border-slate-200/80 rounded-lg">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50"><tr>
                <th className={TH}>Repuesto</th><th className={TH}>Pedido</th><th className={TH}>Llegó en guía</th>
                <th className={`${TH} text-right`}>Recibido</th><th className={`${TH} text-right`}>Stock hoy</th><th className={TH}>Estado</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {detalle.map((x, i) => (<Fragment key={i}>
                  <tr className="align-top">
                    <td className="px-2 py-2">
                      <div className="text-slate-900">{x.descripcion}</div>
                      <div className="text-[11px] text-slate-500">{x.cod && <span className="font-mono">{x.cod}</span>}{x.cod && x.equipo && ' · '}{x.equipo}</div>
                    </td>
                    <td className="px-2 py-2 tabular-nums whitespace-nowrap">{x.cantidad} {x.um}</td>
                    <td className="px-2 py-2 text-xs text-slate-700">{edit && x.estado !== 'anulado' && (
                      <div className="flex flex-wrap gap-1 mb-1">
                        <input value={edit[i].guia} onChange={(e) => cambiar(i, 'guia', e.target.value)} placeholder="N° guía" aria-label={`Guía de ${x.descripcion}`}
                          className="w-28 border border-slate-300 rounded px-2 py-1 font-mono focus:border-violet-500 outline-none" />
                        <input type="date" value={edit[i].fecha} onChange={(e) => cambiar(i, 'fecha', e.target.value)} aria-label={`Fecha de guía de ${x.descripcion}`}
                          className="border border-slate-300 rounded px-1 py-1 focus:border-violet-500 outline-none" />
                      </div>
                    )}{(edit ? x.guias.filter((g) => g.origen !== 'manual') : x.guias).length ? (edit ? x.guias.filter((g) => g.origen !== 'manual') : x.guias).map((g, j) => (
                      <div key={j} className="flex flex-wrap items-center gap-1 mb-0.5">
                        <span className="font-mono">{g.guia}</span>
                        {g.fecha && <span className="text-slate-500">{fmt(g.fecha)}</span>}
                        <span className="tabular-nums text-slate-500">({g.cantidad})</span>
                        {g.origen === 'manual' ? <span className="rounded bg-amber-100 text-amber-800 text-[10px] font-semibold px-1 py-0.5" title="Registrado a mano en el Contraste">manual</span>
                          : g.origen === 'app'
                          ? <span className="rounded bg-violet-100 text-violet-700 text-[10px] font-semibold px-1 py-0.5" title="Guía cargada en Ingresos de la app">guía cargada</span>
                          : <span className="rounded bg-slate-100 text-slate-500 text-[10px] font-semibold px-1 py-0.5" title="Anotada en el Excel de logística">Excel</span>}
                        {g.posible && <Posible />}
                      </div>
                    )) : !edit && <span className="text-slate-400">—</span>}</td>
                    <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                      {edit && x.estado !== 'anulado'
                        ? <>{x.recibido - (Number(x.manual?.cantidad) || 0) > 0 && <span className="text-slate-500 mr-1">{x.recibido - (Number(x.manual?.cantidad) || 0)} +</span>}
                          <input type="number" min="0" step="any" value={edit[i].cantidad} onChange={(e) => cambiar(i, 'cantidad', e.target.value)} aria-label={`Cantidad recibida de ${x.descripcion}`}
                            className="w-20 border border-slate-300 rounded px-2 py-1 text-right focus:border-violet-500 outline-none" /></>
                        : <>{x.recibido}{x.estado !== 'anulado' && !edit && <button type="button" aria-label={`Editar guía y recibido de ${x.descripcion}`} title="Editar guía y recibido"
                          onClick={editar} disabled={!!ctl.error}
                          className="ml-2 inline-flex p-1 rounded text-slate-400 hover:text-violet-700 hover:bg-violet-50 cursor-pointer"><Pencil size={13} /></button>}</>}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums" title={x.stockDe ? `${x.stockDe.codigo_norm} - ${x.stockDe.descripcion}` : 'No está en el almacén'}>
                      <span className={x.stock > 0 ? 'font-semibold text-emerald-700' : 'text-slate-400'}>{x.stock}</span>{x.stockPosible && <Posible />}
                    </td>
                    <td className="px-2 py-2"><Pill e={x.estado} /></td>
                  </tr>
                </Fragment>))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">Cada guía cargada se asigna una sola vez, a la SOLPED más antigua que la espera. Se cruza por N. parte; si no hay código, por descripción (¿posible?: revísalo). Con el lápiz registras a mano la guía y lo recibido: la guía que escribes en un ítem se copia a los demás (no cambia stock ni guías).</p>
          <div className="mt-3 flex justify-end gap-2">
            {edit ? <>
              <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
              <Button onClick={guardarManual} disabled={guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar cambios'}</Button>
            </> : actual.cerrada
              ? <Button variant="outline" onClick={() => cerrar(false)} disabled={guardar.isPending}>Reabrir SOLPED</Button>
              : <Button onClick={() => cerrar(true)} disabled={guardar.isPending || !!ctl.error}><Lock size={15} aria-hidden />CONFIRMAR PARA CERRAR</Button>}
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <div className="flex gap-1" role="group" aria-label="Filtrar SOLPED">
              {[['pend', 'Con pendientes'], ['guia', 'Llegó en guía cargada'], ['cerr', 'Cerradas'], ['todas', 'Todas']].map(([k, txt]) => (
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
                    <span className="flex gap-1">{s.cerrada && <Cerrada />}{s.n.guia > 0 && <span className="rounded-full bg-violet-100 text-violet-700 text-[11px] font-medium px-2 py-0.5 tabular-nums" title="Ítems que llegaron en guías cargadas en la app">{s.n.guia} por guía</span>}{['completo', 'parcial', 'pendiente'].filter((e) => s.n[e]).map((e) => <Pill key={e} e={e} n={s.n[e]} />)}</span>
                  </button>
                ))}
              </div>
            )}
        </>
      )}
    </Modal>
  )
}
