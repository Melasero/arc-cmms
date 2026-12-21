import { useMemo, useState } from 'react'
import { FilePlus2, PackageCheck, AlertTriangle } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, StatusDot } from '../components/ui/Card'
import { Select } from '../components/ui/Input'
import { Button } from '../components/ui/Button'
import { usePlanPM, calcNextPM } from '../hooks/useMantenimiento'
import { useKitsPM, useItemsAlmacen } from '../hooks/useRepuestos'
import { usePendientes } from '../components/control/PedidosAlmacen'
import { Solped, filaSolped } from '../components/almacen/Solped'
import { CARTILLAS, modeloDe, cartillaDe } from '../data/cartillasPM'
import { esKitDe } from '../lib/kitsPM'
import { normCodigo } from '../lib/repuestos'

const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('es-PE')

// Pedido del mantenimiento: equipo → PM → cartilla vs stock → SOLPED. Solo lee stock; la SOLPED se guarda en su editor.
export default function Pedidos() {
  const { equipos, pmCounts } = usePlanPM()
  const { items } = useItemsAlmacen()
  const kits = useKitsPM().data
  const pen = usePendientes().res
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

  // Cartilla vs almacén por código vigente: A pedir = cartilla + mínimo − stock − en tránsito (si se descuenta)
  const filas = useMemo(() => {
    if (!pen) return null
    return reps.map((r) => {
      const s = pen.stockDe(r.c)
      const ps = pen.pend.get(s.cod) ?? []
      const tr = ps.reduce((a, p) => a + p.falta, 0)
      const nuevo = s.cod !== normCodigo(r.c) // la cartilla trae un código viejo: se pide el vigente
      return { ...r, cod: nuevo ? s.codigo : r.c.trim(), desc: nuevo && s.descripcion ? s.descripcion : r.d, nuevo, st: s.stock, min: s.minimo, tr, ps,
        falta: Math.max(0, Math.ceil(r.n + s.minimo - s.stock - (descontar ? tr : 0))) }
    })
  }, [pen, reps, descontar])

  // al cambiar equipo/PM: marcar lo que falta (si hay kit armado, nada) y proponer la falta como cantidad
  const elegir = (id, t) => {
    setEqId(id); setTipoSel(t); setSel(new Set()); setCant({}); setMarcado(false)
  }
  const cambiarDescontar = (v) => { setDescontar(v); setMarcado(false) } // vuelve a proponer las cantidades
  if (filas && kits && !marcado) {
    setMarcado(true)
    setSel(new Set(kit ? [] : filas.filter((r) => r.falta > 0).map((r) => r.c)))
    setCant(Object.fromEntries(filas.map((r) => [r.c, String(r.falta || r.n)])))
  }
  const toggle = (c) => setSel((s) => { const n = new Set(s); n.has(c) ? n.delete(c) : n.add(c); return n })
  const elegidos = (filas ?? []).filter((r) => sel.has(r.c) && Number(cant[r.c]) > 0)

  const generar = () => setSolped({
    filas: elegidos.map((r) => ({ ...filaSolped(r.cod, r.desc, Number(cant[r.c])), categoria: e.codigo, um: r.u || 'UND' })),
    avisos: elegidos.flatMap((r) => r.ps.map((p) => `${r.cod} ${r.desc} — ya en SOLPED N° ${p.numero}, faltan ${fmt(p.falta)}`)),
  })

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

      {e && !tipos.length && <Card className="p-5 text-sm text-slate-500">Este equipo no tiene cartilla de PM cargada.</Card>}

      {e && reps.length > 0 && (
        <Card className="p-5">
          <CardHeader
            title={`Repuestos ${tipo} · ${e.codigo}`}
            subtitle="Marcados: lo que falta en almacén. Ajusta cantidades y genera la SOLPED (nada se guarda hasta Guardar/Imprimir/PDF)."
            action={<Button onClick={generar} disabled={!elegidos.length}><FilePlus2 size={16} />Generar SOLPED ({elegidos.length})</Button>}
          />
          <label className="mb-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm text-slate-700">
            <input type="checkbox" className="size-5" checked={descontar} onChange={(ev) => cambiarDescontar(ev.target.checked)} />
            Descontar lo que ya está en tránsito (SOLPED sin llegar)
          </label>
          {kit && (
            <p className="mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <PackageCheck size={16} aria-hidden />Hay kit armado en almacén: {kit.descripcion} (stock {kit.stock_gds}{kit.ubicacion ? ` · ${kit.ubicacion}` : ''})
              {filas && <button type="button" onClick={() => setSel(new Set(filas.filter((r) => r.falta > 0).map((r) => r.c)))}
                className="ml-auto min-h-9 rounded-md border border-emerald-300 bg-white px-3 text-xs font-medium hover:bg-emerald-100">Marcar faltantes igual</button>}
            </p>
          )}
          {!filas ? <p className="text-sm text-slate-500">Cruzando con almacén…</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="text-left text-xs text-slate-500 border-b">
                  <tr>
                    <th className="py-2 pr-2 w-8"><input type="checkbox" aria-label="Marcar todos" checked={sel.size === filas.length}
                      onChange={(ev) => setSel(new Set(ev.target.checked ? filas.map((r) => r.c) : []))} /></th>
                    <th className="py-2 pr-2">Código</th><th className="py-2 pr-2">Descripción</th>
                    <th className="py-2 pr-2 text-right">Cartilla</th><th className="py-2 pr-2 text-right">Stock</th>
                    <th className="py-2 pr-2 text-right">En tránsito</th><th className="py-2 pr-2 text-right">Mín.</th>
                    <th className="py-2 pr-2">Estado</th><th className="py-2 pr-2 w-24">A pedir</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((r) => (
                    <tr key={r.c} className="border-b border-slate-100">
                      <td className="py-1.5 pr-2"><input type="checkbox" aria-label={`Pedir ${r.c}`} checked={sel.has(r.c)} onChange={() => toggle(r.c)} /></td>
                      <td className="py-1.5 pr-2 font-mono text-xs">
                        {r.cod}{r.nuevo && <span className="block font-sans text-[11px] text-amber-700">antes {r.c}</span>}
                      </td>
                      <td className="py-1.5 pr-2">{r.desc}</td>
                      <td className="py-1.5 pr-2 text-right">{r.n} {r.u}</td>
                      <td className="py-1.5 pr-2 text-right">{fmt(r.st)}</td>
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
                        <input type="number" min="0" value={cant[r.c] ?? ''} aria-label={`Cantidad ${r.c}`}
                          onChange={(ev) => setCant((m) => ({ ...m, [r.c]: ev.target.value }))}
                          className="w-20 rounded border border-slate-300 px-2 py-1 text-right" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {solped && <Solped items={items} prellenado={solped} onClose={() => setSolped(null)} />}
    </div>
  )
}
