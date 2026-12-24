export const SURFACE = 'bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)]'

export function Card({ children, className = '' }) {
  return (
    <div className={`${SURFACE} p-5 ${className}`}>
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, action }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4 break-after-avoid">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

// Semáforo unificado de toda la app
export const TONOS = {
  red: { txt: 'text-red-600', bg: 'bg-red-50', ring: 'ring-red-500', border: 'border-red-200' },
  amber: { txt: 'text-amber-600', bg: 'bg-amber-50', ring: 'ring-amber-500', border: 'border-amber-200' },
  emerald: { txt: 'text-emerald-600', bg: 'bg-emerald-50', ring: 'ring-emerald-500', border: 'border-emerald-200' },
  sky: { txt: 'text-sky-600', bg: 'bg-sky-50', ring: 'ring-sky-500', border: 'border-sky-200' },
  violet: { txt: 'text-violet-600', bg: 'bg-violet-50', ring: 'ring-violet-500', border: 'border-violet-200' },
  slate: { txt: 'text-slate-600', bg: 'bg-slate-100', ring: 'ring-slate-400', border: 'border-slate-200' },
}

// Tarjeta KPI: icono en contenedor suave, número grande tabular, sub-etiqueta.
// Con onClick se vuelve filtro (active = anillo de color). alert = fondo y borde del tono para destacarla.
export function KpiCard({ icon: Icon, label, value, sub, tone = 'slate', onClick, active, alert }) {
  const t = TONOS[tone] ?? TONOS.slate
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      onClick={onClick}
      {...(onClick && { 'aria-pressed': !!active, type: 'button' })}
      className={`${alert ? `rounded-xl border ${t.border} ${t.bg}` : SURFACE} p-4 flex items-center gap-4 text-left transition-all duration-150 ${onClick ? 'cursor-pointer hover:border-slate-300 hover:shadow-sm' : ''} ${active ? `ring-2 ${t.ring} ring-offset-1` : ''}`}
    >
      {Icon && (
        <span className={`w-11 h-11 shrink-0 rounded-lg flex items-center justify-center ${alert ? 'bg-white' : t.bg}`}>
          <Icon size={20} className={t.txt} />
        </span>
      )}
      <span className="min-w-0">
        <span className="block text-xs font-medium text-slate-500 truncate">{label}</span>
        <span className="block text-3xl font-bold tracking-tight tabular-nums text-slate-900 leading-tight">{value}</span>
        {sub && <span className="block text-xs text-slate-500 truncate">{sub}</span>}
      </span>
    </Tag>
  )
}

// Estado vacío: icono en círculo suave, mensaje y CTA opcional
export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      {Icon && (
        <span className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center mb-4">
          <Icon size={24} className="text-slate-500" />
        </span>
      )}
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {text && <p className="text-sm text-slate-500 mt-1 max-w-sm">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

// Badge de estado con punto indicador
export function StatusDot({ tone = 'slate', children }) {
  const t = TONOS[tone] ?? TONOS.slate
  const dot = { red: 'bg-red-500', amber: 'bg-amber-500', emerald: 'bg-emerald-500', sky: 'bg-sky-500', violet: 'bg-violet-500', slate: 'bg-slate-400' }[tone]
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${t.bg} ${t.txt}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot} ${tone === 'emerald' ? 'shadow-[0_0_6px] shadow-emerald-400' : ''}`} />
      {children}
    </span>
  )
}
