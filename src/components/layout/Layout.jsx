import { useState } from 'react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { Menu, Smartphone } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { ErrorPantalla } from '../ErrorPantalla'

export function Layout() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  return (
    <div className="flex h-dvh bg-slate-50 overflow-hidden">
      <Sidebar open={open} onClose={() => setOpen(false)} />
      <main className="flex-1 min-w-0 overflow-auto flex flex-col">
        {/* Barra superior solo en celular/tablet; en PC (lg+) no aparece */}
        <div className="lg:hidden sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 bg-slate-950 px-2 text-white">
          <button onClick={() => setOpen(true)} aria-label="Abrir menú" className="flex h-11 w-11 items-center justify-center rounded-lg active:bg-white/10">
            <Menu size={24} />
          </button>
          <span className="flex-1 font-bold tracking-wide">ARC CMMS</span>
          <Link to="/campo" className="flex min-h-11 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold active:bg-emerald-700">
            <Smartphone size={16} /> Campo
          </Link>
        </div>
        <ErrorPantalla key={pathname}><Outlet /></ErrorPantalla>
      </main>
    </div>
  )
}
