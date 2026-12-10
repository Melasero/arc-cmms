// Encabezado de cada vista: breadcrumb sutil, título y CTA principal a la derecha
export function PageHeader({ title, subtitle, action }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 mb-1">ARC CMMS <span className="mx-1 text-slate-400">/</span> {title}</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  )
}
