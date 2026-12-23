import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import {
  Activity, Wrench, ClipboardList, CalendarClock,
  Truck, CircleDot, PackageSearch,
  Wind, ShieldCheck, Gauge, Smartphone, LogOut, MessageSquare, Boxes, Timer, Users, Radio, Siren, ShoppingCart, Target
} from 'lucide-react'
import { supabase } from '../../lib/supabase'

const GRUPOS = [
  ['Principal', [
    { to: '/', icon: Activity, label: 'Disponibilidad' },
    { to: '/control', icon: Siren, label: 'Centro de Control' },
    { to: '/plan-accion', icon: Target, label: 'Plan de acción' },
    { to: '/equipos', icon: Truck, label: 'Equipos' },
    { to: '/en-vivo', icon: Radio, label: 'Operativos en vivo', vivo: true },
  ]],
  ['Operaciones', [
    { to: '/ordenes', icon: ClipboardList, label: 'Órdenes de Trabajo' },
    { to: '/mantenimiento', icon: CalendarClock, label: 'Plan de Mantenimiento' },
    { to: '/horometros', icon: Timer, label: 'Horómetros' },
    { to: '/neumaticos', icon: CircleDot, label: 'Neumáticos' },
    { to: '/backlogs', icon: PackageSearch, label: 'Backlogs Repuestos' },
    { to: '/almacen', icon: Boxes, label: 'Almacén' },
    { to: '/pedidos', icon: ShoppingCart, label: 'Pedidos' },
  ]],
  ['Control', [
    { to: '/observaciones', icon: MessageSquare, label: 'Observaciones' },
    { to: '/operaciones', icon: Users, label: 'Operaciones' },
    { to: '/monoxido', icon: Wind, label: 'Monóxido CO' },
    { to: '/frenos', icon: Gauge, label: 'Control Frenos' },
    { to: '/revisiones-tecnicas', icon: ShieldCheck, label: 'Revisiones Técnicas' },
  ]],
  ['Sistema', [
    { to: '/campo', icon: Smartphone, label: 'Mantenimiento Taller (celular)' },
  ]],
]

const linkCls = ({ isActive }) =>
  `relative flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
    isActive
      ? 'bg-white/[0.08] text-white font-medium before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-full before:bg-emerald-400'
      : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
  }`

export function Sidebar({ open, onClose }) {
  const [correo, setCorreo] = useState('')
  useEffect(() => { supabase.auth.getSession().then(({ data }) => setCorreo(data.session?.user?.email ?? '')) }, [])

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
          <div className="text-[11px] text-slate-400 mt-1 uppercase tracking-widest">Mantenimiento</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {GRUPOS.map(([grupo, links]) => (
          <div key={grupo} className="mb-3">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-widest text-slate-400/90">{grupo}</div>
            <div className="space-y-0.5">
              {links.map(({ to, icon: Icon, label, vivo }) => (
                <NavLink key={to} to={to} end={to === '/'} className={vivo ? (a) => `${linkCls(a)} !bg-emerald-600 !text-white font-bold hover:!bg-emerald-500` : linkCls}>
                  {({ isActive }) => (
                    <>
                      <Icon size={16} className={isActive || vivo ? 'text-emerald-400' : ''} style={vivo ? { color: '#fff' } : undefined} aria-hidden />
                      <span className="flex-1">{label}</span>
                      {vivo && <span className="h-2 w-2 animate-ping rounded-full bg-white" aria-hidden />}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-2 border-t border-white/10">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="w-8 h-8 shrink-0 rounded-full bg-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center uppercase" aria-hidden>
            {correo.slice(0, 2) || 'AR'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium text-slate-200 truncate">{correo || 'Sesión activa'}</span>
            <span className="block text-[11px] text-slate-400">Supervisor</span>
          </span>
          <button onClick={() => supabase.auth.signOut()} title="Cerrar sesión" aria-label="Cerrar sesión"
            className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-300 hover:bg-white/5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
    </>
  )
}
