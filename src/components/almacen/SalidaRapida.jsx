import { useMemo, useState } from 'react'
import { Minus, Plus, Trash2, CheckCircle2 } from 'lucide-react'
import { useEquiposSelect } from '../../hooks/useOrdenes'
import { useGuardarSalida, useSalidas } from '../../hooks/useRepuestos'
import { normCodigo } from '../../lib/repuestos'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const TALLER = 'TALLER'
const DIAS = 60
const UMS = ['UND', 'KG', 'GLN', 'MT']
// Sin historial: soldadura en KG, lo demás en UND
const umPorDefecto = (d) => (/electrodo|soldadura/i.test(d ?? '') ? 'KG' : 'UND')
const leerLS = (k) => { try { return localStorage.getItem(k) || '' } catch { return '' } }
const ponerLS = (k, v) => { try { localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } }
// EXP-YYMMDD-HHMMSS (hora de Lima del celular)
const numeroExp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `EXP-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}` }
const BTN = 'rounded-2xl p-3 text-left shadow-sm active:scale-[0.97] transition-transform'

// Vale express: Equipo → Repuesto/cantidad → Confirmar. Guarda con el mismo vale de siempre (resta stock, sale en reportes, se puede anular).
export function SalidaRapida({ items = [] }) {
  const equipos = useEquiposSelect().data ?? []
  const salidas = useSalidas().data ?? []
  const guardar = useGuardarSalida()
  const [equipo, setEquipo] = useState(null)
  const [linea, setLinea] = useState(null) // { item, cant, um }
  const [carrito, setCarrito] = useState([])
  const [q, setQ] = useState('')
  const [valeFisico, setValeFisico] = useState('')
  const [mecanico, setMecanico] = useState(() => leerLS('arc.mecanico'))
  const [hecho, setHecho] = useState(null)

  // Más usados (últimos 60 días) + críticos; um del último vale de ese código
  const { frecuentes, umDe, mecanicos } = useMemo(() => {
    const desde = new Date(Date.now() - DIAS * 864e5).toISOString().slice(0, 10)
    const cuenta = new Map(), umDe = new Map(), mec = new Set()
    for (const s of salidas) {
      if (s.anulado) continue
      for (const i of s.items ?? []) {
        if (i.mecanico) mec.add(i.mecanico)
        if (!i.codigo_norm) continue
        if (!umDe.has(i.codigo_norm) && i.um) umDe.set(i.codigo_norm, i.um)
        if ((s.fecha ?? s.created_at) >= desde) cuenta.set(i.codigo_norm, (cuenta.get(i.codigo_norm) ?? 0) + (Number(i.despachado) || 0))
      }
    }
    const top = items.filter((i) => cuenta.has(i.codigo_norm)).sort((a, b) => cuenta.get(b.codigo_norm) - cuenta.get(a.codigo_norm)).slice(0, 16)
    const crit = items.filter((i) => i.critico && !cuenta.has(i.codigo_norm))
    return { frecuentes: [...top, ...crit].slice(0, 30), umDe, mecanicos: [...mec].sort() }
  }, [salidas, items])

  const buscados = useMemo(() => {
    const tl = q.trim().toLowerCase(), t = normCodigo(q)
    if (tl.length < 2) return []
    return items.filter((i) => (t && i.codigo_norm?.includes(t)) || (i.descripcion ?? '').toLowerCase().includes(tl)).slice(0, 30)
  }, [items, q])

  const elegir = (item) => {
    const prev = carrito.find((c) => c.item.key === item.key)
    // si había una línea abierta, pasa al vale antes de editar otra
    setCarrito((c) => [...c, ...(linea && linea.cant > 0 && linea.item.key !== item.key ? [linea] : [])].filter((x) => x.item.key !== item.key))
    setLinea(prev ?? { item, cant: 1, um: umDe.get(item.codigo_norm) || umPorDefecto(item.descripcion) })
    setQ('')
  }
  const cant = (v) => setLinea((l) => ({ ...l, cant: Math.max(0, Math.round((Number(v) || 0) * 100) / 100) }))
  const reiniciar = () => { setEquipo(null); setLinea(null); setCarrito([]); setValeFisico(''); setQ('') }

  const confirmar = () => {
    const todo = [...carrito, ...(linea && linea.cant > 0 ? [linea] : [])]
    if (!todo.length) return
    const vale = valeFisico.trim() || numeroExp()
    if (mecanico.trim()) ponerLS('arc.mecanico', mecanico.trim())
    const filas = todo.map((l) => ({ codigo: l.item.codigo, descripcion: l.item.descripcion, solicitado: l.cant, despachado: l.cant, devuelto: 0, um: l.um, equipo, mecanico: mecanico.trim(), texto: '' }))
    guardar.mutate({ vale, fecha: new Date().toLocaleDateString('sv-SE'), unidad: 'ANDAYCHAGUA', requerimiento: null, filas, anexar: true }, {
      onSuccess: (r) => { setHecho({ vale, equipo, lineas: todo, anexado: r?.anexado }); reiniciar() },
      onError: (e) => alert('No se guardó: ' + e.message),
    })
  }

  const Aviso = hecho && (
    <div className="mb-4 rounded-2xl bg-emerald-50 p-3 text-emerald-900">
      <p className="flex items-center gap-2 font-bold"><CheckCircle2 size={20} />{hecho.anexado ? 'Agregado al' : 'Listo ·'} vale {hecho.vale}</p>
      {hecho.lineas.map((l) => <p key={l.item.key} className="text-sm">{nf(l.cant)} {l.um} {l.item.descripcion} → {hecho.equipo} · stock {nf(l.item.stock)} → {nf(Math.max(0, (l.item.stock ?? 0) - l.cant))}</p>)}
    </div>
  )

  // Toque 1: equipo
  if (!equipo) return (
    <div>
      {Aviso}
      <p className="mb-2 text-sm font-semibold text-slate-600">1 · ¿Para qué equipo?</p>
      <div className="grid grid-cols-3 gap-2">
        {equipos.map((e) => (
          <button key={e.id} onClick={() => { setEquipo(e.codigo); setHecho(null) }} className={`${BTN} bg-white border border-slate-200`}>
            <span className="block text-base font-bold text-slate-900">{e.codigo}</span>
            <span className="block truncate text-[11px] text-slate-500">{e.nombre}</span>
          </button>
        ))}
        <button onClick={() => { setEquipo(TALLER); setHecho(null) }} className={`${BTN} col-span-3 bg-slate-800 text-white text-center font-bold py-4`}>TALLER (consumo general)</button>
      </div>
    </div>
  )

  return (
    <div className="flex flex-col gap-3 pb-28">
      <button onClick={() => setEquipo(null)} className="self-start rounded-full bg-orange-100 px-3 py-1.5 text-sm font-bold text-orange-800">Equipo: {equipo} · cambiar</button>

      {carrito.length > 0 && (
        <ul className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {carrito.map((l) => (
            <li key={l.item.key} className="flex items-center gap-2 p-2 text-sm">
              <button className="min-w-0 flex-1 text-left" onClick={() => elegir(l.item)}><b className="tabular-nums">{nf(l.cant)} {l.um}</b> · {l.item.descripcion}</button>
              <button aria-label="Quitar" onClick={() => setCarrito((c) => c.filter((x) => x !== l))} className="flex h-11 w-11 items-center justify-center text-slate-400"><Trash2 size={18} /></button>
            </li>
          ))}
        </ul>
      )}

      {linea ? (
        // Toque 3: cantidad
        <div className="rounded-2xl border-2 border-orange-300 bg-white p-3">
          <p className="font-mono text-xs text-slate-500">{linea.item.codigo}</p>
          <p className="font-bold text-slate-900">{linea.item.descripcion}</p>
          <p className={`text-sm ${linea.item.stock > 0 ? 'text-slate-500' : 'text-red-600 font-semibold'}`}>
            Stock {nf(linea.item.stock)}{linea.cant > (linea.item.stock ?? 0) && ' · no alcanza: quedará en 0'}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button aria-label="Menos uno" onClick={() => cant(linea.cant - 1)} className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-100"><Minus size={24} /></button>
            <input type="number" inputMode="decimal" min={0} step="any" value={linea.cant} onChange={(e) => cant(e.target.value)} aria-label="Cantidad"
              className="h-14 min-w-0 flex-1 rounded-xl border border-slate-300 text-center text-2xl font-bold tabular-nums" />
            <button aria-label="Más uno" onClick={() => cant(linea.cant + 1)} className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-100"><Plus size={24} /></button>
            <button onClick={() => cant(linea.cant + 2)} className="h-14 w-14 rounded-xl bg-slate-100 text-lg font-bold">+2</button>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1" role="radiogroup" aria-label="Unidad de medida">
            {[...new Set([...UMS, linea.um])].map((u) => (
              <button key={u} role="radio" aria-checked={linea.um === u} onClick={() => setLinea((l) => ({ ...l, um: u }))}
                className={`h-11 rounded-lg text-sm font-bold ${linea.um === u ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{u}</button>
            ))}
          </div>
          <button onClick={() => { if (linea.cant > 0) setCarrito((c) => [...c, linea]); setLinea(null) }} className="mt-3 h-11 w-full rounded-xl border border-slate-300 text-sm font-semibold text-slate-700">+ Agregar otro repuesto</button>
        </div>
      ) : (
        // Toque 2: repuesto
        <>
          <p className="text-sm font-semibold text-slate-600">2 · ¿Qué repuesto?</p>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar código o descripción" className="h-12 rounded-xl border border-slate-300 px-3 text-base" />
          <div className="grid grid-cols-2 gap-2">
            {(q.trim().length >= 2 ? buscados : frecuentes).map((i) => (
              <button key={i.key} onClick={() => elegir(i)} className={`${BTN} border bg-white ${i.stock > 0 ? 'border-slate-200' : 'border-red-300 bg-red-50'}`}>
                <span className="block text-sm font-semibold leading-tight text-slate-900 line-clamp-2">{i.descripcion}</span>
                <span className={`mt-1 block text-xs tabular-nums ${i.stock > 0 ? 'text-slate-500' : 'text-red-600 font-bold'}`}>Stock {nf(i.stock)}</span>
              </button>
            ))}
          </div>
          {q.trim().length >= 2 && !buscados.length && <p className="text-center text-sm text-slate-500">Sin resultados</p>}
        </>
      )}

      {(linea || carrito.length > 0) && (
        <div className="grid grid-cols-2 gap-2">
          <input value={mecanico} onChange={(e) => setMecanico(e.target.value)} list="rapida-mecanicos" placeholder="Mecánico que recibe (opcional)" className="h-11 rounded-xl border border-slate-300 px-3 text-sm" />
          <input value={valeFisico} onChange={(e) => setValeFisico(e.target.value)} placeholder="N° vale físico (opcional)" className="h-11 rounded-xl border border-slate-300 px-3 font-mono text-sm" />
          <datalist id="rapida-mecanicos">{mecanicos.map((m) => <option key={m} value={m} />)}</datalist>
        </div>
      )}

      {(linea?.cant > 0 || carrito.length > 0) && (
        <div className="fixed inset-x-0 bottom-0 z-10 bg-white/95 p-3 shadow-[0_-2px_8px_rgba(0,0,0,0.08)]">
          <button onClick={confirmar} disabled={guardar.isPending} className="mx-auto block h-14 w-full max-w-md rounded-2xl bg-orange-600 text-lg font-bold text-white disabled:opacity-50">
            {guardar.isPending ? 'Guardando…' : `Confirmar salida (${carrito.length + (linea?.cant > 0 ? 1 : 0)}) → ${equipo}`}
          </button>
        </div>
      )}
    </div>
  )
}
