import { useState } from 'react'
import { Button } from '../ui/Button'
import { useGuardarPrecio } from '../../hooks/usePrecios'
import { esFluido, usdAprox } from '../../lib/costos'

export function Costo({ precio, n = 1 }) {
  if (!precio) return <span className="text-xs text-slate-500">sin precio</span>
  return (
    <span className="text-xs text-slate-600"><b className="whitespace-nowrap text-slate-900">≈ {usdAprox(precio.precio * n)}</b>
      {precio.de === 'parecido' && ' aproximado, por productos parecidos'}</span>
  )
}

function Fila({ x, guardado }) {
  const [v, setV] = useState('')
  const guardar = useGuardarPrecio()
  const unidad = esFluido(x.cod, x.desc) ? 'galón' : !x.u || x.u === 'UND' ? 'unidad' : x.u
  const enviar = async (e) => {
    e.preventDefault()
    try { await guardar.mutateAsync({ clave: x.clave, precio: v }); setV(''); guardado(`Precio guardado: ${x.cod || x.desc}`) } catch { /* se muestra en la fila */ }
  }
  return (
    <li className="py-2">
      <form onSubmit={enviar} noValidate className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-56 break-words text-sm text-slate-900">{x.cod && <span className="mr-2 font-mono text-slate-600">{x.cod}</span>}{x.desc}
          {x.ahora && <span className="block text-xs text-slate-600">Ahora: US$ {x.ahora.precio.toFixed(2)} · {x.ahora.de === 'propio' ? 'escrito a mano' : 'estimado por productos parecidos'}</span>}</span>
        <label className="flex items-center gap-2 text-xs text-slate-600">US$ por {unidad}
          <input type="number" min="0" step="any" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} aria-label={`Precio en US$ de ${x.cod || x.desc}`}
            className="min-h-11 w-24 rounded-lg border border-slate-300 bg-white px-2 text-right text-sm text-slate-900" />
        </label>
        <Button type="submit" variant="outline" className="min-h-11" disabled={!v || guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar'}</Button>
        {guardar.error && <span role="alert" className="basis-full text-right text-xs text-red-700">No se guardó: {guardar.error.message}</span>}
      </form>
    </li>
  )
}

function Lista({ titulo, items, guardado }) {
  const [n, setN] = useState(15)
  if (!items.length) return null
  return (
    <details className="mb-3 rounded-xl border border-slate-200 bg-white px-3 print:hidden">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-slate-800">{titulo}</summary>
      <ul className="divide-y divide-slate-100 border-t border-slate-100">{items.slice(0, n).map((x) => <Fila key={x.clave} x={x} guardado={guardado} />)}</ul>
      {items.length > n && <div className="py-2 text-center"><Button variant="outline" className="min-h-11" onClick={() => setN(n + 15)}>Ver más ({items.length - n})</Button></div>}
    </details>
  )
}

// costo: lo que devuelve costear()
export function PreciosFaltantes({ costo: { sin, corregir } }) {
  const [aviso, setAviso] = useState('')
  return (
    <>
      {aviso && <p role="status" className="pb-1 text-xs text-emerald-800">{aviso}</p>}
      <Lista titulo={`${sin.length === 1 ? 'Falta 1 precio' : `Faltan ${sin.length} precios`}: el total es parcial`} items={sin} guardado={setAviso} />
      <Lista titulo={`Corregir precios estimados o escritos a mano (${corregir.length})`} items={corregir} guardado={setAviso} />
    </>
  )
}

export default PreciosFaltantes
