import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard, Wrench, ClipboardList, CalendarClock,
  Truck, BarChart3, CircleDot, PackageSearch,
  Wind, ShieldCheck, Gauge, MessageSquare, Smartphone, LogOut, Activity, Boxes
} from 'lucide-react'
import { supabase } from '../../lib/supabase'

const NAV = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/equipos', icon: Truck, label: 'Equipos' },
  { to: '/ordenes', icon: ClipboardList, label: 'Órdenes de Trabajo' },
  { to: '/disponibilidad', icon: Activity, label: 'Disponibilidad' },
  { to: '/mantenimiento', icon: CalendarClock, label: 'Plan de Mantenimiento' },
  { to: '/neumaticos', icon: CircleDot, label: 'Neumáticos' },
  { to: '/repuestos', icon: Boxes, label: 'Repuestos y Almacén' },
  { to: '/backlogs', icon: PackageSearch, label: 'Backlogs Repuestos' },
  { to: '/observaciones', icon: MessageSquare, label: 'Observaciones' },
  { to: '/monoxido', icon: Wind, label: 'Monóxido CO' },
  { to: '/frenos', icon: Gauge, label: 'Control Frenos' },
  { to: '/revisiones-tecnicas', icon: ShieldCheck, label: 'Revisiones Técnicas' },
  { to: '/reportes', icon: BarChart3, label: 'Reportes' },
  { to: '/campo', icon: Smartphone, label: 'Modo Campo (celular)' },
]

const linkCls = ({ isActive }) =>
  `flex items-center gap-3 pl-3 pr-3 py-2.5 rounded-lg text-sm border-l-2 transition-all duration-150 ${
    isActive
      ? 'bg-emerald-500/15 text-white font-medium border-emerald-400'
      : 'text-slate-400 border-transparent hover:bg-white/5 hover:text-slate-100'
  }`

export function Sidebar({ open, onClose }) {
  return (
    <>
    {/* Fondo oscuro del menú en celular */}
    {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={onClose} />}
    <aside onClick={e => e.target.closest('a') && onClose?.()}
      className={`w-64 lg:w-60 shrink-0 bg-slate-950 flex flex-col h-dvh fixed inset-y-0 left-0 z-50 transition-transform duration-200 lg:sticky lg:top-0 lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
      {/* Marca */}
      <div className="flex items-center gap-3 px-4 h-16 border-b border-white/10">
        <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-emerald-500/15 ring-1 ring-emerald-400/30">
          <Wrench size={16} className="text-emerald-400" />
        </div>
        <div>
          <div className="text-sm font-bold text-white leading-none tracking-wide">ARC CMMS</div>
          <div className="text-[11px] text-slate-500 mt-1 uppercase tracking-widest">Mantenimiento</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-0.5">
        {NAV.map(({ to, icon: Icon, label }) => (
          <NavLink key={to} to={to} end={to === '/'} className={linkCls}>
            {({ isActive }) => (
              <>
                <Icon size={16} className={isActive ? 'text-emerald-400' : ''} />
                <span className="flex-1">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="px-2 py-3 border-t border-white/10">
        <button onClick={() => supabase.auth.signOut()} className={`w-full ${linkCls({ isActive: false })}`}>
          <LogOut size={16} />
          Cerrar sesión
        </button>
      </div>
    </aside>
    </>
  )
}
