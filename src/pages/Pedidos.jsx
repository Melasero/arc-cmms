import { useMemo, useState } from 'react'
import { FilePlus2, PackageCheck, AlertTriangle, ClipboardList } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, StatusDot } from '../components/ui/Card'
import { Select } from '../components/ui/Input'
import { Button } from '../components/ui/Button'
import { usePlanPM, calcNextPM } from '../hooks/useMantenimiento'
import { useKitsPM, useItemsAlmacen, useSolpeds } from '../hooks/useRepuestos'
import { useRepuestosBacklogs } from '../hooks/useBacklogs'
import { seguimiento } from '../lib/contraste'
import { usePendientes } from '../components/control/PedidosAlmacen'
import { Solped, filaSolped } from '../components/almacen/Solped'
import { CARTILLAS, modeloDe, cartillaDe } from '../data/cartillasPM'
import { esKitDe } from '../lib/kitsPM'
import { normCodigo } from '../lib/repuestos'

const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('es-PE')
const dm = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '')

// Pedido del mantenimiento: equipo → PM → cartilla vs stock → SOLPED. Solo lee stock; la SOLPED se guarda en su editor.
export default function Pedidos() {
  const { equipos, pmCounts } = usePlanPM()
  const { items } = useItemsAlmacen()
  const kits = useKitsPM().data
  const pen = usePendientes().res
  const blReps = useRepuestosBacklogs()
  const solApp = useSolpeds().data
  const [descontar, setDescontar] = useState(true) // restar lo que ya viene en SOLPED
  const [eqId, setEqId] = useState('')
  const [tipoSel, setTipoSel] = useState('')
  const [cant, setCant] = useState({}) // código → cantidad a pedir (texto)
  const [sel, setSel] = useState(() => new Set())
  const [solped, setSolped] = useState(null)
  const [marcado, setMarcado] = useState(false) // ya se propuso la selección para este equipo/PM

  const lista = useMemo(() => equipos.filter((e) => e.estado !== 'fuera_servicio').sort((a, b) => a.codigo.localeCompare(b.codigo)), [equipos])
  const e = lista.find((x) => x.id === eqId)
  const prox = e && e.horas_uso != null ? calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, e.ultimo_pm_num ?? pmCounts[e.id] ?? 0, e.linea) : null
  const tipos = e ? Object.keys(CARTILLAS[modeloDe(e)] ?? {}) : []
  const tipo = tipoSel || prox?.tipo || tipos[0] || ''
  const reps = useMemo(() => (e && tipo ? cartillaDe(e, tipo)?.repuestos ?? [] : []).filter((r) => r.c), [e, tipo])
  const kit = e && kits?.find((k) => esKitDe(k.descripcion, e, tipo))

  // Cartilla y backlogs aprobados vs almacén por código vigente. A pedir = lo acumulado del código + mínimo − stock − en tránsito,
  // repartido fila a fila: el stock se usa primero en el PM y lo que sobra en el backlog (no se cuenta dos veces)
  const filas = useMemo(() => {
    if (!pen || !e || !blReps) return null
    const usado = new Map(), asignado = new Map()
    const fila = (k, origen, c, d, n, u) => {
      const cn = normCodigo(c)
      if (!cn) return { k, origen, c: '', cod: '', desc: d, n, u, st: null, min: 0, tr: 0, ps: [], falta: n } // backlog sin código
      const s = pen.stockDe(c), ps = pen.pend.get(s.cod) ?? [], tr = ps.reduce((a, p) => a + p.falta, 0)
      const nuevo = s.cod !== cn // código viejo: se pide el vigente
      const tot = (usado.get(s.cod) ?? 0) + n
      const acum = Math.max(0, Math.ceil(tot + s.minimo - s.stock - (descontar ? tr : 0)))
      const falta = acum - (asignado.get(s.cod) ?? 0)
      usado.set(s.cod, tot); asignado.set(s.cod, acum)
      return { k, origen, c, clave: s.cod, cod: nuevo ? s.codigo : c.trim(), desc: nuevo && s.descripcion ? s.descripcion : d, nuevo, n, u, st: s.stock, min: s.minimo, tr, ps, falta }
    }
    const pm = reps.map((r, i) => fila(`pm${i}`, tipo, r.c, r.d, r.n, r.u))
    // backlogs aprobados del equipo cuyo repuesto aún no está en una SOLPED emitida (mismo cruce que Seguimiento, sin vales)
    const mios = blReps.filter((r) => r.equipo === e.codigo && r.backlog.estado === 'aprobado')
    const seg = seguimiento(mios, pen.solpeds, new Map(), [], pen.vigente)
    const bl = mios.filter((r) => !seg.get(r.id)?.solped)
      .map((r) => ({ ...fila(`bl${r.id}`, 'BACKLOG', r.codigo ?? '', r.descripcion ?? '', Number(r.cantidad) || 1, 'UND'), fecha: r.fecha, motivo: r.backlog.descripcion }))
    return { pm, bl }
  }, [pen, e, blReps, reps, tipo, descontar])
  const todas = filas ? [...filas.pm, ...filas.bl] : []

  // SOLPED ya hecha (emitida o borrador) para este equipo y PM en el ciclo actual: pedida con horómetro posterior al último PM
  const dupl = e && tipo ? (solApp ?? []).flatMap((x) => (x.cabecera?.origen ?? [])
    .filter((o) => o.equipo === e.codigo && o.pm === tipo && (e.ultima_hora_pm == null || o.horometro > e.ultima_hora_pm))
    .map((o) => ({ x, o }))) : []

  // al cambiar equipo/PM: marcar lo que falta (si hay kit armado, nada del PM) y proponer la falta como cantidad
  const elegir = (id, t) => {
    setEqId(id); setTipoSel(t); setSel(new Set()); setCant({}); setMarcado(false)
  }
  const cambiarDescontar = (v) => { setDescontar(v); setMarcado(false) } // vuelve a proponer las cantidades
  if (filas && kits && !marcado) {
    setMarcado(true)
    setSel(new Set([...(kit ? [] : filas.pm), ...filas.bl].filter((r) => r.falta > 0).map((r) => r.k)))
    setCant(Object.fromEntries(todas.map((r) => [r.k, String(r.falta || r.n)])))
  }
  const toggle = (k) => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  const elegidos = todas.filter((r) => sel.has(r.k) && Number(cant[r.k]) > 0)

  // Una fila por código vigente: PM y backlog del mismo código se suman ("PM2 + BACKLOG 18/12"); sin código, fila propia
  const generar = () => {
    const grupos = new Map()
    for (const r of elegidos) {
      const etq = r.origen === 'BACKLOG' ? `BACKLOG ${dm(r.fecha)}` : r.origen
      const g = grupos.get(r.clave ?? r.k)
      if (g) { g.cantidad += Number(cant[r.k]); if (!g.obs.includes(etq)) g.obs.push(etq) }
      else grupos.set(r.clave ?? r.k, { r, cantidad: Number(cant[r.k]), obs: [etq] })
    }
    const gs = [...grupos.values()]
    setSolped({
      filas: gs.map(({ r, cantidad, obs }) => ({ ...filaSolped(r.cod, r.desc, cantidad), ...(r.cod ? {} : { descripcion: r.desc.toUpperCase() }),
        categoria: e.codigo, um: r.u || 'UND', obs: obs.join(' + ') })),
      avisos: gs.flatMap(({ r }) => r.ps.map((p) => `${r.cod} ${r.desc} — ya en SOLPED N° ${p.numero}, faltan ${fmt(p.falta)}`)),
      origen: elegidos.some((r) => r.origen !== 'BACKLOG') ? [{ equipo: e.codigo, pm: tipo, horometro: Math.round(e.horas_uso ?? 0) }] : undefined,
    })
  }

  const celdas = (r) => (<>
    <td className="py-1.5 pr-2"><input type="checkbox" className="size-5" aria-label={`Pedir ${r.cod || r.desc}`} checked={sel.has(r.k)} onChange={() => toggle(r.k)} /></td>
    <td className="py-1.5 pr-2 font-mono text-xs">
      {r.cod || <span className="font-sans text-slate-400">sin código</span>}{r.nuevo && <span className="block font-sans text-[11px] text-amber-700">antes {r.c}</span>}
    </td>
    <td className="py-1.5 pr-2">{r.desc}{r.motivo && <span className="block text-[11px] text-slate-500">{dm(r.fecha)} · {r.motivo.slice(0, 60)}</span>}</td>
    <td className="py-1.5 pr-2 text-right">{r.n} {r.u}</td>
    <td className="py-1.5 pr-2 text-right">{r.st == null ? '—' : fmt(r.st)}</td>
    <td className="py-1.5 pr-2 text-right">
      {r.tr > 0 ? <span className="inline-flex items-center gap-1 text-amber-700" title={r.ps.map((p) => `SOLPED N° ${p.numero}: faltan ${fmt(p.falta)}`).join('\n')}>
        <AlertTriangle size={12} aria-hidden />{fmt(r.tr)} <span className="text-xs">(N° {r.ps.map((p) => p.numero).join(', ')})</span></span> : '—'}
    </td>
    <td className="py-1.5 pr-2 text-right">{r.min > 0 ? fmt(r.min) : '—'}</td>
    <td className="py-1.5 pr-2">
      {r.falta > 0 ? <StatusDot tone="red">Faltan {r.falta}</StatusDot>
        : r.st >= r.n ? <StatusDot tone="emerald">Completo</StatusDot> : <StatusDot tone="amber">Cubierto en tránsito</StatusDot>}
    </td>
    <td className="py-1.5 pr-2">
      <input type="number" min="0" value={cant[r.k] ?? ''} aria-label={`Cantidad ${r.cod || r.desc}`}
        onChange={(ev) => setCant((m) => ({ ...m, [r.k]: ev.target.value }))}
        className="w-20 rounded border border-slate-300 px-2 py-1 text-right" />
    </td>
  </>)
  const cabeza = (lista, extra) => (
    <thead className="text-left text-xs text-slate-500 border-b">
      <tr>
        <th className="py-2 pr-2 w-8"><input type="checkbox" className="size-5" aria-label={`Marcar todos ${extra}`} checked={lista.every((r) => sel.has(r.k))}
          onChange={(ev) => setSel((s) => { const n = new Set(s); for (const r of lista) { if (ev.target.checked) n.add(r.k); else n.delete(r.k) } return n })} /></th>
        <th className="py-2 pr-2">Código</th><th className="py-2 pr-2">Descripción</th>
        <th className="py-2 pr-2 text-right">{extra === 'backlog' ? 'Backlog' : 'Cartilla'}</th><th className="py-2 pr-2 text-right">Stock</th>
        <th className="py-2 pr-2 text-right">En tránsito</th><th className="py-2 pr-2 text-right">Mín.</th>
        <th className="py-2 pr-2">Estado</th><th className="py-2 pr-2 w-24">A pedir</th>
      </tr>
    </thead>
  )

  return (
    <div>
      <PageHeader title="Pedidos" subtitle="Pedido del mantenimiento preventivo por equipo → SOLPED directa" />
      <Card className="p-5 mb-4">
        <div className="grid gap-3 sm:grid-cols-2 max-w-2xl">
          <Select label="Equipo" value={eqId} onChange={(ev) => elegir(ev.target.value, '')}>
            <option value="">Elegir equipo…</option>
            {lista.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nombre}</option>)}
          </Select>
          {e && (
            <Select label="Mantenimiento" value={tipo} onChange={(ev) => elegir(eqId, ev.target.value)} disabled={!tipos.length}>
              {!tipos.length && <option value="">Sin cartilla</option>}
              {tipos.map((t) => <option key={t} value={t}>{t}{t === prox?.tipo ? ' (próximo)' : ''}</option>)}
            </Select>
          )}
        </div>
        {prox && (
          <p className="mt-3 text-sm text-slate-600">
            Horómetro {Math.round(e.horas_uso)} h · próximo <b>{prox.tipo}</b> a las {Math.round(prox.nextHoras)} h ·{' '}
            <span className={prox.horasRest <= 0 ? 'text-red-600 font-medium' : prox.horasRest <= 50 ? 'text-amber-600 font-medium' : ''}>
              {prox.horasRest <= 0 ? `vencido hace ${Math.round(-prox.horasRest)} h` : `faltan ${Math.round(prox.horasRest)} h`}
            </span>
          </p>
        )}
      </Card>

      {e && !tipos.length && <Card className="p-5 mb-4 text-sm text-slate-500">Este equipo no tiene cartilla de PM cargada.</Card>}

      {e && dupl.map(({ x, o }) => (
        <p key={`${x.id}${o.pm}`} role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>Ya existe SOLPED N° <b>{x.numero}</b>{x.cabecera?.emitida === false ? ' (borrador)' : ''} para el {o.pm} de {o.equipo} · {x.fecha} · pedida con horómetro {o.horometro} h.
            {e.ultima_hora_pm == null ? ' El equipo no tiene último PM registrado: revisa si es del mismo ciclo.' : ' Revisa antes de pedir de nuevo.'}</span>
        </p>
      ))}

      {e && (reps.length > 0 || filas?.bl.length > 0) && (
        <Card className="p-5">
          <CardHeader
            title={reps.length ? `Repuestos ${tipo} · ${e.codigo}` : `Backlogs aprobados · ${e.codigo}`}
            subtitle="Marcados: lo que falta en almacén. Ajusta cantidades y genera la SOLPED (nada se guarda hasta Guardar/Imprimir/PDF)."
            action={<Button onClick={generar} disabled={!elegidos.length}><FilePlus2 size={16} />Generar SOLPED ({elegidos.length})</Button>}
          />
          <label className="mb-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm text-slate-700">
            <input type="checkbox" className="size-5" checked={descontar} onChange={(ev) => cambiarDescontar(ev.target.checked)} />
            Descontar lo que ya está en tránsito (SOLPED sin llegar)
          </label>
          {kit && reps.length > 0 && (
            <p className="mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <PackageCheck size={16} aria-hidden />Hay kit armado en almacén: {kit.descripcion} (stock {kit.stock_gds}{kit.ubicacion ? ` · ${kit.ubicacion}` : ''})
              {filas && <button type="button" onClick={() => setSel((s) => new Set([...s, ...filas.pm.filter((r) => r.falta > 0).map((r) => r.k)]))}
                className="ml-auto min-h-9 rounded-md border border-emerald-300 bg-white px-3 text-xs font-medium hover:bg-emerald-100">Marcar faltantes igual</button>}
            </p>
          )}
          {!filas ? <p className="text-sm text-slate-500">Cruzando con almacén…</p> : (<>
            {filas.pm.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-sm">
                  {cabeza(filas.pm, 'PM')}
                  <tbody>{filas.pm.map((r) => <tr key={r.k} className="border-b border-slate-100">{celdas(r)}</tr>)}</tbody>
                </table>
              </div>
            )}
            {filas.bl.length > 0 && (
              <div className="mt-5">
                <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900"><ClipboardList size={16} aria-hidden />Backlogs aprobados sin SOLPED ({filas.bl.length})</h3>
                <p className="mb-2 text-xs text-slate-500">Inclúyelos para hacer PM y backlog en una sola parada. Si el código es el mismo que el del PM, va en una sola fila de la SOLPED.</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-sm">
                    {cabeza(filas.bl, 'backlog')}
                    <tbody>{filas.bl.map((r) => <tr key={r.k} className="border-b border-slate-100">{celdas(r)}</tr>)}</tbody>
                  </table>
                </div>
              </div>
            )}
          </>)}
        </Card>
      )}

      {solped && <Solped items={items} prellenado={solped} onClose={() => setSolped(null)} />}
    </div>
  )
}
