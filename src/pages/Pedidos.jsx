import { useMemo, useState } from 'react'
import { AlertTriangle, ShoppingCart, Truck, Clock, FilePlus2, FileSpreadsheet, Search, X, Wrench, Tractor, Car, CircleDot, Package, Droplet, Hammer, HardHat, ShieldAlert, Coffee, HelpCircle } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, KpiCard } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { usePlanPM } from '../hooks/useMantenimiento'
import { useKitsPM, useItemsAlmacen, useSolpeds } from '../hooks/useRepuestos'
import { useRepuestosBacklogs } from '../hooks/useBacklogs'
import { useHerramientas } from '../hooks/useHerramientas'
import { useNeuStock } from '../hooks/useNeumaticos'
import { useCoberturaData, calcular, resumen } from '../components/control/NeumaticosCobertura'
import { usePedidos, esUrgente } from '../components/control/PedidosAlmacen'
import { sumarRepuestos } from '../components/mantenimiento/formatoCartilla'
import { Solped, filaSolped } from '../components/almacen/Solped'
import PedidoPM, { conProximoPM } from '../components/pedidos/PedidoPM'
import { PorPedir } from '../components/pedidos/PorPedir'
import { EnCamino } from '../components/pedidos/EnCamino'
import { usePrecios } from '../hooks/usePrecios'
import { seguimiento } from '../lib/contraste'
import { esKitDe } from '../lib/kitsPM'
import { bajarExcel, sello } from '../lib/excelControl'
import { AREAS, TRAMOS, areaDe, areasPorCodigo, consolidar, enCamino, lineasDe, llantasEnCamino, plano, TIPOS_LLANTA } from '../lib/pedidos'

const HOY = () => new Date().toLocaleDateString('sv-SE')
const ORIGEN_PRECIO = { propio: 'Escrito a mano', catalogo: 'Catálogo', parecido: 'Estimado por productos parecidos' }
const dm = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '')
const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString('es-PE')
const ICONO = { volquetes: Truck, amarilla: Tractor, camionetas: Car, pm: Wrench, llanteria: CircleDot, consumibles: Package, lubricantes: Droplet, herramientas: Hammer, epp: HardHat, seguridad: ShieldAlert, admin: Coffee, otros: HelpCircle }
const COLOR_TRAMO = ['bg-amber-200', 'bg-amber-400', 'bg-amber-600', 'bg-amber-800'] // más oscuro = más tiempo esperando

// Todo lo que hay que pedir, venga de donde venga. Solo lee: la SOLPED se guarda en su editor.
function usePedidosTodos() {
  const { res, error } = usePedidos()
  const plan = usePlanPM(), kits = useKitsPM(), bl = useRepuestosBacklogs(), her = useHerramientas(), neu = useCoberturaData(), neuSt = useNeuStock()
  const listo = res && !plan.isLoading && !kits.isLoading && bl && !her.isLoading && !neu.isLoading && !neuSt.isLoading
  const fallas = [[plan.error, 'mantenimiento'], [kits.error, 'kits de PM'], [her.error, 'herramientas'], [neu.error || neuSt.error, 'neumáticos']].flatMap(([e, t]) => (e ? [t] : []))
  const { equipos, pmCounts } = plan
  const datos = useMemo(() => {
    if (!listo) return null
    const lineas = lineasDe(equipos), hoy = HOY()
    const camino = enCamino(res.solpeds, lineas, hoy)
    const areaCod = areasPorCodigo(res.solpeds, res.vigente, lineas)
    const kitDe = (e, t) => kits.data?.find((k) => esKitDe(k.descripcion, e, t))
    const pms = conProximoPM(equipos, pmCounts).filter((x) => x.ok && x.p.horasRest <= 150) // vencido, crítico o próximo (semáforo de Mantenimiento)
    const conKit = pms.filter((x) => kitDe(x.e, x.p.tipo))
    const dem = []
    // 1) PM que tocan, sin los que ya tienen kit armado
    for (const { e, p } of pms) {
      if (kitDe(e, p.tipo)) continue
      const h = Math.round(p.horasRest)
      for (const t of sumarRepuestos([{ equipo: e, tipo: p.tipo }]).filas) if (t.c) dem.push({ id: `pm${e.id}${t.c}`, origen: 'PM', codigo: t.c, desc: t.d, n: t.n, u: t.u, area: 'pm', eq: e.codigo, urgente: h < 30,
        nota: `${e.codigo} ${p.tipo} ×${fmt(t.n)} · ${h <= 0 ? `vencido ${-h} h` : `faltan ${h} h`}`, obs: `${p.tipo} ${e.codigo}`, pm: { equipo: e.codigo, pm: p.tipo, horometro: Math.round(e.horas_uso ?? 0) } })
    }
    // 2) Backlogs aprobados o solicitados sin SOLPED (mismo cruce que Seguimiento)
    const vivos = bl.filter((r) => ['aprobado', 'en_gestion'].includes(r.backlog.estado))
    const seg = seguimiento(vivos, res.solpeds, new Map(), [], res.vigente)
    for (const r of vivos) {
      if (seg.get(r.id)?.solped) continue
      dem.push({ id: `bl${r.id}`, origen: 'BACKLOG', codigo: r.codigo ?? '', desc: (r.descripcion ?? '').trim(), n: Number(r.cantidad) || 1, area: areaDe({ categoria: r.equipo, descripcion: r.descripcion }, lineas), eq: r.equipo,
        urgente: ['critica', 'alta'].includes(r.backlog.prioridad), porAprobar: r.backlog.estado !== 'aprobado',
        nota: `${r.equipo ?? 'Diverso'} ${dm(r.fecha)} · ${(r.backlog.descripcion ?? '').slice(0, 70)}`, obs: `BACKLOG ${dm(r.fecha)}` })
    }
    // 3) Almacén: con el consumo actual no llega a 30 días, o está en su mínimo
    for (const r of res.lista.filter(esUrgente)) {
      const porTexto = areaDe({ descripcion: r.descripcion }, lineas)
      dem.push({ id: `al${r.cod}`, origen: 'ALMACEN', codigo: r.codigo, desc: r.descripcion ?? '', n: r.c45, cobertura: r.cobertura, urgente: r.cobertura <= 15 && r.c30 > 0,
        area: areaCod.get(r.cod) ?? (porTexto !== 'otros' ? porTexto : areaDe({ categoria: r.equipos }, lineas)),
        nota: r.c30 > 0 ? `Consumo ${fmt(r.c45)} en 45 días · ${r.cobertura < 1 ? 'sin stock' : `alcanza ${Math.round(r.cobertura)} días`}` : `En su mínimo (${fmt(r.minimo)})`, obs: 'REPOSICION DE STOCK' })
    }
    // 4) Herramientas reportadas por el taller
    for (const h of her.data ?? []) {
      const a = areaDe({ descripcion: `${h.herramienta} ${h.descripcion ?? ''}` }, lineas)
      dem.push({ id: `he${h.id}`, origen: 'TALLER', desc: h.herramienta ?? '', n: 1, area: a === 'otros' ? 'herramientas' : a, nota: `Reportada ${dm(h.fecha)}${h.descripcion ? ` · ${h.descripcion.slice(0, 80)}` : ''}`, obs: 'REPORTE DE TALLER' })
    }
    // 5) Llantas: en retiro + las que llegan a retiro en 60 días − stock nuevo
    if (neu.data && neuSt.data) {
      const { llantas } = calcular(neu.data.historial, neu.data.equipos)
      for (const t of Object.keys(TIPOS_LLANTA)) {
        const st = neuSt.data[t]?.cantidad ?? 0, i = resumen(llantas, t, st)
        if (i.pedir > 0) dem.push({ id: `ll${t}`, origen: 'LLANTAS', desc: TIPOS_LLANTA[t].pedido, n: i.pedir, area: 'llanteria', urgente: i.tono === 'red', ps: llantasEnCamino(camino, t),
          nota: `${i.retiro} en retiro · ${i.p60} llegan a retiro en 60 días · stock nuevo ${st} (indica la medida)`, obs: 'COCADA' })
      }
    }
    const orden = (r) => (r.urgente ? 0 : 1e6) + Math.min(...r.dem.map((d) => d.cobertura ?? 999), 999)
    return { porPedir: consolidar(dem, res, hoy).sort((a, b) => orden(a) - orden(b)), camino, conKit }
  }, [listo, res, equipos, pmCounts, kits.data, bl, her.data, neu.data, neuSt.data])
  return { pen: res, datos, error, fallas }
}

export default function Pedidos() {
  const { pen, datos, error, fallas } = usePedidosTodos()
  const { items } = useItemsAlmacen()
  const borradores = (useSolpeds().data ?? []).filter((s) => s.cabecera?.emitida === false)
  const [tab, setTab] = useState('pedir') // 'pedir' | 'camino' | 'pm'
  const [area, setArea] = useState('')
  const [q, setQ] = useState('')
  const [urg, setUrg] = useState(false)
  const [tramo, setTramo] = useState('') // '' | 'r' (≤ 60 días) | 0..3
  const [sel, setSel] = useState(() => new Set())
  const [cant, setCant] = useState({}) // k → cantidad escrita; sin tocar vale lo que falta
  const [solped, setSolped] = useState(null)
  const precios = usePrecios([...(datos?.porPedir ?? []), ...(datos?.camino ?? []).flatMap((s) => s.items)])
  const precioDe = precios.listo && !precios.error ? precios.precioDe : null

  const porArea = useMemo(() => {
    const m = Object.fromEntries(AREAS.map((a) => [a.k, { pedir: 0, urg: 0, tramos: [0, 0, 0, 0], camino: 0 }]))
    for (const r of datos?.porPedir ?? []) { m[r.area].pedir++; if (r.urgente) m[r.area].urg++ }
    for (const s of datos?.camino ?? []) for (const it of s.items) { m[it.area].tramos[s.tramo]++; m[it.area].camino++ }
    return m
  }, [datos])
  const buscados = plano(q).split(/\s+/).filter(Boolean)
  const casa = (...t) => { const s = plano(t.join(' ')); return buscados.every((w) => s.includes(w)) }

  const pedir = (datos?.porPedir ?? []).filter((r) => (!area || r.area === area) && (!urg || r.urgente) && casa(r.cod, r.desc, r.eqs.join(' '), r.dem.map((d) => d.nota).join(' ')))
  const enTramo = (s) => tramo === '' || (tramo === 'r' ? s.tramo < 3 : s.tramo === tramo)
  const camino = (datos?.camino ?? []).filter(enTramo).flatMap((s) => {
    const its = s.items.filter((it) => (!area || it.area === area) && casa(s.numero, it.desc, it.cod, it.equipo))
    return its.length ? [{ ...s, items: its, pend: s.items.length }] : []
  })
  const cantDe = (r) => Number(cant[r.k] ?? r.falta) || 0
  const elegidos = (datos?.porPedir ?? []).filter((r) => sel.has(r.k) && cantDe(r) > 0)

  const nItems = (f) => (datos?.camino ?? []).reduce((n, s) => n + (f(s) ? s.items.length : 0), 0)
  const kpis = datos && { urg: datos.porPedir.filter((r) => r.urgente).length, pedir: datos.porPedir.length, rec: nItems((s) => s.tramo < 3), viejo: nItems((s) => s.tramo === 3) }
  const ir = (t, { u = false, tr = '' } = {}) => { setTab(t); setUrg(u); setTramo(tr) }
  const A = AREAS.find((a) => a.k === area)

  const nuevo = () => setSolped({ filas: [{ ...filaSolped('', '', 1), descripcion: '', categoria: A?.cat ?? '' }], avisos: [] })
  const generar = () => {
    const pms = new Map(elegidos.flatMap((r) => r.dem.flatMap((d) => (d.pm ? [[`${d.pm.equipo}|${d.pm.pm}`, d.pm]] : []))))
    setSolped({
      filas: elegidos.map((r) => ({ ...filaSolped(r.cod, r.desc, cantDe(r)), ...(r.cod ? {} : { descripcion: r.desc.toUpperCase() }), um: r.u,
        categoria: r.eqs.join(' / ') || AREAS.find((a) => a.k === r.area).cat, atencion: r.urgente ? 'URGENTE' : 'NORMAL', obs: [...new Set(r.dem.map((d) => d.obs))].join(' + ') })),
      avisos: elegidos.flatMap((r) => r.ps.map((p) => `${r.cod} ${r.desc} — ya en SOLPED N° ${p.numero} (${p.fecha ? p.fecha.slice(0, 10).split('-').reverse().join('/') : 'sin fecha'}), faltan ${fmt(p.falta)}`)),
      origen: pms.size ? [...pms.values()] : undefined,
    })
  }
  const nombre = (k) => AREAS.find((a) => a.k === k).nombre
  const COLS_COSTO = ['Precio unit. US$', 'Costo estimado US$', 'Origen del precio']
  const dos = (n) => Math.round(n * 100) / 100
  const costoXls = (cod, desc, n) => {
    if (!precioDe) return []
    const p = precioDe(cod, desc)
    return p ? [dos(p.precio), dos(p.precio * n), ORIGEN_PRECIO[p.de]] : ['', '', 'Sin precio']
  }
  const excel = () => bajarExcel(tab === 'pedir'
    ? [{ sheet: 'Por pedir', filas: [['Área', 'Código', 'Descripción', 'Urgente', 'Necesita', 'Stock', 'En camino', 'Falta pedir', 'Unidad', 'Equipos', 'Motivo', ...COLS_COSTO],
      ...pedir.map((r) => [nombre(r.area), r.cod, r.desc, r.urgente ? 'SÍ' : '', r.necesita, r.stock, r.tr, r.falta, r.u, r.eqs.join(', '), r.dem.map((d) => d.nota).join(' | '), ...costoXls(r.cod, r.desc, r.falta)])] }]
    : [{ sheet: 'En camino', filas: [['SOLPED', 'Fecha', 'Días', 'Área', 'Código', 'Descripción', 'Pedido', 'Recibido', 'Falta', 'Equipo / categoría', ...COLS_COSTO],
      ...camino.flatMap((s) => s.items.map((it) => [s.numero, s.fecha, s.dias, nombre(it.area), it.cod, it.desc, it.cantidad, it.recibido, it.falta, it.equipo, ...costoXls(it.cod, it.desc, it.falta)]))] }], `pedidos_${tab}_${sello()}.xlsx`)

  const visibles = AREAS.filter((a) => a.k !== 'otros' || porArea.otros.pedir + porArea.otros.camino > 0)
  const maxCamino = Math.max(1, ...visibles.map((a) => porArea[a.k].camino))

  return (
    <div className="p-4 md:p-5">
      <PageHeader title="Pedidos" subtitle="Lo que falta pedir y lo que está en camino, de todas las áreas"
        action={<Button className="min-h-11" onClick={nuevo}><FilePlus2 size={16} aria-hidden />Nuevo pedido{A ? ` · ${A.nombre}` : ''}</Button>} />

      {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">No se pudo leer el almacén: {error.message}. Recarga la página.</p>}
      {datos && fallas.length > 0 && <p role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">No se pudo leer {fallas.join(', ')}: la lista está incompleta.</p>}

      {kpis && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard icon={AlertTriangle} tone="red" label="Urgentes por pedir" value={kpis.urg} sub="PM, backlog o sin stock" onClick={() => ir('pedir', { u: true })} active={tab === 'pedir' && urg} />
          <KpiCard icon={ShoppingCart} tone="emerald" label="Por pedir" value={kpis.pedir} sub="menos stock y tránsito" onClick={() => ir('pedir')} active={tab === 'pedir' && !urg} />
          <KpiCard icon={Truck} tone="sky" label="En camino" value={kpis.rec} sub="ítems, hasta 60 días" onClick={() => ir('camino', { tr: 'r' })} active={tab === 'camino' && tramo === 'r'} />
          <KpiCard icon={Clock} tone="amber" label="Más de 60 días sin llegar" value={kpis.viejo} sub="confirmar o anular" onClick={() => ir('camino', { tr: 3 })} active={tab === 'camino' && tramo === 3} />
        </div>
      )}

      <div className="mb-4 flex max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 sm:inline-flex" role="group" aria-label="Vista de pedidos">
        {[['pedir', 'Por pedir'], ['camino', 'En camino'], ['pm', 'PM por equipo']].map(([k, t]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => ir(k)}
            className={`min-h-11 flex-1 whitespace-nowrap rounded-md px-3 text-sm font-medium sm:px-5 ${tab === k ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{t}</button>
        ))}
      </div>

      {tab === 'pm' ? <PedidoPM pen={pen} /> : !datos ? !error && <Card className="text-sm text-slate-500">Cruzando PM, backlogs, almacén, herramientas y llantas…</Card> : (<>
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          <span className="font-medium">Barra: ítems pedidos que no han llegado, por días de espera</span>
          {TRAMOS.map(([t], i) => <span key={t} className="inline-flex items-center gap-1.5"><span className={`size-2.5 rounded-sm ${COLOR_TRAMO[i]}`} aria-hidden />{t}</span>)}
        </div>
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-6">
          {visibles.map((a) => {
            const Icon = ICONO[a.k], x = porArea[a.k], on = area === a.k
            return (
              <button key={a.k} type="button" aria-pressed={on} onClick={() => setArea(on ? '' : a.k)}
                title={TRAMOS.map(([t], i) => `${t}: ${x.tramos[i]}`).join('\n')}
                className={`flex flex-col rounded-xl border bg-white p-3 text-left transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${on ? 'border-emerald-600 ring-2 ring-emerald-500' : 'border-slate-200 hover:border-slate-300'}`}>
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Icon size={18} className="shrink-0 text-slate-500" aria-hidden /><span className="min-w-0 leading-tight">{a.nombre}</span></span>
                <span className="mt-auto flex items-baseline gap-1.5 pt-2">
                  <b className={`text-2xl tabular-nums ${x.pedir ? 'text-slate-900' : 'text-slate-400'}`}>{x.pedir}</b>
                  <span className="text-xs text-slate-600">por pedir{x.urg > 0 && <span className="font-medium text-red-600"> · {x.urg} urg.</span>}</span>
                </span>
                <span className="mt-1 flex h-2 gap-0.5" aria-hidden>
                  {x.tramos.map((n, i) => n > 0 && <span key={i} className={`h-2 min-w-1 rounded-sm ${COLOR_TRAMO[i]}`} style={{ width: `${(n / maxCamino) * 100}%` }} />)}
                </span>
                <span className="mt-1 text-xs text-slate-600">{x.camino} sin llegar</span>
              </button>
            )
          })}
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-60">
            <span className="sr-only">Buscar</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'pedir' ? 'Buscar código, repuesto o equipo' : 'Buscar N° de SOLPED, código, repuesto o equipo'}
              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </label>
          {(area || q || urg || tramo !== '') && <Button variant="outline" className="min-h-11" onClick={() => { setArea(''); setQ(''); setUrg(false); setTramo('') }}><X size={16} aria-hidden />Quitar filtros</Button>}
          <Button variant="outline" className="min-h-11" onClick={excel} disabled={!(tab === 'pedir' ? pedir : camino).length}><FileSpreadsheet size={16} aria-hidden />Excel</Button>
        </div>

        {precios.error ? <p role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">No se pudieron leer los precios: no se muestran costos. El resto de la página funciona.</p>
          : <p className="mb-2 text-xs text-slate-600">{precios.listo ? 'Costos estimados con precio de catálogo o escrito a mano, no de factura.' : 'Calculando costos…'}</p>}

        {tab === 'pedir'
          ? <PorPedir filas={pedir} iconos={ICONO} sel={sel} setSel={setSel} cant={cant} setCant={setCant} elegidos={elegidos} generar={generar} conKit={datos.conKit} borradores={borradores} cantDe={cantDe} precioDe={precioDe} />
          : <EnCamino key={`${area}|${tramo}|${q}`} solpeds={camino} tramo={tramo} setTramo={setTramo} precioDe={precioDe} />}
      </>)}

      {solped && <Solped items={items} prellenado={solped} onClose={() => setSolped(null)} />}
    </div>
  )
}
