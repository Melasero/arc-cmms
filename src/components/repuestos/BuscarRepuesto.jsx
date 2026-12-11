import { useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '../ui/Input'
import { useBuscarRepuesto } from '../../hooks/useRepuestos'
import { usd } from '../../lib/repuestos'

// Buscador del catálogo ALMACEN GDS (código, descripción, precio y stock)
export function BuscarRepuesto({ onAgregar, placeholder = 'Agregar repuesto: código o descripción' }) {
  const [q, setQ] = useState('')
  const { data = [], isFetching } = useBuscarRepuesto(q)
  return (
    <div className="relative">
      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
      <Input aria-label="Buscar repuesto en almacén GDS" value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} className="pl-8 w-full" />
      {q.trim().length >= 2 && (
        <ul className="absolute z-20 mt-1 w-full max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {!data.length && <li className="px-3 py-2 text-sm text-slate-500">{isFetching ? 'Buscando…' : 'Sin resultados'}</li>}
          {data.map(r => (
            <li key={`${r.franquicia}|${r.codigo}`}>
              <button type="button" onClick={() => { onAgregar(r); setQ('') }}
                className="w-full text-left px-3 py-2 hover:bg-slate-50 cursor-pointer flex items-center gap-3 text-sm">
                <span className="font-mono text-slate-900 shrink-0">{r.codigo}</span>
                <span className="flex-1 truncate text-slate-600">{r.descripcion}</span>
                <span className="tabular-nums text-slate-900">{usd(r.precio_usd)}</span>
                <span className={`tabular-nums text-xs w-14 text-right ${r.stock_gds > 0 ? 'text-emerald-700' : 'text-red-600'}`}>stk {r.stock_gds}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
