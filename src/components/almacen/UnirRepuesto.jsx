import { useState } from 'react'
import { Search, ArrowRight } from 'lucide-react'
import { Input } from '../ui/Input'
import { Button } from '../ui/Button'
import { useUnirRepuesto } from '../../hooks/useRepuestos'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

// Elegir el repuesto correcto para un duplicado y unirlos (ver useUnirRepuesto)
export function UnirRepuesto({ dup, items, onClose }) {
  const unir = useUnirRepuesto()
  const [q, setQ] = useState(dup.descripcion ?? '')
  const [destino, setDestino] = useState(null)
  // todas las palabras deben aparecer: "cinta aislante negro" encuentra "CINTA AISLANTE COLOR NEGRO"
  const palabras = q.toLowerCase().split(/\s+/).filter(Boolean)
  const opciones = items
    .filter(f => f.fila && f.key !== dup.key)
    .filter(f => palabras.every(p => `${f.codigo} ${f.descripcion}`.toLowerCase().includes(p)))
    .slice(0, 30)

  const confirmar = () => unir.mutate({ dup, destino }, {
    onSuccess: onClose,
    onError: (e) => alert('No se pudo unir: ' + e.message),
  })

  if (destino) return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div className="rounded-lg border border-slate-200 px-3 py-2"><p className="font-mono text-slate-900">{dup.codigo}</p><p className="text-slate-500">{dup.descripcion}</p></div>
        <ArrowRight size={18} className="text-slate-400" aria-hidden />
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2"><p className="font-mono text-slate-900">{destino.codigo}</p><p className="text-slate-600">{destino.descripcion}</p></div>
      </div>
      <ul className="text-sm text-slate-700 list-disc pl-5 space-y-1">
        <li>Stock de <b className="font-mono">{destino.codigo}</b>: <span className="tabular-nums">{nf(destino.stock)} → <b>{nf(destino.stock + dup.stock)}</b></span></li>
        <li><b className="font-mono">{dup.codigo}</b> deja de aparecer en el almacén. Las guías ya cargadas no cambian.</li>
        <li>Las próximas guías que traigan <b className="font-mono">{dup.codigo}</b> sumarán a <b className="font-mono">{destino.codigo}</b>.</li>
      </ul>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setDestino(null)} disabled={unir.isPending}>Volver</Button>
        <Button onClick={confirmar} disabled={unir.isPending}>{unir.isPending ? 'Uniendo…' : 'Unir'}</Button>
      </div>
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">Elige el repuesto correcto. <span className="font-mono">{dup.codigo}</span> ({nf(dup.stock)} unid.) se sumará a ese.</p>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <Input autoFocus aria-label="Buscar repuesto correcto" value={q} onChange={e => setQ(e.target.value)} placeholder="Código o descripción" className="pl-9 w-full" />
      </div>
      <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200/80">
        {opciones.map(f => (
          <li key={f.key}>
            <button type="button" onClick={() => setDestino(f)} className="w-full flex items-center gap-3 px-3 py-2 text-left text-sm hover:bg-emerald-50 cursor-pointer">
              <span className="font-mono text-slate-900 w-40 shrink-0 truncate">{f.codigo}</span>
              <span className="flex-1 text-slate-600">{f.descripcion}</span>
              <span className="tabular-nums text-slate-500">{nf(f.stock)}</span>
            </button>
          </li>
        ))}
        {!opciones.length && <li className="px-3 py-6 text-center text-sm text-slate-500">Sin resultados: prueba con menos palabras</li>}
      </ul>
    </div>
  )
}
