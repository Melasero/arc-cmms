import { useMemo, useState } from 'react'
import { Search, Undo2, Save } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { useSalidas, useEditarRepuesto, useMarcarCritico } from '../../hooks/useRepuestos'
import { normCodigo } from '../../lib/repuestos'

const DIAS_REPOSICION = 30 // lo que tarda en llegar un pedido desde la SOLPED
const PAGINA = 60
const nf = (n) => Number(n ?? 0).toLocaleString('es-PE', { maximumFractionDigits: 1 })
const FILTROS = [
  ['critsinmin', 'Críticos sin mínimo'], ['sinmin', 'Sin mínimo definido'], ['criticos', 'Críticos'],
  ['consumosinmin', 'Con consumo sin mínimo'], ['todos', 'Todos'],
]
const sinMin = (i) => !(i.minimo > 0)

// Edición en bloque de stock mínimo y críticos. Nunca toca el stock.
export function MinimosCriticos({ items, onClose }) {
  const salidas = useSalidas()
  const editar = useEditarRepuesto()
  const marcar = useMarcarCritico()
  const [filtro, setFiltro] = useState('critsinmin')
  const [q, setQ] = useState('')
  const [ubi, setUbi] = useState('')
  const [limite, setLimite] = useState(PAGINA)
  const [cambios, setCambios] = useState(() => new Map()) // key → { minimo?: string, critico?: bool }
  const [guardando, setGuardando] = useState(false)

  // Consumo neto de 60 días por código (vales no anulados) y sugerido = consumo diario × 30 días
  const { consumo, dias } = useMemo(() => {
    const vales = (salidas.data ?? []).filter((s) => !s.anulado)
    const hoy = new Date()
    const desde = new Date(hoy - 60 * 864e5).toISOString().slice(0, 10)
    const primero = vales.map((s) => s.fecha).filter(Boolean).sort()[0]
    const dias = primero ? Math.max(1, Math.min(60, Math.round((hoy - new Date(primero)) / 864e5))) : 60
    const consumo = new Map()
    for (const s of vales) if ((s.fecha ?? '') >= desde)
      for (const it of s.items ?? []) consumo.set(it.codigo_norm, (consumo.get(it.codigo_norm) ?? 0) + (Number(it.despachado) || 0) - (Number(it.devuelto) || 0))
    return { consumo, dias }
  }, [salidas.data])
  const c60 = (i) => Math.max(0, consumo.get(i.codigo_norm) ?? 0)
  const sugerido = (i) => (c60(i) > 0 ? Math.ceil((c60(i) / dias) * DIAS_REPOSICION) : null)

  const ubicaciones = useMemo(() => [...new Set(items.map((i) => i.ubicacion).filter(Boolean))].sort(), [items])
  const lista = useMemo(() => {
    const t = q.trim().toUpperCase(), tn = normCodigo(q)
    return items.filter((i) => {
      if (ubi && i.ubicacion !== ubi) return false
      if (t && !(tn && i.codigo_norm?.includes(tn)) && !i.descripcion?.toUpperCase().includes(t)) return false
      if (cambios.has(i.key)) return true // lo que estás editando no desaparece al cambiarlo
      if (filtro === 'critsinmin') return i.critico && sinMin(i)
      if (filtro === 'sinmin') return sinMin(i)
      if (filtro === 'criticos') return i.critico
      if (filtro === 'consumosinmin') return sinMin(i) && c60(i) > 0
      return true
    }).sort((a, b) => c60(b) - c60(a) || String(a.descripcion).localeCompare(String(b.descripcion), 'es'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, filtro, q, ubi, consumo])

  const cambiar = (i, campo, valor) => setCambios((m) => {
    const n = new Map(m), c = { ...(n.get(i.key) ?? {}), [campo]: valor }
    const original = campo === 'minimo' ? (i.minimo > 0 ? String(i.minimo) : '') : !!i.critico
    if ((campo === 'minimo' ? String(valor).trim() : valor) === original) delete c[campo]
    Object.keys(c).length ? n.set(i.key, c) : n.delete(i.key)
    return n
  })
  const valMin = (i) => cambios.get(i.key)?.minimo ?? (i.minimo > 0 ? String(i.minimo) : '')
  const valCrit = (i) => cambios.get(i.key)?.critico ?? !!i.critico

  async function guardar() {
    setGuardando(true)
    const porKey = new Map(items.map((i) => [i.key, i]))
    const pendientes = new Map(cambios)
    try {
      for (const [key, c] of cambios) {
        const item = porKey.get(key)
        // primero el mínimo: a un crítico que no estaba en almacén le crea su fila
        if ('minimo' in c) await editar.mutateAsync({ item, campo: 'stock_minimo', valor: c.minimo })
        if ('critico' in c) await marcar.mutateAsync({ item, critico: c.critico })
        pendientes.delete(key)
      }
    } catch (e) {
      alert(`No se pudo guardar: ${e.message}. Quedan ${pendientes.size} cambios sin guardar.`)
    }
    setCambios(pendientes)
    setGuardando(false)
  }

  const cerrar = () => (!cambios.size || confirm(`Hay ${cambios.size} cambios sin guardar. ¿Cerrar igual?`)) && onClose()
  const enfocarSiguiente = (e) => {
    if (e.key !== 'Enter') return
    const todos = [...document.querySelectorAll('input[data-minimo]')]
    todos[todos.indexOf(e.target) + 1]?.focus()
  }

  return (
    <Modal open onClose={cerrar} title="Mínimos y críticos" size="xl" safeClose>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {FILTROS.map(([k, t]) => (
            <button key={k} onClick={() => { setFiltro(k); setLimite(PAGINA) }}
              className={`rounded-full border px-3 py-1.5 text-sm ${filtro === k ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{t}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-56 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => { setQ(e.target.value); setLimite(PAGINA) }} placeholder="Buscar código o descripción" className="pl-9" />
          </div>
          <select value={ubi} onChange={(e) => setUbi(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Todas las ubicaciones</option>
            {ubicaciones.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
        <p className="text-xs text-slate-500">
          {lista.length} repuestos · Sugerido = consumo de {dias} días ÷ {dias} × {DIAS_REPOSICION} días de reposición (solo referencia, no se guarda solo). El stock no se toca.
        </p>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">Código</th><th className="px-3 py-2 text-left">Descripción</th>
                <th className="px-3 py-2 text-right">Stock</th><th className="px-3 py-2 text-right">Consumo 60 d</th>
                <th className="px-3 py-2 text-right">Sugerido</th><th className="px-3 py-2 text-left">Mínimo</th>
                <th className="px-3 py-2 text-center">Crítico</th>
              </tr>
            </thead>
            <tbody>
              {lista.slice(0, limite).map((i) => {
                const sug = sugerido(i), cambio = cambios.has(i.key)
                return (
                  <tr key={i.key} className={`border-t border-slate-100 ${cambio ? 'bg-amber-50' : ''}`}>
                    <td className="px-3 py-1.5 font-mono text-xs">{i.codigo}</td>
                    <td className="px-3 py-1.5">{i.descripcion}</td>
                    <td className={`px-3 py-1.5 text-right font-semibold ${valMin(i) && i.stock <= Number(valMin(i)) ? 'text-red-600' : ''}`}>{nf(i.stock)}</td>
                    <td className="px-3 py-1.5 text-right">{c60(i) ? nf(c60(i)) : '—'}</td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      {sug == null ? '—' : <>{sug}<button onClick={() => cambiar(i, 'minimo', String(sug))} className="ml-2 rounded px-1.5 text-xs text-emerald-700 hover:bg-emerald-50">← usar</button></>}
                    </td>
                    <td className="px-3 py-1.5">
                      <input data-minimo type="number" min="0" inputMode="decimal" value={valMin(i)} onKeyDown={enfocarSiguiente}
                        onChange={(e) => cambiar(i, 'minimo', e.target.value)} placeholder="—"
                        className="w-20 rounded-md border border-slate-300 px-2 py-1 text-right" />
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <input type="checkbox" checked={valCrit(i)} onChange={(e) => cambiar(i, 'critico', e.target.checked)} className="h-4 w-4 accent-red-600" />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {lista.length > limite && <button onClick={() => setLimite((l) => l + PAGINA)} className="w-full py-2 text-sm text-emerald-700 hover:bg-slate-50">Ver {Math.min(PAGINA, lista.length - limite)} más</button>}
          {!lista.length && <p className="p-6 text-center text-sm text-slate-500">Nada en este filtro.</p>}
        </div>

        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white pt-3">
          <span className="mr-auto text-sm text-slate-600">{cambios.size ? `${cambios.size} cambios sin guardar` : 'Sin cambios'}</span>
          <Button variant="outline" onClick={() => setCambios(new Map())} disabled={!cambios.size || guardando}><Undo2 size={16} />Deshacer</Button>
          <Button onClick={guardar} disabled={!cambios.size || guardando}><Save size={16} />{guardando ? 'Guardando…' : `Guardar cambios (${cambios.size})`}</Button>
        </div>
      </div>
    </Modal>
  )
}
