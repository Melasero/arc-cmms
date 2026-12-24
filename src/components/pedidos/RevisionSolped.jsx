// ¿La SOLPED alcanza para el PM? Revisión en vivo (solo lectura del stock) que se muestra dentro del editor de SOLPED
import { AlertTriangle, CheckCircle2, Plus } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { filaSolped } from '../almacen/Solped'
import { codigoDe } from '../../lib/contraste'
import { completarFilas, pendCon, preparacionPM } from '../../lib/pedidos'

const num = (n) => (Math.round(n * 10) / 10).toLocaleString('es-PE')
const hoyStr = () => new Date().toLocaleDateString('sv-SE')
const CHIP = 'rounded-full px-2 py-0.5 text-xs font-medium'

// Fila nueva de SOLPED con lo que falta de un repuesto del PM
export const filaFaltante = (f, e, p) => ({ ...filaSolped(f.cod, f.desc, Math.ceil(f.sin)), categoria: e.codigo, um: f.u, obs: p.tipo })

// Un repuesto del PM y de dónde sale. propia = N° de la SOLPED abierta
export function RepuestoPM({ f, propia, abrir }) {
  return (
    <li className="py-1.5">
      <p><b>{num(f.n)} {f.u}</b> · {f.cod} {f.desc}</p>
      <p className="mt-1 flex flex-wrap gap-1">
        {f.hay > 0
          ? <span className={`${CHIP} ${f.queda > 0 ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 font-bold text-red-900'}`}>Usa {num(f.hay)} de {num(f.antes)} · {f.queda > 0 ? `${f.queda === 1 ? 'queda' : 'quedan'} ${num(f.queda)}` : 'aquí se acaba'}</span>
          : <span className={`${CHIP} bg-slate-200 text-slate-800`}>{f.stock > 0 ? `Ya no queda: ${f.stock === 1 ? 'el único se usa' : `los ${num(f.stock)} se usan`} antes` : 'Sin stock en almacén'}</span>}
        {f.de.map((d) => <span key={d.numero} className={`${CHIP} bg-sky-100 text-sky-900`}>{d.numero === propia ? 'En esta SOLPED' : `En SOLPED ${d.numero}`} {num(d.n)}</span>)}
        {f.sin > 0 && <span className={`${CHIP} bg-amber-200 font-bold text-amber-950`}>Falta pedir {num(f.sin)}</span>}
      </p>
      {f.viejas.length > 0 && <p className="mt-1 text-slate-600">Pedido antiguo por confirmar: {f.viejas.map((v) => abrir
        ? <button key={v.numero} type="button" onClick={() => abrir(v.numero)} className="cursor-pointer px-1 py-1 font-semibold text-sky-800 underline">SOLPED {v.numero}</button>
        : <span key={v.numero}> SOLPED {v.numero}</span>)}</p>}
    </li>
  )
}

// pms = PM proyectados de toda la flota, del más cercano al más lejano (el primero de cada equipo es su próximo PM). clave = key de la SOLPED en res.solpeds.
// filas/setFilas = las del editor; sin ellas (SOLPED del Excel de logística) solo se mira
export function RevisionSolped({ res, kits, pms, equipo, clave, filas, setFilas, emitida = true }) {
  const sol = res.solpeds.find((s) => s.key === clave) ?? { numero: 'nueva', fecha: hoyStr(), items: [] }
  const pen = filas ? { stockDe: res.stockDe, pend: pendCon(res.pend, sol, filas, res.vigente) } : res
  const lista = preparacionPM(pms, kits, pen, hoyStr())
  const x = lista.find((y) => y.e.id === equipo)
  if (!x?.filas.length) return null
  const sin = x.filas.filter((f) => f.sin > 0)

  // lo pedido en esta SOLPED, por código, y en qué PM se usa
  const pedido = new Map()
  for (const f of filas ?? sol.items) {
    const c = codigoDe(f) && res.vigente(codigoDe(f))
    if (!c || !Number(f.cantidad)) continue
    const g = pedido.get(c) ?? { desc: f.descripcion, um: f.um, n: 0, llego: 0, usos: [] }
    g.n += Number(f.cantidad); pedido.set(c, g)
  }
  for (const it of sol.items) { const g = it.cod && pedido.get(res.vigente(it.cod)); if (g) g.llego += it.recibido }
  for (const y of lista) for (const f of y.filas) for (const d of f.de) if (d.numero === sol.numero) {
    const us = pedido.get(f.norm)?.usos, u = us?.find((o) => o.y === y)
    if (u) u.n += d.n
    else us?.push({ y, eq: y.e.codigo, pm: y.p.tipo, n: d.n, u: f.u })
  }
  const unidad = [...pedido.values()].filter((g) => g.usos.some((u) => (u.u === 'GAL') !== (g.um === 'GAL')))

  // a la vista lo que falta y lo de esta SOLPED; lo ya cubierto por otro lado, plegado
  const aqui = (f) => f.sin > 0 || f.de.some((d) => d.numero === sol.numero)
  const ver = x.filas.filter(aqui).sort((a, b) => (b.sin > 0) - (a.sin > 0)), resto = x.filas.filter((f) => !aqui(f))
  const listar = (fs) => <ul className="mt-1 grid gap-x-6 sm:grid-cols-2">{fs.map((f, i) => <RepuestoPM key={i} f={f} propia={sol.numero} />)}</ul>

  return (
    <section aria-label={`Repuestos del ${x.p.tipo} de ${x.e.codigo}`} className={`mb-4 rounded-lg border p-3 text-sm text-slate-800 ${sin.length ? 'border-amber-300 bg-amber-50' : 'border-emerald-300 bg-emerald-50'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="flex flex-1 basis-64 items-center gap-2 text-base font-bold">
          {sin.length ? <AlertTriangle size={20} className="shrink-0 text-amber-700" aria-hidden /> : <CheckCircle2 size={20} className="shrink-0 text-emerald-700" aria-hidden />}
          <span>{x.p.tipo} de {x.e.codigo}: {sin.length ? `falta pedir ${sin.length} de ${x.filas.length} repuestos` : 'no falta pedir nada'}</span>
        </p>
        {sin.length > 0 && setFilas && <Button className="min-h-11" onClick={() => setFilas((xs) => completarFilas(xs, sin, res.vigente, (f) => filaFaltante(f, x.e, x.p)))}><Plus size={16} />Agregar lo que falta aquí</Button>}
      </div>
      {setFilas && !emitida && <p className="mt-1">Borrador: cuenta como pedida cuando saques el PDF, el Excel o la imprimas.</p>}
      {setFilas && emitida && <p className="mt-1">Si la cambias, guarda y vuelve a enviar el PDF a logística.</p>}
      {unidad.map((g) => <p key={g.desc} className="mt-1 font-semibold text-amber-900">Revisa la unidad: {g.desc} está pedido en {g.um || 'blanco'} y el PM lo usa en {g.usos[0].u}.</p>)}
      {ver.length > 0 && listar(ver)}
      {resto.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2 font-semibold">{resto.length === 1 ? '1 repuesto más ya está' : `${resto.length} repuestos más ya están`} {resto.some((f) => f.de.length) ? 'en almacén o en otra SOLPED' : 'en almacén'}</summary>
          {listar(resto)}
        </details>
      )}
      {pedido.size > 0 && (
        <details>
          <summary className="cursor-pointer py-2 font-semibold">Para qué equipos alcanza lo de esta SOLPED</summary>
          <ul className="space-y-1.5">
            {[...pedido].map(([c, g]) => {
              const sobra = g.n - g.llego - g.usos.reduce((a, u) => a + u.n, 0)
              return <li key={c}><b>{num(g.n)} {g.um}</b> · {g.desc}<br />
                {g.usos.length ? g.usos.map((u) => `${u.eq} ${u.pm}: ${num(u.n)}`).join(' · ') : 'Ningún PM que viene lo necesita de aquí'}
                {g.llego > 0 && ` · ya llegó ${num(g.llego)}`}{g.usos.length > 0 && sobra > 0.05 && ` · sobra ${num(sobra)}`}</li>
            })}
          </ul>
        </details>
      )}
    </section>
  )
}

// SOLPED que ya está en el Excel de logística: se mira, no se edita aquí
export function SolpedExcel({ s, onClose, children }) {
  return (
    <Modal open onClose={onClose} title={`SOLPED N° ${s.numero} · Excel de logística`} size="lg">
      <p className="mb-3 text-sm text-slate-700">Del {s.fecha?.split('-').reverse().join('/')}{s.cerrada && ' · cerrada'}. Se corrige en el Excel de logística; si falta algo, usa «Pedir lo que falta».</p>
      {children}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-600"><tr><th className="p-2">Repuesto</th><th className="p-2">Para</th><th className="p-2 text-right">Pedido</th><th className="p-2 text-right">Llegó</th></tr></thead>
          <tbody>{s.items.map((it, i) => <tr key={i} className="border-t border-slate-100"><td className="p-2">{it.descripcion}</td><td className="p-2">{it.equipo}</td>
            <td className="p-2 text-right tabular-nums">{num(it.cantidad)} {it.um}</td><td className="p-2 text-right tabular-nums">{num(it.recibido)}</td></tr>)}</tbody>
        </table>
      </div>
    </Modal>
  )
}
