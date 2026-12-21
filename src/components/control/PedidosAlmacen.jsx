// Centro de Control · sección PedidosAlmacen (solo lectura)
import { useEffect, useMemo, useState } from 'react'
import { FileSpreadsheet, AlertTriangle, Copy, ClipboardList, FilePlus2 } from 'lucide-react'
import { Card, CardHeader, StatusDot } from '../ui/Card'
import { useAlmacen, useSalidas, useSolpeds, useSolpedHistorico, useIngresosTodos, useSolpedControl, useItemsAlmacen, useAliasCodigos } from '../../hooks/useRepuestos'
import { Solped, filaSolped } from '../almacen/Solped'
import { asignar, unirSolpeds, solpedsApp, solpedsHistoricas, lineasGuia } from '../../lib/contraste'
import { normCodigo } from '../../lib/repuestos'
import { palabras, claveAlterna, resolverCodigos } from '../../lib/stockAlmacen'
import { bajarExcel } from '../../lib/excelControl'

const MS_DIA = 86400000
const hoyStr = () => new Date().toLocaleDateString('sv-SE')
const diasDesde = (f) => (f ? Math.max(0, Math.round((new Date(hoyStr() + 'T00:00:00') - new Date(String(f).slice(0, 10) + 'T00:00:00')) / MS_DIA)) : null)
const fmt = (n) => (Number.isFinite(n) ? (Math.round(n * 10) / 10).toLocaleString('es-PE') : '—')

// Ítems de SOLPED no cerradas que aún esperan algo, por código vigente (un código viejo o con otros guiones suma al nuevo)
export function calcularPendientes(solpeds, vigente) {
  const pend = new Map() // cod → [{ numero, fecha, falta }]
  const porSolped = new Map()
  for (const s of solpeds) {
    if (s.cerrada) continue
    for (const it of s.items) {
      if (it.estado !== 'pendiente' && it.estado !== 'parcial') continue
      const falta = it.cantidad - it.recibido
      if (falta <= 0) continue
      const cod = it.cod && vigente(it.cod)
      if (cod) pend.set(cod, [...(pend.get(cod) ?? []), { numero: s.numero, fecha: s.fecha, falta }])
      const g = porSolped.get(s.numero) ?? { numero: s.numero, fecha: s.fecha, items: [] }
      g.items.push({ descripcion: it.descripcion, cod: it.cod, falta, cantidad: it.cantidad, estado: it.estado })
      porSolped.set(s.numero, g)
    }
  }
  return { pend, porSolped }
}

// Cálculo puro: lista "pedir ya", duplicados de código y SOLPED pendientes
export function calcularPedidos({ salidas, almacen, solpeds, alias = [] }) {
  const { fila, vigente } = resolverCodigos(almacen, alias) // fila con más stock por código: su mínimo es el que muestra Almacén
  const { pend, porSolped } = calcularPendientes(solpeds, vigente)

  // Consumo 30 y 45 días por código
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('sv-SE') }
  const c30 = d(30), c45 = d(45)
  const cons = new Map()
  for (const v of salidas) {
    if (v.anulado) continue
    const f = String(v.fecha ?? v.created_at ?? '').slice(0, 10)
    if (f < c45) continue
    for (const l of v.items ?? []) {
      const cod = vigente(l.codigo_norm) // vales de un código ya unido suman al correcto
      if (!cod) continue
      const neto = (Number(l.despachado) || 0) - (Number(l.devuelto) || 0)
      const r = cons.get(cod) ?? { cod, codigo: cod !== normCodigo(l.codigo_norm) ? fila.get(cod)?.codigo ?? cod : l.codigo || cod, descripcion: l.descripcion, c30: 0, c45: 0, salidas30: 0 }
      r.c45 += neto
      if (f >= c30) { r.c30 += neto; r.salidas30++ }
      cons.set(cod, r)
    }
  }

  // Con consumo en 30 días, o con stock ≤ mínimo definido aunque no tenga consumo
  const base = [...cons.values()].filter((r) => r.salidas30 > 0 && r.c30 > 0)
  for (const [cod, g] of fila) if (g.stock_minimo > 0 && (g.stock_gds ?? 0) <= g.stock_minimo && !base.some((r) => r.cod === cod))
    base.push({ cod, codigo: g.codigo, descripcion: g.descripcion, c30: 0, c45: 0, salidas30: 0 })
  const lista = base.map((r) => {
    const st = fila.get(r.cod)?.stock_gds ?? 0
    const minimo = fila.get(r.cod)?.stock_minimo > 0 ? fila.get(r.cod).stock_minimo : 0
    const porDia = r.c30 / 30
    const cobertura = st <= 0 ? 0 : porDia ? st / porDia : Infinity
    const ps = pend.get(r.cod) ?? []
    const enSolped = ps.reduce((a, p) => a + p.falta, 0)
    const ultima = [...ps].sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? ''))[0]
    return { ...r, stock: st, minimo, bajoMin: minimo > 0 && st <= minimo, porDia, cobertura, enSolped, solped: ultima, sugerido: Math.max(0, Math.ceil(r.c45 + minimo - st - enSolped)) }
  }).sort((a, b) => a.cobertura - b.cobertura || b.c30 - a.c30)

  // Mismo repuesto con otro código: solo para los ítems críticos (≤ 30 días) sin stock
  const conStock = almacen.filter((g) => (g.stock_gds ?? 0) > 0).map((g) => ({ g, w: palabras(g.descripcion), n: normCodigo(g.codigo_norm) }))
  const duplicados = lista.filter((r) => r.stock <= 0).map((r) => {
    const w = palabras(r.descripcion), alt = claveAlterna(r)
    const otros = conStock.filter(({ g, w: w2, n }) => {
      if (n === r.cod) return false
      if (alt && (n === alt || normCodigo(g.descripcion).includes(alt))) return true
      const comun = [...w].filter((x) => w2.has(x)).length
      return comun >= 2 && comun >= 0.6 * Math.min(w.size, w2.size) && comun >= 0.6 * Math.max(w.size, w2.size)
    }).slice(0, 3).map(({ g }) => ({ codigo: g.codigo, descripcion: g.descripcion, stock: g.stock_gds }))
    return { ...r, otros }
  }).filter((r) => r.otros.length)

  const grupos = [...porSolped.values()].map((g) => ({ ...g, dias: diasDesde(g.fecha) })).sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1))
  return { lista, duplicados, grupos, pend, pendDe: (c) => pend.get(vigente(c)) ?? [] }
}

// Datos de "Pedir ya" compartidos por el Centro de Control y Almacén (solo lectura)
// SOLPED (app + Excel histórico) con lo recibido por guías y el control manual; null mientras carga
function useSolpedsAsignadas() {
  const app = useSolpeds(), hist = useSolpedHistorico(), ing = useIngresosTodos(), ctl = useSolpedControl()
  const data = useMemo(() => app.data && ing.data && (hist.data || hist.error)
    ? asignar(unirSolpeds(solpedsApp(app.data), solpedsHistoricas(hist.data ?? [])), lineasGuia(ing.data), ctl.data ?? []) : null,
  [app.data, hist.data, hist.error, ing.data, ctl.data])
  return { data, error: app.error || ing.error }
}

export function usePedidos() {
  const alm = useAlmacen(), sal = useSalidas(), sol = useSolpedsAsignadas(), ali = useAliasCodigos()
  const res = useMemo(() => {
    if (!alm.data || !sal.data || !sol.data) return null
    return calcularPedidos({ salidas: sal.data, almacen: alm.data, solpeds: sol.data, alias: ali.data ?? [] })
  }, [alm.data, sal.data, sol.data, ali.data])
  return { res, error: alm.error || sal.error || sol.error }
}

// Para Pedidos: stock por código vigente y lo que está en tránsito, sin cargar los vales de salida
export function usePendientes() {
  const alm = useAlmacen(), sol = useSolpedsAsignadas(), ali = useAliasCodigos()
  const res = useMemo(() => {
    if (!alm.data || !sol.data || !ali.data) return null
    const r = resolverCodigos(alm.data, ali.data)
    return { ...r, pend: calcularPendientes(sol.data, r.vigente).pend, solpeds: sol.data }
  }, [alm.data, sol.data, ali.data])
  return { res, error: alm.error || sol.error || ali.error }
}

// sel = [{ cod, codigo, descripcion, cantidad }] → filas del editor SOLPED + avisos de lo que ya está pedido
export function prellenarSolped(sel, pend) {
  const avisos = sel.flatMap((r) => (pend?.get(r.cod) ?? []).map((p) => `${r.codigo} ${r.descripcion ?? ''} — ya en SOLPED N° ${p.numero}, faltan ${fmt(p.falta)}`))
  return { filas: sel.map((r) => filaSolped(r.codigo, r.descripcion, Math.max(1, Math.ceil(r.cantidad) || 1))), avisos }
}

export const esUrgente = (r) => r.cobertura <= 30 || r.bajoMin
const tono = (c) => (c <= 15 ? 'red' : c <= 30 ? 'amber' : 'emerald')

export const filasPedir = (filas) => [
  ['Código', 'Descripción', 'Consumo 30 d', 'Stock', 'Consumo/día', 'Días de cobertura', 'Pendiente en SOLPED', 'N° SOLPED', 'Sugerido a pedir'],
  ...filas.map((r) => [r.codigo, r.descripcion, r.c30, r.stock, Math.round(r.porDia * 100) / 100, Number.isFinite(r.cobertura) ? Math.round(r.cobertura * 10) / 10 : '', r.enSolped, r.solped?.numero ?? 'SIN PEDIR', r.sugerido]),
]
const descargar = (filas) => bajarExcel([{ sheet: 'Pedir', filas: filasPedir(filas) }], `pedir_almacen_${hoyStr()}.xlsx`)

export default function PedidosAlmacen({ onHoja }) {
  const { res, error: err } = usePedidos()
  const { items } = useItemsAlmacen()
  const [verTodo, setVerTodo] = useState(false)
  const [bajando, setBajando] = useState(false)
  const [sel, setSel] = useState(() => new Set())
  const [solped, setSolped] = useState(null)
  // para el reporte de guardia: lo mismo que se ve (urgentes o todo)
  useEffect(() => { if (res) onHoja?.('pedir', filasPedir(verTodo ? res.lista : res.lista.filter(esUrgente))) }, [onHoja, res, verTodo])

  if (err) return <Card><p className="text-sm text-red-600">No se pudo cargar: {err.message}</p></Card>
  if (!res) return <Card><p className="text-sm text-slate-500">Cargando pedidos de almacén…</p></Card>

  const urgentes = res.lista.filter(esUrgente)
  const visibles = verTodo ? res.lista : urgentes
  const excel = async () => { setBajando(true); try { await descargar(visibles) } finally { setBajando(false) } }
  const marcar = (cod) => setSel((s) => { const n = new Set(s); n.has(cod) ? n.delete(cod) : n.add(cod); return n })
  const marcarSinPedir = () => setSel(new Set(visibles.filter((r) => !r.solped).map((r) => r.cod)))
  const generar = () => setSolped(prellenarSolped(res.lista.filter((r) => sel.has(r.cod)).map((r) => ({ ...r, cantidad: r.sugerido })), res.pend))

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Pedir ya — cobertura de almacén"
          subtitle={`Consumo de los últimos 30 días (vales no anulados) contra stock actual · ${urgentes.filter((r) => r.cobertura <= 15).length} en rojo, ${urgentes.filter((r) => r.cobertura > 15).length} en ámbar`}
          action={<button type="button" onClick={excel} disabled={bajando || !visibles.length} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50"><FileSpreadsheet size={14} />Excel</button>}
        />
        {visibles.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <button type="button" onClick={marcarSinPedir} className="text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50">Marcar los SIN PEDIR</button>
            {sel.size > 0 && <button type="button" onClick={() => setSel(new Set())} className="text-xs text-slate-500 hover:underline">Quitar marcas</button>}
            <button type="button" onClick={generar} disabled={!sel.size} className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"><FilePlus2 size={14} />Generar SOLPED con seleccionados ({sel.size})</button>
          </div>
        )}
        {visibles.length === 0 ? <p className="text-sm text-slate-500">Nada con menos de 30 días de cobertura.</p> : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-2 w-6"><span className="sr-only">Seleccionar</span></th>
                  <th className="py-2 pr-3 font-medium">Repuesto</th>
                  <th className="py-2 px-2 font-medium text-right">Cons. 30 d</th>
                  <th className="py-2 px-2 font-medium text-right">Stock</th>
                  <th className="py-2 px-2 font-medium text-right">Cobertura</th>
                  <th className="py-2 px-2 font-medium">Pedido en SOLPED</th>
                  <th className="py-2 pl-2 font-medium text-right">Sugerido</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((r) => (
                  <tr key={r.cod} className={`border-b border-slate-100 align-top ${sel.has(r.cod) ? 'bg-emerald-50/60' : ''}`}>
                    <td className="py-2 pr-2"><input type="checkbox" checked={sel.has(r.cod)} onChange={() => marcar(r.cod)} aria-label={`Seleccionar ${r.codigo}`} className="w-4 h-4 accent-emerald-600 cursor-pointer" /></td>
                    <td className="py-2 pr-3"><span className="font-mono text-xs text-slate-700">{r.codigo}</span><span className="block text-xs text-slate-500 max-w-[280px] truncate">{r.descripcion}</span></td>
                    <td className="py-2 px-2 text-right tabular-nums">{fmt(r.c30)}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{fmt(r.stock)}</td>
                    <td className="py-2 px-2 text-right"><StatusDot tone={r.bajoMin && r.cobertura > 15 ? 'amber' : tono(r.cobertura)}>{r.stock <= 0 ? 'Sin stock' : Number.isFinite(r.cobertura) ? `${fmt(r.cobertura)} d` : 'Sin consumo'}</StatusDot>
                      {r.bajoMin && <span className="block text-[11px] font-semibold text-amber-700">Bajo mínimo ({fmt(r.minimo)})</span>}</td>
                    <td className="py-2 px-2 text-xs">
                      {r.solped ? <span className={sel.has(r.cod) ? 'text-amber-700 font-medium' : 'text-slate-700'}>Pedido N° {r.solped.numero} ({fmt(r.enSolped)} und, hace {diasDesde(r.solped.fecha) ?? '?'} días)</span>
                        : <span className="font-semibold text-red-600">SIN PEDIR</span>}
                    </td>
                    <td className="py-2 pl-2 text-right tabular-nums font-semibold">{r.sugerido}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {res.lista.length > urgentes.length && (
          <button type="button" onClick={() => setVerTodo((v) => !v)} className="mt-3 text-xs text-sky-600 hover:underline">
            {verTodo ? 'Ver solo lo urgente' : `Ver también los ${res.lista.length - urgentes.length} con más de 30 días de cobertura`}
          </button>
        )}
        <p className="text-xs text-slate-400 mt-3">Sugerido = consumo de 45 días + mínimo − stock − pendiente en SOLPED. También salen los que están en o bajo su mínimo.</p>
      </Card>
      {solped && <Solped items={items} prellenado={solped} onClose={() => { setSolped(null); setSel(new Set()) }} />}

      <Card>
        <CardHeader title="Mismo repuesto, dos códigos" subtitle="Sin stock en un código pero hay en otro parecido: revisar antes de pedir" />
        {res.duplicados.length === 0 ? <p className="text-sm text-slate-500">Sin casos detectados.</p> : (
          <ul className="space-y-2">
            {res.duplicados.map((r) => (
              <li key={r.cod} className="flex items-start gap-2 text-sm bg-amber-50 border border-amber-200 rounded-lg p-3">
                <Copy size={16} className="text-amber-600 mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <b className="font-mono text-xs">{r.codigo}</b> {r.descripcion} <span className="text-red-600">(stock 0)</span>
                  {r.otros.map((o) => <span key={o.codigo} className="block text-xs text-slate-600">→ <b className="font-mono">{o.codigo}</b> {o.descripcion}: stock {fmt(o.stock)}</span>)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="SOLPED pendientes" subtitle={`${res.grupos.length} SOLPED con ítems que aún no llegaron completos`} />
        {res.grupos.length === 0 ? <p className="text-sm text-slate-500">No hay SOLPED pendientes.</p> : (
          <div className="space-y-3 max-h-[32rem] overflow-y-auto pr-1">
            {res.grupos.map((g) => (
              <div key={g.numero} className="border border-slate-200 rounded-lg overflow-hidden">
                <div className={`flex items-center justify-between px-3 py-2 text-sm ${g.dias > 15 ? 'bg-red-50 text-red-700' : 'bg-slate-50 text-slate-700'}`}>
                  <span className="font-semibold flex items-center gap-1.5">{g.dias > 15 ? <AlertTriangle size={14} /> : <ClipboardList size={14} />}SOLPED {g.numero}</span>
                  <span className="text-xs">{g.dias == null ? 'sin fecha' : `hace ${g.dias} días`} · {g.items.length} ítem(s)</span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {g.items.map((it, i) => (
                    <li key={i} className="flex justify-between gap-3 px-3 py-1.5 text-xs">
                      <span className="min-w-0 truncate text-slate-700">{it.descripcion}</span>
                      <span className="shrink-0 tabular-nums text-slate-500">falta {fmt(it.falta)} de {fmt(it.cantidad)}{it.estado === 'parcial' ? ' (parcial)' : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
