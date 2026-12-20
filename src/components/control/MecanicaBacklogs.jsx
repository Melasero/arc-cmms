// Centro de Control · Mecánica y backlogs (solo lectura)
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PackageCheck, PackageX, Clock, Wrench, ClipboardList, FileSpreadsheet } from 'lucide-react'
import { Card, CardHeader, KpiCard, StatusDot } from '../ui/Card'
import { useRepuestosBacklogs, useSeguimiento } from '../../hooks/useBacklogs'
import { usePlanPM, calcNextPM, ultimosEngrases, estadoEngrase } from '../../hooks/useMantenimiento'
import { useOrdenes } from '../../hooks/useOrdenes'
import { useGdsDe, useKitsPM } from '../../hooks/useRepuestos'
import { usePedidos } from './PedidosAlmacen'
import { cartillaDe } from '../../data/cartillasPM'
import { claveStock } from '../mantenimiento/formatoCartilla'
import { esKitDe } from '../../lib/kitsPM'
import { normCodigo } from '../../lib/repuestos'
import { bajarExcel, sello } from '../../lib/excelControl'

const CERRADOS = ['resuelto', 'cancelado', 'ejecutado']
const DISPONIBLES = ['entregado', 'llego', 'almacen']
const hoyISO = () => new Date().toLocaleDateString('sv')
const diasDesde = (f) => f ? Math.max(0, Math.floor((Date.now() - new Date(String(f).slice(0, 10) + 'T12:00:00')) / 864e5)) : null

function Fila({ to, children, right }) {
  return (
    <Link to={to} className="flex items-center justify-between gap-3 py-2 px-1 border-b border-slate-100 last:border-0 hover:bg-slate-50 rounded text-sm">
      <span className="min-w-0 flex-1">{children}</span>
      <span className="shrink-0 text-right">{right}</span>
    </Link>
  )
}

function Lista({ titulo, tone, items, vacio, render }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2 mb-2">
        <StatusDot tone={tone}>{titulo}</StatusDot>
        <span className="text-xs text-slate-500">{items.length}</span>
      </div>
      {items.length === 0 ? <p className="text-xs text-slate-400 py-2">{vacio}</p>
        : <div className="max-h-80 overflow-y-auto">{items.map(render)}</div>}
    </div>
  )
}

const fmtD = (f) => f ? f.slice(8, 10) + '/' + f.slice(5, 7) : '—'
const txtEngrase = (x) => (x.dias == null ? '—' : x.dias < 0 ? `Atrasado ${-x.dias} d` : x.dias === 0 ? 'Toca hoy' : `Al día · en ${x.dias} d`) + (x.real ? '' : ' (Proyectado)')

const todos = () => true
// pasa(codigo): filtro global de estado + equipo; pasaEq: solo equipo (PM ya excluye fuera de servicio)
export default function MecanicaBacklogs({ pasa = todos, pasaEq = todos, onResumen, onHoja, sufijo = '' }) {
  const reps = useRepuestosBacklogs()
  const seg = useSeguimiento(reps)
  const pm = usePlanPM()
  const ots = useOrdenes()

  const bl = useMemo(() => {
    if (!reps || !seg) return null
    const abiertos = reps.filter(r => !CERRADOS.includes(r.backlog.estado) && pasa(r.equipo))
    const porBl = new Map()
    for (const r of abiertos) {
      const g = porBl.get(r.backlog_id) ?? { b: r.backlog, reps: [] }
      g.reps.push(r); porBl.set(r.backlog_id, g)
    }
    const estado = (r) => seg.get(r.id)?.estado ?? 'sin'
    const conteo = {}
    for (const r of abiertos) conteo[estado(r)] = (conteo[estado(r)] ?? 0) + 1
    const ejecutar = [...porBl.values()].filter(g => g.reps.every(r => DISPONIBLES.includes(estado(r))))
      .map(g => ({ ...g, dias: diasDesde(g.b.fecha) })).sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0))
    const faltaPedir = abiertos.filter(r => estado(r) === 'sin').map(r => ({ r, dias: diasDesde(r.fecha) })).sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0))
    const pedidos = abiertos.filter(r => estado(r) === 'pedido').map(r => ({ r, solped: seg.get(r.id)?.solped, dias: diasDesde(seg.get(r.id)?.solped?.fecha ?? r.fecha) }))
      .sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0))
    return { nBl: porBl.size, conteo, ejecutar, faltaPedir, pedidos }
  }, [reps, seg, pasa])

  const pmLista = useMemo(() => {
    const { equipos, pmCounts } = pm
    const hoy = hoyISO()
    const filas = equipos.filter(e => e.estado !== 'fuera_servicio' && e.horas_uso != null && pasaEq(e.codigo)).flatMap(e => {
      const c = calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, e.ultimo_pm_num ?? pmCounts[e.id] ?? 0, e.linea)
      return c.horasRest <= 150 ? [{ e, ...c, reps: cartillaDe(e, c.tipo)?.repuestos || [] }] : []
    }).sort((a, b) => a.horasRest - b.horasRest)
    // Engrase: real si hay OT "ENGRASE GENERAL" (o PM en amarilla), si no la proyección. Atrasados primero.
    const ult = ultimosEngrases(pm.pmHechos, equipos)
    const engrase = equipos.filter(e => e.estado === 'operativo' && pasaEq(e.codigo))
      .map(e => ({ e, ...estadoEngrase(e, equipos, ult[e.id], hoy) }))
      .sort((a, b) => (a.dias ?? 99) - (b.dias ?? 99) || a.e.codigo.localeCompare(b.e.codigo))
    return { filas, engrase }
  }, [pm.equipos, pm.pmCounts, pm.pmHechos, pasaEq])

  // Kit del PM: mismo cruce que /campo (cartilla vs stock, cada equipo por separado). Solo lectura.
  const gds = useGdsDe(pmLista.filas.flatMap(x => x.reps.filter(r => r.c).flatMap(r => [r.c.trim(), claveStock(r.c)])))
  const kits = useKitsPM().data
  const pend = usePedidos().res?.pend
  const kitDe = useMemo(() => {
    // sin códigos la consulta queda apagada (idle): stock vacío
    const datos = gds.data ?? (gds.fetchStatus === 'idle' && !gds.isError ? [] : null)
    if (!datos || !kits) return null
    const stock = new Map()
    for (const g of datos) stock.set(claveStock(g.codigo_norm), (stock.get(claveStock(g.codigo_norm)) || 0) + (g.stock_gds || 0))
    return new Map(pmLista.filas.map(({ e, tipo, reps }) => {
      const kit = kits.find(k => esKitDe(k.descripcion, e, tipo))
      const faltan = reps.map(r => ({ ...r, st: stock.get(claveStock(r.c)) || 0 })).filter(r => r.st < r.n)
      return [e.id, { kit, faltan: kit ? [] : faltan, sinCartilla: !reps.length && !kit }]
    }))
  }, [gds.data, gds.fetchStatus, gds.isError, kits, pmLista.filas])
  const kitsInc = kitDe ? [...kitDe.values()].filter(k => k.faltan.length).length : undefined
  const [abierto, setAbierto] = useState(null)

  const otsInfo = useMemo(() => {
    if (!ots.data) return null
    const ab = ots.data.filter(o => (o.estado === 'abierta' || o.estado === 'en_proceso') && pasa(o.equipo?.codigo))
    const por = new Map()
    for (const o of ab) {
      const k = o.equipo?.codigo ?? '—'
      const g = por.get(k) ?? { cod: k, n: 0, viejas: 0 }
      g.n++
      if ((diasDesde(o.fecha_apertura) ?? 0) > 3) g.viejas++
      por.set(k, g)
    }
    const equipos = [...por.values()].sort((a, b) => b.viejas - a.viejas || b.n - a.n)
    return { total: ab.length, viejas: equipos.reduce((s, g) => s + g.viejas, 0), equipos, ab }
  }, [ots.data, pasa])

  // números para la barra de guardia de arriba
  const ejecutar = bl?.ejecutar.length, falta7 = bl?.faltaPedir.filter(x => x.dias > 7).length
  const pmVenc = pmLista.filas.filter(x => x.horasRest <= 0).length, pm50 = pmLista.filas.filter(x => x.horasRest > 0 && x.horasRest <= 50).length
  const engrAtr = pmLista.engrase.filter(x => x.real && x.dias < 0).length // solo registros reales
  useEffect(() => { onResumen?.('mec', bl ? { ejecutar, falta7, pmVenc, pm50, kitsInc, engrAtr } : null) }, [onResumen, bl, ejecutar, falta7, pmVenc, pm50, kitsInc, engrAtr])

  // Hojas del Excel: lo mismo que se ve en pantalla con el filtro activo
  const hojaBl = useMemo(() => bl && otsInfo && [
    ['Lista', 'Equipo', 'Descripción / repuesto', 'Cantidad', 'SOLPED', 'Días'],
    ...bl.ejecutar.map(g => ['Ya se puede ejecutar', g.b.equipo?.codigo ?? '—', g.b.descripcion || 'Sin descripción', '', '', g.dias]),
    ...bl.faltaPedir.map(({ r, dias }) => ['Falta pedir', r.equipo ?? '—', r.descripcion || r.codigo, r.cantidad ?? 1, 'SIN PEDIR', dias]),
    ...bl.pedidos.map(({ r, solped, dias }) => ['Pedido esperando', r.equipo ?? '—', r.descripcion || r.codigo, r.cantidad ?? 1, solped?.numero ?? '—', dias]),
    ...otsInfo.ab.map(o => ['OT abierta', o.equipo?.codigo ?? '—', o.titulo || o.descripcion || '', '', '', diasDesde(o.fecha_apertura)]),
  ], [bl, otsInfo])
  const hojaPm = useMemo(() => {
    const estado = (h) => (h <= 0 ? 'Vencido' : h <= 50 ? '≤ 50 h' : '51–150 h')
    const kitTxt = (k) => (!k ? '' : k.sinCartilla ? 'Sin cartilla' : !k.faltan.length ? `Kit completo${k.kit ? ' (kit armado)' : ''}` : `Faltan ${k.faltan.length} repuestos`)
    const faltan = pmLista.filas.flatMap(({ e }) => (kitDe?.get(e.id)?.faltan ?? []).map(r => {
      const ps = pend?.get(normCodigo(r.c)) ?? pend?.get(claveStock(r.c)) ?? []
      return [e.codigo, r.c, r.d, `${r.n} ${r.u ?? ''}`.trim(), r.st, ps.length ? ps.map(p => `SOLPED N° ${p.numero} (faltan ${p.falta})`).join(', ') : 'SIN PEDIR']
    }))
    return [
      ['Equipo', 'Tipo', 'Horas restantes', 'Estado', 'Kit'],
      ...pmLista.filas.map(({ e, horasRest, tipo }) => [e.codigo, tipo, Math.round(horasRest), estado(horasRest), kitTxt(kitDe?.get(e.id))]),
      ...(faltan.length ? [[], ['Repuestos que faltan'], ['Equipo', 'Código', 'Descripción', 'Necesita', 'Stock', 'SOLPED'], ...faltan] : []),
      [], ['Engrase'], ['Equipo', 'Último engrase', 'Hace (días)', 'Próximo', 'Estado'],
      ...pmLista.engrase.map(x => [x.e.codigo, x.real ? x.ultimo : '', x.real ? x.hace : '', x.prox ?? '', txtEngrase(x)]),
    ]
  }, [pmLista.filas, pmLista.engrase, kitDe, pend])
  useEffect(() => { if (hojaBl) onHoja?.('backlogs', hojaBl) }, [onHoja, hojaBl])
  useEffect(() => { onHoja?.('pm', hojaPm) }, [onHoja, hojaPm])
  const excel = () => bajarExcel([{ sheet: 'Backlogs y OTs', filas: hojaBl }, { sheet: 'PM próximos', filas: hojaPm }], `Mecanica_backlogs_${sello()}${sufijo}.xlsx`)

  const c = bl?.conteo ?? {}
  return (
    <div className="space-y-4">
      <div id="sec-backlogs" className="scroll-mt-40"><Card>
        <CardHeader title="Backlogs ↔ repuestos" subtitle="Backlogs abiertos cruzados con SOLPED, almacén y entregas"
          action={<button type="button" onClick={excel} disabled={!hojaBl} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-50"><FileSpreadsheet size={14} />Excel</button>} />
        {!bl ? <p className="text-sm text-slate-500">Cargando…</p> : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <KpiCard icon={ClipboardList} label="Backlogs abiertos" value={bl.nBl} tone="slate" />
              <KpiCard icon={PackageCheck} label="Ya se puede ejecutar" value={bl.ejecutar.length} tone="emerald" />
              <KpiCard icon={PackageX} label="Falta pedir" value={c.sin ?? 0} tone="red" sub="repuestos" alert={(c.sin ?? 0) > 0} />
              <KpiCard icon={Clock} label="Pedido, esperando" value={c.pedido ?? 0} tone="amber" sub={`parcial ${c.parcial ?? 0}`} />
            </div>
            <p className="text-xs text-slate-500">
              Repuestos: entregado {c.entregado ?? 0} · llegó {c.llego ?? 0} · en almacén {c.almacen ?? 0} · parcial {c.parcial ?? 0} · pedido {c.pedido ?? 0} · sin pedir {c.sin ?? 0}
            </p>
            <div className="grid lg:grid-cols-3 gap-5">
              <Lista titulo="YA SE PUEDE EJECUTAR" tone="emerald" items={bl.ejecutar} vacio="Ningún backlog con todos sus repuestos disponibles"
                render={g => (
                  <Fila key={g.b.id} to="/backlogs" right={<span className="text-xs text-slate-500">{g.dias ?? '—'} d</span>}>
                    <b className="text-slate-800">{g.b.equipo?.codigo ?? '—'}</b>
                    <span className="block text-slate-600 truncate">{g.b.descripcion || 'Sin descripción'}</span>
                  </Fila>
                )} />
              <Lista titulo="FALTA PEDIR" tone="red" items={bl.faltaPedir} vacio="Todo está pedido o en almacén"
                render={({ r, dias }) => (
                  <Fila key={r.id} to="/backlogs" right={<span className={`text-xs ${dias > 7 ? 'font-bold text-red-600' : 'text-slate-500'}`}>{dias ?? '—'} d</span>}>
                    <b className="text-slate-800">{r.equipo ?? '—'}</b> <span className="text-slate-500">× {r.cantidad ?? 1}</span>
                    <span className="block text-slate-600 truncate">{r.descripcion || r.codigo}</span>
                  </Fila>
                )} />
              <Lista titulo="PEDIDO Y ESPERANDO" tone="amber" items={bl.pedidos} vacio="Sin repuestos esperando"
                render={({ r, solped, dias }) => (
                  <Fila key={r.id} to="/backlogs" right={<span className="text-xs text-slate-500">{dias ?? '—'} d</span>}>
                    <b className="text-slate-800">{r.equipo ?? '—'}</b> <span className="text-slate-500">SOLPED {solped?.numero ?? '—'}</span>
                    <span className="block text-slate-600 truncate">{r.descripcion || r.codigo}</span>
                  </Fila>
                )} />
            </div>
          </div>
        )}
      </Card></div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div id="sec-pm" className="scroll-mt-40"><Card>
          <CardHeader title="Mecánica — PM" subtitle="PM vencido o con 150 h o menos (en gris de 51 a 150 h) · kit cruzado con almacén · no aplica a fuera de servicio" />
          {pm.isLoading ? <p className="text-sm text-slate-500">Cargando…</p> : (
            <div className="space-y-4">
              <Lista titulo="PM por hacer" tone="red" items={pmLista.filas} vacio="Sin PM próximos"
                render={({ e, horasRest, tipo }) => {
                  const k = kitDe?.get(e.id), lejos = horasRest > 50
                  return (
                    <div key={e.id} className={`border-b border-slate-100 last:border-0 ${lejos ? 'opacity-60' : ''}`}>
                      <div className="flex items-center justify-between gap-3 py-2 px-1 text-sm">
                        <Link to="/mantenimiento" className="min-w-0 flex-1 hover:underline"><b className="text-slate-800">{e.codigo}</b> <span className="text-slate-500">{tipo}</span></Link>
                        {!k ? <span className="text-xs text-slate-400">kit…</span>
                          : k.sinCartilla ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500">Sin cartilla</span>
                          : !k.faltan.length ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700" title={k.kit ? k.kit.descripcion : undefined}>Kit completo{k.kit ? ' (kit armado)' : ''}</span>
                          : <button type="button" onClick={() => setAbierto(abierto === e.id ? null : e.id)} aria-expanded={abierto === e.id}
                              className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700 hover:bg-red-200 cursor-pointer">
                              Faltan {k.faltan.length} repuesto{k.faltan.length > 1 ? 's' : ''} {abierto === e.id ? '▴' : '▾'}</button>}
                        <span className={`shrink-0 w-24 text-right text-xs font-semibold ${horasRest <= 0 ? 'text-red-600' : lejos ? 'text-slate-500' : 'text-amber-600'}`}>
                          {horasRest <= 0 ? `vencido ${Math.round(-horasRest)} h` : `faltan ${Math.round(horasRest)} h`}
                        </span>
                      </div>
                      {abierto === e.id && k?.faltan.length > 0 && (
                        <ul className="mb-2 ml-2 rounded-lg bg-red-50/60 px-3 py-1 text-xs">
                          {k.faltan.map((r, i) => {
                            const ps = pend?.get(normCodigo(r.c)) ?? pend?.get(claveStock(r.c)) ?? []
                            return (
                              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1 border-b border-red-100 last:border-0">
                                <span className="min-w-0"><span className="font-mono text-slate-700">{r.c}</span> <span className="text-slate-600">{r.d}</span></span>
                                <span className="whitespace-nowrap tabular-nums text-slate-600">necesita {r.n} {r.u} · stock {r.st} · {ps.length
                                  ? <b className="text-amber-700">{ps.map(p => `SOLPED N° ${p.numero} (faltan ${p.falta})`).join(', ')}</b>
                                  : <b className="text-red-700">SIN PEDIR</b>}</span>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </div>
                  )
                }} />
              <Lista titulo="Engrase" tone="sky" items={pmLista.engrase} vacio="Ningún equipo operativo"
                render={x => (
                  <Fila key={x.e.id} to="/mantenimiento" right={<span className={`text-xs font-semibold ${!x.real ? 'text-slate-400' : x.dias < 0 ? 'text-red-600' : x.dias === 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{txtEngrase(x)}</span>}>
                    <b className="text-slate-800">{x.e.codigo}</b> <span className="text-slate-500">{x.e.nombre}</span>
                    <span className="block text-xs text-slate-500">{x.real ? `Último ${fmtD(x.ultimo)} · hace ${x.hace} d` : 'Sin registro real'}</span>
                  </Fila>
                )} />
            </div>
          )}
        </Card></div>

        <Card>
          <CardHeader title="OTs abiertas" subtitle="Abiertas o en proceso; en rojo las de más de 3 días" />
          {!otsInfo ? <p className="text-sm text-slate-500">Cargando…</p> : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <KpiCard icon={Wrench} label="OTs abiertas" value={otsInfo.total} tone="sky" />
                <KpiCard icon={Clock} label="Más de 3 días" value={otsInfo.viejas} tone="red" alert={otsInfo.viejas > 0} />
              </div>
              <Lista titulo="Por equipo" tone="slate" items={otsInfo.equipos} vacio="Sin OTs abiertas"
                render={g => (
                  <Fila key={g.cod} to="/ordenes" right={<span className={`text-xs ${g.viejas ? 'font-bold text-red-600' : 'text-slate-500'}`}>{g.viejas ? `${g.viejas} > 3 d` : ''}</span>}>
                    <b className="text-slate-800">{g.cod}</b> <span className="text-slate-500">{g.n} OT</span>
                  </Fila>
                )} />
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
