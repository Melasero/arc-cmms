import { useState, useMemo } from 'react'
import { Search } from 'lucide-react'
import { Input } from '../ui/Input'
import { Button } from '../ui/Button'
import { useUnirRepuesto, useIngresosTodos, useSalidas, useAjustes } from '../../hooks/useRepuestos'
import { Responsable, leerResponsable } from './ConteoFisico'
import { indexar, parecidos } from '../../lib/stockAlmacen'
import { normCodigo } from '../../lib/repuestos'

const nf = (n) => (n == null ? '—' : Number(n).toLocaleString('es-PE'))
const fmtF = (d) => (d ? d.split('-').reverse().join('/') : '—')

// Movimientos por código (solo lectura): guías, vales no anulados, ajustes y la fecha del último
function useMovimientos(codigos) {
  const ing = useIngresosTodos(), sal = useSalidas(), aju = useAjustes()
  const clave = codigos.join('|')
  return useMemo(() => {
    if (!ing.data || !sal.data || !aju.data) return null
    const out = Object.fromEntries(clave.split('|').map((c) => [c, { guias: 0, vales: 0, ajustes: 0, ultimo: '' }]))
    const marcar = (c, f, k) => {
      const m = out[normCodigo(c)]
      if (!m) return
      m[k]++
      const d = String(f ?? '').slice(0, 10)
      if (d > m.ultimo) m.ultimo = d
    }
    const codigosDe = (items) => new Set((items ?? []).map((i) => normCodigo(i.codigo_norm)))
    for (const g of ing.data) for (const c of codigosDe(g.items)) marcar(c, g.fecha ?? g.created_at, 'guias')
    for (const v of sal.data) if (!v.anulado) for (const c of codigosDe(v.items)) marcar(c, v.fecha ?? v.created_at, 'vales')
    for (const a of aju.data) marcar(a.codigo_norm, a.created_at, 'ajustes')
    return out
  }, [ing.data, sal.data, aju.data, clave])
}

// Elegir el repuesto correcto para un duplicado, compararlos lado a lado y unirlos (ver useUnirRepuesto)
export function UnirRepuesto({ dup, items, onClose }) {
  const unir = useUnirRepuesto()
  const [q, setQ] = useState(dup.descripcion ?? '')
  const [destino, setDestino] = useState(null)
  const [revisado, setRevisado] = useState(false)
  const [responsable, setResponsable] = useState(leerResponsable())
  const candidatos = useMemo(() => items.filter((f) => f.fila && f.key !== dup.key && f.codigo_norm !== dup.codigo_norm), [items, dup])
  const sugeridos = useMemo(() => parecidos(indexar(candidatos), dup.descripcion, 5), [candidatos, dup])
  // todas las palabras deben aparecer: "cinta aislante negro" encuentra "CINTA AISLANTE COLOR NEGRO"
  const palabras = q.toLowerCase().split(/\s+/).filter(Boolean)
  const opciones = candidatos.filter((f) => palabras.every((p) => `${f.codigo} ${f.descripcion}`.toLowerCase().includes(p))).slice(0, 30)
  const mov = useMovimientos(destino ? [normCodigo(dup.codigo_norm), normCodigo(destino.codigo_norm)] : [])

  const confirmar = () => unir.mutate({ dup, destino, responsable }, {
    onSuccess: onClose,
    onError: (e) => alert('No se pudo unir: ' + e.message),
  })

  if (destino) {
    const d = dup, t = destino
    const md = mov?.[normCodigo(d.codigo_norm)], mt = mov?.[normCodigo(t.codigo_norm)]
    const m = (x, k) => (x ? (k === 'ultimo' ? fmtF(x[k]) : nf(x[k])) : '…')
    const total = (t.stock ?? 0) + (d.stock ?? 0)
    const filas = [
      ['Código', d.codigo, t.codigo, t.codigo, 'font-mono'],
      ['Descripción', d.descripcion, t.descripcion, t.descripcion],
      ['Stock', nf(d.stock), nf(t.stock), <b key="s">{nf(total)}</b>, 'tabular-nums'],
      ['Ubicación', d.ubicacion || '—', t.ubicacion || '—', t.ubicacion || d.ubicacion || '—'],
      ['Mínimo', nf(d.minimo), nf(t.minimo), nf(t.minimo ?? d.minimo), 'tabular-nums'],
      ['Crítico', d.critico ? 'Sí' : 'No', t.critico ? 'Sí' : 'No', t.critico ? 'Sí' : 'No'],
      ['Foto', d.imagen ? 'Sí' : 'No', t.imagen ? 'Sí' : 'No', t.imagen || d.imagen ? 'Sí' : 'No'],
      ['Guías', m(md, 'guias'), m(mt, 'guias'), 'cada una sigue con su código', 'tabular-nums'],
      ['Vales', m(md, 'vales'), m(mt, 'vales'), 'el consumo se suma al que queda', 'tabular-nums'],
      ['Ajustes', m(md, 'ajustes'), m(mt, 'ajustes'), '+ los 2 de esta unión', 'tabular-nums'],
      ['Último movimiento', m(md, 'ultimo'), m(mt, 'ultimo'), '—', 'tabular-nums'],
    ]
    return (
      <div className="flex flex-col gap-4">
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">Dato</th><th className="px-3 py-2 text-red-700">Se deja de usar</th><th className="px-3 py-2 text-emerald-700">Se queda</th><th className="px-3 py-2">Así quedará</th></tr>
            </thead>
            <tbody>
              {filas.map(([dato, a, b, c, cls = '']) => (
                <tr key={dato} className="border-t border-slate-100 align-top">
                  <th scope="row" className="px-3 py-2 text-left font-medium text-slate-500 whitespace-nowrap">{dato}</th>
                  <td className={`px-3 py-2 text-slate-700 ${cls}`}>{a}</td>
                  <td className={`px-3 py-2 text-slate-900 ${cls}`}>{b}</td>
                  <td className={`px-3 py-2 bg-emerald-50/60 text-slate-900 ${cls}`}>{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="text-sm text-slate-700 list-disc pl-5 space-y-1">
          <li><b className="font-mono">{d.codigo}</b> deja de aparecer en el almacén. Las guías y vales ya cargados no cambian.</li>
          <li>Las próximas guías que traigan <b className="font-mono">{d.codigo}</b> sumarán a <b className="font-mono">{t.codigo}</b>.</li>
          <li>Queda en el historial de ajustes: <span className="font-mono">{d.codigo}</span> {nf(d.stock)} → 0 y <span className="font-mono">{t.codigo}</span> {nf(t.stock)} → {nf(total)} (Error de registro · Unión {d.codigo} → {t.codigo}).</li>
        </ul>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
          <input type="checkbox" checked={revisado} onChange={(e) => setRevisado(e.target.checked)} className="size-5 accent-emerald-600" />
          Revisé ambos códigos: es el mismo repuesto
        </label>
        <Responsable value={responsable} onChange={setResponsable} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setDestino(null); setRevisado(false) }} disabled={unir.isPending}>Volver</Button>
          <Button onClick={confirmar} disabled={unir.isPending || !revisado || !responsable.trim()}>{unir.isPending ? 'Uniendo…' : 'Unir'}</Button>
        </div>
      </div>
    )
  }

  const opcion = (f) => (
    <li key={f.key}>
      <button type="button" onClick={() => setDestino(f)} className="w-full flex items-center gap-3 px-3 py-2 text-left text-sm hover:bg-emerald-50 cursor-pointer">
        <span className="font-mono text-slate-900 w-40 shrink-0 truncate">{f.codigo}</span>
        <span className="flex-1 text-slate-600">{f.descripcion}</span>
        <span className="tabular-nums text-slate-500">{nf(f.stock)}</span>
      </button>
    </li>
  )
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">Elige el repuesto correcto. <span className="font-mono">{dup.codigo}</span> ({nf(dup.stock)} unid.) se sumará a ese. Antes de unir verás los dos lado a lado.</p>
      {sugeridos.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50">
          <p className="px-3 pt-2 text-xs font-semibold uppercase tracking-wide text-amber-800">Se parecen (toca para comparar)</p>
          <ul className="divide-y divide-amber-200">{sugeridos.map(opcion)}</ul>
        </div>
      )}
      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <Input aria-label="Buscar repuesto correcto" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código o descripción" className="pl-9 w-full" />
      </div>
      <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200/80">
        {opciones.map(opcion)}
        {!opciones.length && <li className="px-3 py-6 text-center text-sm text-slate-500">Sin resultados: prueba con menos palabras</li>}
      </ul>
    </div>
  )
}
