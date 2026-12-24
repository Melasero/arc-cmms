import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'

const SIGUIENTE = { 0: 1, 1: -1, [-1]: 0 }
const TEXTO = { 0: 'orden normal', 1: 'primero los más cercanos a vencer', [-1]: 'primero los que más les falta' }

// dir: 0 = orden normal, 1 = primero lo más cercano a vencer, -1 = al revés
export function FlechaOrden({ dir, onChange, className = '', children }) {
  const Icono = dir === 0 ? ArrowUpDown : dir === 1 ? ArrowUp : ArrowDown
  return (
    <button type="button" onClick={() => onChange(SIGUIENTE[dir])} title={TEXTO[dir]} aria-label={`Ordenar por ${children}: ${TEXTO[dir]}`}
      className={`inline-flex items-center gap-1 py-1 uppercase tracking-wide cursor-pointer hover:text-slate-900 ${dir ? 'text-slate-900' : ''} ${className}`}>
      {children}<Icono size={15} className={dir ? 'text-emerald-600' : 'text-slate-400'} aria-hidden />
    </button>
  )
}
