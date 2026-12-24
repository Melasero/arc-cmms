import { useMemo, useState } from 'react'
import { FilePlus2, PackageCheck, AlertTriangle, ClipboardList, Layers } from 'lucide-react'
import { Card, CardHeader, StatusDot } from '../ui/Card'
import { Select } from '../ui/Input'
import { Button } from '../ui/Button'
import { usePlanPM, calcNextPM, cicloPM } from '../../hooks/useMantenimiento'
import { useKitsPM, useItemsAlmacen, useSolpeds } from '../../hooks/useRepuestos'
import { useRepuestosBacklogs } from '../../hooks/useBacklogs'
import { seguimiento } from '../../lib/contraste'
import { Solped, filaSolped } from '../almacen/Solped'
import { cartillaDe } from '../../data/cartillasPM'
import { esKitDe } from '../../lib/kitsPM'
import { sumarRepuestos } from '../mantenimiento/formatoCartilla'
import { normCodigo } from '../../lib/repuestos'

const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('es-PE')
const dm = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '')

// Equipos operables con su próximo PM. ok = tiene horómetro y cartilla de ese PM (ARC-019, por ejemplo, no)
export const conProximoPM = (equipos, pmCounts) => equipos.filter((e) => e.estado !== 'fuera_servicio').map((e) => {
  const p = e.horas_uso != null ? calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, e.ultimo_pm_num ?? pmCounts[e.id] ?? 0, e.linea, e.codigo) : null
  return { e, p, ok: !!p && !!cartillaDe(e, p.tipo) }
})

// SOLPED ya hecha (emitida o borrador) para este equipo y PM en el ciclo actual: pedida con horómetro posterior al último PM
export const solpedsDelPM = (solApp, eq, t) => (solApp ?? []).flatMap((x) => (x.cabecera?.origen ?? [])
  .filter((o) => o.equipo === eq.codigo && o.pm === t && (eq.ultima_hora_pm == null || o.horometro > eq.ultima_hora_pm))
  .map((o) => ({ x, o, eq })))

// Pedido del mantenimiento: equipo → PM → cartilla vs stock → SOLPED. Solo lee stock; la SOLPED se guarda en su editor.
// pen = resultado de usePedidos (stock por código vigente y lo que está en SOLPED); null mientras carga
export default function PedidoPM({ pen }) {
  const { equipos, pmCounts } = usePlanPM()
  const { items } = useItemsAlmacen()
  const kits = useKitsPM().data
  const blReps = useRepuestosBacklogs()
  const solApp = useSolpeds().data
  const [descontar, setDescontar] = useState(true) // restar lo que ya viene en SOLPED
  const [eqId, setEqId] = useState('')
  const [tipoSel, setTipoSel] = useState('')
  const [cant, setCant] = useState({}) // código → cantidad a pedir (texto)
  const [sel, setSel] = useState(() => new Set())
  const [solped, setSolped] = useState(null)
  const [marcado, setMarcado] = useState(false) // ya se propuso la selección para este equipo/PM
  const [modo, setModo] = useState('uno') // 'uno' | 'varios'
  const [multi, setMulti] = useState(() => new Set()) // ids de equipos del pedido consolidado

  const lista = useMemo(() => equipos.filter((e) => e.estado !== 'fuera_servicio').sort((a, b) => a.codigo.localeCompare(b.codigo)), [equipos])
  const proxDe = (x) => (x.horas_uso != null ? calcNextPM(x.horas_uso, x.ultima_hora_pm ?? null, x.ultimo_pm_num ?? pmCounts[x.id] ?? 0, x.linea, x.codigo) : null)
  const e = modo === 'uno' ? lista.find((x) => x.id === eqId) : null
  const prox = e ? proxDe(e) : null
  // Varios equipos: cada uno con su próximo PM; sin horómetro o sin cartilla de ese PM no entra (p. ej. ARC-019)
  const conPM = useMemo(() => conProximoPM(lista, pmCounts), [lista, pmCounts])
  const sinCart = conPM.filter((x) => !x.ok).map((x) => x.e.codigo)
  const pms = useMemo(() => (modo === 'varios' ? conPM.filter((x) => x.ok && multi.has(x.e.id)).map((x) => ({ equipo: x.e, tipo: x.p.tipo })) : []), [modo, conPM, multi])
  const kitsVarios = pms.flatMap((p) => { const k = kits?.find((k) => esKitDe(k.descripcion, p.equipo, p.tipo)); return k ? [{ ...p, k }] : [] })
  const tipos = e ? [...new Set(cicloPM(e.linea))].filter((t) => cartillaDe(e, t)) : []
  const tipo = tipoSel || prox?.tipo || tipos[0] || ''
  const reps = useMemo(() => (e && tipo ? cartillaDe(e, tipo)?.repuestos ?? [] : []).filter((r) => r.c), [e, tipo])
  const kit = e && kits?.find((k) => esKitDe(k.descripcion, e, tipo))

  // Cartilla y backlogs aprobados vs almacén por código vigente. A pedir = lo acumulado del código + mínimo − stock − en tránsito,
  // repartido fila a fila: el stock se usa primero en el PM y lo que sobra en el backlog (no se cuenta dos veces)
  const filas = useMemo(() => {
    if (pen && pms.length) {
      // Consolidado: suma por código de cartilla (sumarRepuestos) y luego por código vigente y unidad; el stock se descuenta una sola vez
      const g = new Map()
      for (const t of sumarRepuestos(pms).filas.filter((t) => t.c)) {
        const s = pen.stockDe(t.c), k = `${s.cod}|${t.u}`
        const x = g.get(k) ?? { t, s, n: 0, por: [] }
        x.n += t.n; x.por.push(...t.por); g.set(k, x)
      }
      const pm = [...g].map(([k, { t, s, n, por }]) => {
        const ps = pen.pend.get(s.cod) ?? [], tr = ps.reduce((a, p) => a + p.falta, 0), nuevo = s.cod !== normCodigo(t.c)
        return { k: `mx${k}`, origen: 'PM', c: t.c, clave: k, cod: nuevo ? s.codigo : t.c.trim(), desc: nuevo && s.descripcion ? s.descripcion : t.d, nuevo,
          n: Math.round(n * 10) / 10, u: t.u, st: s.stock, min: s.minimo, tr, ps, falta: Math.max(0, Math.ceil(n + s.minimo - s.stock - (descontar ? tr : 0))),
          eqs: [...new Set(por.map((p) => p.eq))], para: por.map((p) => `${p.eq} ${p.tipo} ×${fmt(p.n)}`).join(' · ') }
      })
      return { pm, bl: [] }
    }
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
  }, [pen, e, blReps, reps, tipo, descontar, pms])
  const todas = filas ? [...filas.pm, ...filas.bl] : []

  const dupl = e && tipo ? solpedsDelPM(solApp, e, tipo) : pms.flatMap((p) => solpedsDelPM(solApp, p.equipo, p.tipo))

  // al cambiar equipo/PM: marcar lo que falta (si hay kit armado, nada del PM) y proponer la falta como cantidad
  const elegir = (id, t) => {
    setEqId(id); setTipoSel(t); setSel(new Set()); setCant({}); setMarcado(false)
  }
  const cambiarDescontar = (v) => { setDescontar(v); setMarcado(false) } // vuelve a proponer las cantidades
  const cambiarModo = (m) => { setModo(m); setSel(new Set()); setCant({}); setMarcado(false) }
  const cambiarMulti = (f) => { setMulti((s) => f(new Set(s))); setSel(new Set()); setCant({}); setMarcado(false) }
  // mismos umbrales que el semáforo de Mantenimiento: crítico < 30 h (o vencido), próximo 30–150 h
  const rapido = (f) => cambiarMulti((s) => { for (const x of conPM) if (x.ok && f(x.p.horasRest)) s.add(x.e.id); return s })
  if (filas && kits && !marcado) {
    setMarcado(true)
    setSel(new Set([...(kit && modo === 'uno' ? [] : filas.pm), ...filas.bl].filter((r) => r.falta > 0).map((r) => r.k)))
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
    const usados = new Set(elegidos.flatMap((r) => r.eqs ?? []))
    setSolped({
      filas: gs.map(({ r, cantidad, obs }) => ({ ...filaSolped(r.cod, r.desc, cantidad), ...(r.cod ? {} : { descripcion: r.desc.toUpperCase() }),
        categoria: r.eqs ? r.eqs.join(' / ') : e.codigo, um: r.u || 'UND', obs: r.para ?? obs.join(' + ') })),
      avisos: gs.flatMap(({ r }) => r.ps.map((p) => `${r.cod} ${r.desc} — ya en SOLPED N° ${p.numero}, faltan ${fmt(p.falta)}`)),
      origen: e ? (elegidos.some((r) => r.origen !== 'BACKLOG') ? [{ equipo: e.codigo, pm: tipo, horometro: Math.round(e.horas_uso ?? 0) }] : undefined)
        : pms.filter((p) => usados.has(p.equipo.codigo)).map((p) => ({ equipo: p.equipo.codigo, pm: p.tipo, horometro: Math.round(p.equipo.horas_uso ?? 0) })),
    })
  }

  const celdas = (r) => (<>
    <td className="py-1.5 pr-2"><input type="checkbox" className="size-5" aria-label={`Pedir ${r.cod || r.desc}`} checked={sel.has(r.k)} onChange={() => toggle(r.k)} /></td>
    <td className="py-1.5 pr-2 font-mono text-xs">
      {r.cod || <span className="font-sans text-slate-400">sin código</span>}{r.nuevo && <span className="block font-sans text-[11px] text-amber-700">antes {r.c}</span>}
    </td>
    <td className="py-1.5 pr-2">{r.desc}{r.motivo && <span className="block text-[11px] text-slate-500">{dm(r.fecha)} · {r.motivo.slice(0, 60)}</span>}
      {r.para && <span className="block text-[11px] text-slate-500">{r.para}</span>}</td>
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
      <div className="mb-3 inline-flex rounded-lg border border-slate-200 bg-white p-1" role="group" aria-label="Tipo de pedido">
        {[['uno', 'Un equipo'], ['varios', 'Varios equipos']].map(([m, t]) => (
          <button key={m} type="button" aria-pressed={modo === m} onClick={() => cambiarModo(m)}
            className={`min-h-11 rounded-md px-4 text-sm font-medium ${modo === m ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{t}</button>
        ))}
      </div>
      {modo === 'varios' && (
        <Card className="p-5 mb-4">
          <div className="mb-3 flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => rapido((r) => r < 30)}><AlertTriangle size={16} />PM críticos (&lt; 30 h)</Button>
            <Button variant="outline" onClick={() => rapido((r) => r >= 30 && r <= 150)}><Layers size={16} />Próximos (30–150 h)</Button>
            {multi.size > 0 && <Button variant="outline" onClick={() => cambiarMulti(() => new Set())}>Limpiar</Button>}
          </div>
          <div className="flex flex-wrap gap-2">
            {conPM.filter((x) => x.ok).map(({ e: x, p }) => {
              const on = multi.has(x.id), r = Math.round(p.horasRest)
              return (
                <button key={x.id} type="button" aria-pressed={on} onClick={() => cambiarMulti((s) => { if (on) s.delete(x.id); else s.add(x.id); return s })}
                  className={`min-h-11 rounded-lg border px-3 text-left text-sm ${on ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                  <b>{x.codigo}</b> · {p.tipo} · <span className={r < 30 ? 'text-red-600' : r <= 150 ? 'text-amber-600' : 'text-slate-500'}>{r <= 0 ? `vencido ${-r} h` : `faltan ${r} h`}</span>
                </button>
              )
            })}
          </div>
          {sinCart.length > 0 && <p className="mt-3 text-sm text-slate-500">Sin cartilla de PM (no entran en el consolidado): {sinCart.join(', ')}.</p>}
          {kitsVarios.map(({ equipo, tipo: t, k }) => (
            <p key={equipo.id} className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <PackageCheck size={16} aria-hidden />{equipo.codigo} {t}: hay kit armado en almacén ({k.descripcion}, stock {k.stock_gds}). Revisa antes de pedir sus repuestos.
            </p>
          ))}
        </Card>
      )}
      {modo === 'uno' && <Card className="p-5 mb-4">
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
      </Card>}

      {e && !tipos.length && <Card className="p-5 mb-4 text-sm text-slate-500">Este equipo no tiene cartilla de PM cargada.</Card>}

      {dupl.map(({ x, o, eq }) => (
        <p key={`${x.id}${o.pm}`} role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>Ya existe SOLPED N° <b>{x.numero}</b>{x.cabecera?.emitida === false ? ' (borrador)' : ''} para el {o.pm} de {o.equipo} · {x.fecha} · pedida con horómetro {o.horometro} h.
            {eq.ultima_hora_pm == null ? ' El equipo no tiene último PM registrado: revisa si es del mismo ciclo.' : ' Revisa antes de pedir de nuevo.'}</span>
        </p>
      ))}

      {((e && (reps.length > 0 || filas?.bl.length > 0)) || pms.length > 0) && (
        <Card className="p-5">
          <CardHeader
            title={!e ? `Pedido consolidado · ${pms.length} equipo${pms.length > 1 ? 's' : ''}` : reps.length ? `Repuestos ${tipo} · ${e.codigo}` : `Backlogs aprobados · ${e.codigo}`}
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
