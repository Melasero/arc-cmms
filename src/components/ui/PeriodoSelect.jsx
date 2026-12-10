import { CalendarDays } from 'lucide-react'

const nombreMes = (m) => {
  const [y, mm] = m.split('-').map(Number)
  const s = new Date(y, mm - 1, 1).toLocaleString('es-PE', { month: 'long', year: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function PeriodoSelect({ value, onChange, meses }) {
  return (
    <label className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 cursor-pointer">
      <CalendarDays size={15} className="text-sky-500" aria-hidden />
      <span className="sr-only">Período</span>
      <select value={value} onChange={e => onChange(e.target.value)}
        className="bg-transparent outline-none cursor-pointer text-slate-700">
        {meses.map(m => <option key={m} value={m}>{nombreMes(m)}</option>)}
      </select>
    </label>
  )
}
