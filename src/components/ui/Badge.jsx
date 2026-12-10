import { BADGE_COLORS } from '../../lib/constants'

export function Badge({ value, label }) {
  const cls = BADGE_COLORS[value] ?? 'bg-slate-500/20 text-slate-400 border-slate-500/30'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {label ?? value}
    </span>
  )
}
