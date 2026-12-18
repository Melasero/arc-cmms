import { pmTipo, pmVis, tipoPM, intervaloPM } from '../../hooks/useMantenimiento'

const fmtCorta = (f) => f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}` : ''

// Ciclo PM: hechos en verde con su tipo ✓ y fecha; el próximo con anillo del color de urgencia; los futuros en blanco.
export default function CicloPM({ pmDone, nextNum, nextHoras, ring, base, linea, fechas = {} }) {
  const start = Math.max(1, nextNum - 2)
  const items = Array.from({ length: 5 }, (_, i) => start + i)
  return (
    <div className="relative flex items-start gap-3">
      <div className="absolute left-6 right-6 top-6 h-0.5 -translate-y-1/2 bg-slate-300" aria-hidden />
      {items.map(n => {
        const done = n <= pmDone
        const isNext = n === nextNum
        // hechos: el tipo que se registró; pendientes: por hora máquina (amarilla) o contador (blanca)
        const tipo = done ? fechas[n]?.t ?? pmTipo(n, linea) : tipoPM(n, nextHoras == null ? null : nextHoras + (n - nextNum) * intervaloPM(linea), linea)
        const cls = isNext ? `bg-white text-slate-900 border-slate-400 ring-2 ring-offset-2 ${ring}`
          : done ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-400 border-dashed border-slate-300'
        return (
          <div key={n} className="relative z-10 flex w-12 flex-col items-center gap-1"
            title={`PM#${pmVis(n, base)} — ${tipo}${done ? ` hecho ${fmtCorta(fechas[n]?.f)}` : isNext ? ' ← próximo' : ''}`}>
            <span className={`inline-flex h-12 w-12 flex-col items-center justify-center gap-0.5 rounded-full border text-[11px] font-bold leading-none ${cls}`}>
              <span className="text-[10px] font-medium opacity-80">#{pmVis(n, base)}</span>
              <span>{tipo}{done && ' ✓'}</span>
            </span>
            <span className={`whitespace-nowrap text-[10px] leading-none tabular-nums ${isNext ? 'font-bold text-slate-900' : 'text-slate-500'}`}>
              {done ? fmtCorta(fechas[n]?.f) || 'hecho' : isNext ? 'próximo' : ''}
            </span>
          </div>)
      })}
    </div>)
}
