import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Input } from '../ui/Input'
import { useSalidas, useAliasCodigos } from '../../hooks/useRepuestos'
import { useEquiposSelect } from '../../hooks/useOrdenes'
import { calcularVida, CORTE_VIDA } from '../../lib/vidaUtil'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE', { maximumFractionDigits: 1 })
const fecha = (f) => f ? f.split('-').reverse().join('/') : ''

// Cada cuántos días se cambia un repuesto en cada equipo. Solo lectura: no escribe nada.
export function VidaUtil({ onClose }) {
  const salidas = useSalidas()
  const alias = useAliasCodigos()
  const equipos = useEquiposSelect()
  const [q, setQ] = useState('')
  const [equipo, setEquipo] = useState('')
  const [soloRapidos, setSoloRapidos] = useState(false)

  const { filas, nVales } = useMemo(() => calcularVida(salidas.data, alias.data ?? [],
    new Set((equipos.data ?? []).map((e) => String(e.codigo ?? '').toUpperCase()))), [salidas.data, alias.data, equipos.data])
  const listaEquipos = useMemo(() => [...new Set(filas.map((f) => f.equipo))].sort(), [filas])
  const t = q.trim().toLowerCase()
  const vis = filas.filter((f) => (!equipo || f.equipo === equipo) && (!soloRapidos || f.rapido)
    && (!t || `${f.codigoVisible} ${f.descripcion}`.toLowerCase().includes(t)))

  return (
    <Modal open onClose={onClose} title="Vida útil / frecuencia de cambio" size="xl">
      <div className="space-y-3">
        <p className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
          Datos desde el <b>{fecha(CORTE_VIDA)}</b> · {nVales} vales · orientativo hasta tener más semanas.
          Solo combinaciones equipo + repuesto con 2 o más días de salida. Varias salidas el mismo día cuentan como un cambio.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-48">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar código o descripción" className="pl-9" />
          </div>
          <select value={equipo} onChange={(e) => setEquipo(e.target.value)} className="rounded-md border border-slate-300 px-3 py-2 text-sm">
            <option value="">Todos los equipos</option>
            {listaEquipos.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={soloRapidos} onChange={(e) => setSoloRapidos(e.target.checked)} className="h-4 w-4" />
            Solo más rápidos que la flota
          </label>
        </div>
        {salidas.isLoading ? <p className="text-sm text-slate-500">Cargando vales…</p> : (
          <div className="overflow-auto max-h-[60vh] rounded-md border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-600">
                <tr>
                  <th className="px-3 py-2">Equipo</th><th className="px-3 py-2">Código</th><th className="px-3 py-2">Descripción</th>
                  <th className="px-3 py-2 text-right">Cambios</th><th className="px-3 py-2 text-right">Total entregado</th>
                  <th className="px-3 py-2">Último cambio</th><th className="px-3 py-2 text-right">Cada (días)</th>
                  <th className="px-3 py-2 text-right">Promedio flota</th><th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {vis.map((f) => (
                  <tr key={`${f.equipo}|${f.codigo}`} className={`border-t border-slate-100 ${f.rapido ? 'bg-red-50' : ''}`}>
                    <td className="px-3 py-1.5 whitespace-nowrap font-medium">
                      {f.equipo}
                      {f.taller ? <span className="ml-1 text-[11px] text-slate-500">(fuera del promedio)</span>
                        : !f.enFlota && <span className="ml-1 rounded bg-slate-100 px-1.5 text-[11px] text-slate-500">no está en la flota</span>}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-xs">{f.codigoVisible}</td>
                    <td className="px-3 py-1.5">{f.descripcion}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{f.cambios}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{nf(f.total)} {f.um}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{fecha(f.ultimo)} <span className="text-xs text-slate-500">(hace {f.desdeUltimo} d)</span></td>
                    <td className="px-3 py-1.5 text-right tabular-nums font-semibold">{nf(f.intervalo)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-600">{f.promFlota != null ? nf(f.promFlota) : <span className="text-xs text-slate-400">1 solo equipo</span>}</td>
                    <td className="px-3 py-1.5">{f.rapido && <span className="whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Más rápido que la flota</span>}</td>
                  </tr>
                ))}
                {!vis.length && <tr><td colSpan={9} className="px-3 py-6 text-center text-slate-500">Sin combinaciones con 2 o más cambios.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  )
}
