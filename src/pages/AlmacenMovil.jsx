import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, Wrench, ImagePlus, PackagePlus, PackageMinus, PackageCheck, Layers, FileText, History, BarChart3, Search, ClipboardCheck, Zap } from 'lucide-react'
import Campo, { BuscarAlmacen } from './Campo'
import { CargaStock } from '../components/almacen/CargaStock'
import { ValeSalida } from '../components/almacen/ValeSalida'
import { ReporteSalidas } from '../components/almacen/ReporteSalidas'
import { Solped, HistorialSolped } from '../components/almacen/Solped'
import { Contraste } from '../components/almacen/Contraste'
import { PorEntregar, usePorEntregar } from '../components/almacen/SeguimientoBacklog'
import { useItemsAlmacen } from '../hooks/useRepuestos'
import { HistorialIngresos } from '../components/almacen/HistorialIngresos'
import { HistorialSalidas } from '../components/almacen/HistorialSalidas'
import { ConteoFisico } from '../components/almacen/ConteoFisico'
import { SalidaRapida } from '../components/almacen/SalidaRapida'

// Link solo para almacén: lo mismo que la PC, en botones grandes para el celular
const MODOS = {
  ubicar:     { label: 'Foto y ubicación', icon: ImagePlus, color: 'bg-sky-700' },
  buscar:     { label: 'Buscar repuesto', icon: Search, color: 'bg-blue-700' },
  ingreso:    { label: 'Ingresar guía', icon: PackagePlus, color: 'bg-emerald-700' },
  rapida:     { label: 'Salida rápida', icon: Zap, color: 'bg-orange-700' },
  salida:     { label: 'Vale de salida', icon: PackageMinus, color: 'bg-orange-600' },
  conteo:     { label: 'Conteo físico', icon: ClipboardCheck, color: 'bg-amber-700' },
  entregar:   { label: 'Por entregar a backlogs', icon: PackageCheck, color: 'bg-green-700' },
  contraste:  { label: 'Contraste SOLPED', icon: Layers, color: 'bg-violet-700' },
  solped:     { label: 'Nueva SOLPED', icon: FileText, color: 'bg-slate-700' },
  solpedHist: { label: 'Historial de SOLPED', icon: History, color: 'bg-slate-600' },
  reporte:    { label: 'Reporte de salidas', icon: BarChart3, color: 'bg-indigo-700' },
  pm:         { label: 'Preventivos (PM)', icon: Wrench, color: 'bg-emerald-600' },
}

export default function AlmacenMovil() {
  const [params, setParams] = useSearchParams()
  const modo = MODOS[params.get('m')] ? params.get('m') : null
  const { items, isLoading, error } = useItemsAlmacen()
  const porEntregar = usePorEntregar()
  const [valeInicial, setValeInicial] = useState(null)
  const [solpedEdit, setSolpedEdit] = useState(null)

  // Cada sección va en la URL: el botón "atrás" del celular cierra la ventana abierta
  const ir = (m, replace = false) => setParams(m ? { m } : {}, { replace })
  const atras = () => window.history.length > 1 ? window.history.back() : ir(null)
  const M = modo && MODOS[modo]

  // Preventivos: la misma vista que el celular de mantenimiento (solo ver)
  if (modo === 'pm') return <Campo perfil="almacen" />

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className={`sticky top-0 z-10 flex min-h-14 items-center gap-2 px-2 text-white ${M ? M.color : 'bg-slate-950'}`}>
        {modo ? (
          <button onClick={atras} aria-label="Volver" className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/20"><ChevronLeft size={26} /></button>
        ) : <span className="w-3" />}
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold">{M ? M.label : 'ARC Almacén'}</h1>
      </header>

      <main className="mx-auto w-full max-w-md px-4 pb-8 pt-4">
        {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Sin conexión con la base de datos: {error.message}</p>}

        {modo !== 'ubicar' && modo !== 'buscar' && modo !== 'rapida' && (
          <div className="grid grid-cols-2 gap-3">
            {Object.entries(MODOS).map(([k, m]) => (
              <button key={k} onClick={() => ir(k)} disabled={isLoading && (k === 'salida' || k === 'solped' || k === 'contraste' || k === 'conteo' || k === 'rapida')}
                style={m.vivo ? { animation: 'vivo-brillo 1.6s ease-in-out infinite' } : undefined}
                className={`relative ${m.vivo ? 'relevo-parpadeo col-span-2 py-5' : 'aspect-[4/3]'} flex flex-col items-center justify-center gap-2 rounded-2xl ${m.color} p-3 text-white shadow-sm active:scale-[0.97] transition-transform disabled:opacity-50`}>
                <m.icon size={34} />
                <span className="text-center text-base font-bold leading-tight">{m.label}</span>
                {k === 'entregar' && porEntregar?.length > 0 && (
                  <span className="absolute right-2 top-2 rounded-full bg-white px-2 text-sm font-bold text-green-800 tabular-nums">{porEntregar.length}</span>
                )}
              </button>
            ))}
          </div>
        )}

        {!modo && <div className="mt-5"><HistorialIngresos /><HistorialSalidas /></div>}
        {modo === 'ubicar' && <BuscarAlmacen editar />}
        {modo === 'buscar' && <BuscarAlmacen />}
        {modo === 'rapida' && <SalidaRapida items={items} />}
      </main>

      {/* Las mismas ventanas de la PC */}
      {modo === 'conteo' && <ConteoFisico items={items} onClose={atras} />}
      {modo === 'ingreso' && <CargaStock modo="ingreso" onClose={atras} />}
      <ValeSalida open={modo === 'salida'} onClose={() => { setValeInicial(null); atras() }} items={items} inicial={valeInicial} />
      {modo === 'entregar' && <PorEntregar lista={porEntregar} onClose={atras} onEntregar={(filas) => { setValeInicial(filas); ir('salida', true) }} />}
      {modo === 'reporte' && <ReporteSalidas open onClose={atras} />}
      {modo === 'solped' && <Solped onClose={() => { setSolpedEdit(null); atras() }} items={items} inicial={solpedEdit} />}
      {modo === 'contraste' && <Contraste onClose={atras} items={items} />}
      {modo === 'solpedHist' && <HistorialSolped onClose={atras} onEditar={(x) => { setSolpedEdit(x); ir('solped') }} />}
    </div>
  )
}
