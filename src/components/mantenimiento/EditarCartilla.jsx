import { useMemo, useState } from 'react'
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { Button } from '../ui/Button'
import { Select } from '../ui/Input'
import { SURFACE } from '../ui/Card'
import { cartillaDe } from '../../data/cartillasPM'
import { cicloPM, useGuardarCartilla } from '../../hooks/useMantenimiento'
import { useItemsAlmacen } from '../../hooks/useRepuestos'
import { normCodigo } from '../../lib/repuestos'

const UNIDADES = ['UND', 'GAL', 'LT', 'KG']
const IN = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500'
const COLS = 'md:grid-cols-[11rem_1fr_6rem_6rem_2.75rem]'
const mala = (f) => !f.d.trim() || !(Number(f.n) > 0)

// Repuestos de la cartilla de un equipo y PM. Lo guardado vale solo para ese equipo y lo usa todo lo que lee cartillaDe.
// borr = { 'idEquipo:PM': filas } sin guardar; vive en el padre para no perderse al cambiar de pestaña
export default function EditarCartilla({ equipos, borr, setBorr }) {
  const { items } = useItemsAlmacen()
  const guardar = useGuardarCartilla()
  const [eqId, setEqId] = useState('')
  const [tipoSel, setTipoSel] = useState('PM1')
  const [aviso, setAviso] = useState('')
  const porNorm = useMemo(() => new Map(items.map((i) => [i.codigo_norm, i])), [items])

  const e = equipos.find((x) => x.id === eqId) ?? equipos[0]
  if (!e) return <p className="py-6 text-center text-sm text-slate-600">No hay equipos para mostrar.</p>
  const tipos = [...new Set(cicloPM(e.linea))]
  const tipo = tipos.includes(tipoSel) ? tipoSel : tipos[0]
  const clave = `${e.id}:${tipo}`
  const filas = borr[clave] ?? cartillaDe(e, tipo)?.repuestos ?? []
  const sucio = !!borr[clave], modificada = !!e.cartillas?.[tipo]
  const otros = Object.keys(borr).filter((k) => k !== clave).flatMap((k) => { const [id, t] = k.split(':'), x = equipos.find((q) => q.id === id); return x ? [`${x.codigo} ${t}`] : [] })

  const cambiar = (xs) => { setAviso(''); guardar.reset(); setBorr((b) => ({ ...b, [clave]: xs })) }
  const setF = (i, p) => cambiar(filas.map((f, j) => (j === i ? { ...f, ...p } : f)))
  const soltar = () => setBorr((b) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== clave)))
  const alCodigo = (i, v) => { const it = porNorm.get(normCodigo(v)); setF(i, it ? { c: it.codigo_norm, d: it.descripcion } : { c: v }) }
  const enviar = (repuestos, msg) => guardar.mutate({ equipoId: e.id, tipo, repuestos }, { onSuccess: () => { soltar(); setAviso(msg) } })
  const alGuardar = () => enviar(filas.map((f) => ({ c: f.c.trim(), d: f.d.trim(), u: f.u, n: Number(f.n) })), `Guardado: ${e.codigo} ${tipo}.`)
  const original = () => {
    if (confirm(`¿Volver a la lista original del ${tipo} de ${e.codigo}? Se pierden los cambios guardados.`)) enviar(null, `${e.codigo} ${tipo} volvió a la lista original.`)
  }
  const elegir = (fn) => (ev) => { fn(ev.target.value); setAviso(''); guardar.reset() }

  return (
    <div className="max-w-5xl">
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Select label="Equipo" aria-label="Equipo" value={e.id} onChange={elegir(setEqId)} disabled={guardar.isPending} className="min-h-11">
          {equipos.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nombre}{x.cartillas ? ' (modificado)' : ''}</option>)}
        </Select>
        <Select label="Tipo de preventivo" aria-label="Tipo de preventivo" value={tipo} onChange={elegir(setTipoSel)} disabled={guardar.isPending} className="min-h-11">
          {tipos.map((t) => <option key={t} value={t}>{t}{e.cartillas?.[t] ? ' (modificado)' : ''}</option>)}
        </Select>
      </div>
      <p className="mb-3 text-sm text-slate-700"><b className="text-slate-900">{e.codigo} {tipo}</b>: {filas.length} repuestos · {modificada ? 'lista modificada' : filas.length || sucio ? 'lista original' : 'todavía sin lista'}. Lo que guardes vale solo para este equipo y no cambia el stock ni las SOLPED ya hechas.</p>
      {otros.length > 0 && <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Cambios sin guardar en: {otros.join(', ')}</p>}

      <datalist id="cartilla-partes">{items.map((i) => <option key={i.key} value={i.codigo_norm}>{i.descripcion}</option>)}</datalist>
      <fieldset disabled={guardar.isPending} className={`${SURFACE} p-2 md:p-3`}>
        <legend className="sr-only">Repuestos del {tipo} de {e.codigo}</legend>
        <div className={`hidden gap-2 px-1 pb-1 text-xs font-semibold text-slate-600 md:grid ${COLS}`} aria-hidden><span>Código</span><span>Descripción</span><span>Cantidad</span><span>Unidad</span></div>
        <ul className="divide-y divide-slate-200 md:divide-y-0">
          {filas.map((f, i) => (
            <li key={i} className={`grid grid-cols-[1fr_1fr_2.75rem] gap-2 py-3 md:px-1 md:py-1 ${COLS}`}>
              <input list="cartilla-partes" value={f.c} onChange={(ev) => alCodigo(i, ev.target.value)} placeholder="Buscar código o nombre" aria-label={`Código ${i + 1}`} className={`${IN} col-span-2 font-mono md:col-span-1`} />
              <input value={f.d} onChange={(ev) => setF(i, { d: ev.target.value.toUpperCase() })} placeholder="Descripción" aria-label={`Descripción ${i + 1}`} aria-invalid={sucio && !f.d.trim()} className={`${IN} order-last col-span-3 md:order-none md:col-span-1`} />
              <input type="number" min="0" step="any" inputMode="decimal" value={f.n} onChange={(ev) => setF(i, { n: ev.target.value })} placeholder="Cantidad" aria-label={`Cantidad ${i + 1}`} aria-invalid={sucio && !(Number(f.n) > 0)} className={`${IN} order-last md:order-none`} />
              <select value={f.u} onChange={(ev) => setF(i, { u: ev.target.value })} aria-label={`Unidad ${i + 1}`} className={`${IN} order-last cursor-pointer md:order-none`}>
                {[...new Set([...UNIDADES, f.u])].map((u) => <option key={u}>{u}</option>)}
              </select>
              <button type="button" onClick={() => cambiar(filas.filter((_, j) => j !== i))} aria-label={`Quitar ${f.d || `fila ${i + 1}`}`} title="Quitar"
                className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"><Trash2 size={18} aria-hidden /></button>
              {sucio && items.length > 0 && !porNorm.has(normCodigo(f.c)) && <p className="order-last col-span-full text-xs text-amber-800">{f.c.trim() ? 'Este código no está en almacén: revisa que la descripción sea la correcta.' : 'Sin código no se puede comparar con el stock.'}</p>}
            </li>
          ))}
        </ul>
        {!filas.length && <p className="px-1 py-4 text-sm text-slate-600">Sin repuestos. Toca «Agregar repuesto».</p>}
        <Button variant="outline" className="mt-2 min-h-11 w-full md:w-auto" onClick={() => cambiar([...filas, { c: '', d: '', u: 'UND', n: '1' }])}><Plus size={16} aria-hidden />Agregar repuesto</Button>
      </fieldset>

      <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center">
        <Button className="min-h-11" onClick={alGuardar} disabled={!sucio || guardar.isPending || !filas.length || filas.some(mala)}><Save size={16} aria-hidden />{guardar.isPending ? 'Guardando…' : 'Guardar cambios'}</Button>
        {sucio && <Button variant="outline" className="min-h-11" onClick={soltar} disabled={guardar.isPending}>Descartar</Button>}
        {modificada && !sucio && <Button variant="outline" className="min-h-11" onClick={original} disabled={guardar.isPending}><RotateCcw size={16} aria-hidden />Volver a la lista original</Button>}
        <p role="status" className="text-sm font-medium text-emerald-800">{aviso}</p>
      </div>
      {sucio && filas.some(mala) && <p className="mt-2 text-sm text-red-700">Cada repuesto necesita descripción y una cantidad mayor que 0.</p>}
      {guardar.error && <p role="alert" className="mt-2 text-sm text-red-700">No se guardó: {guardar.error.message}. Tus cambios siguen aquí, vuelve a intentar.</p>}
    </div>
  )
}
