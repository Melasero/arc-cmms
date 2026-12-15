import { useState } from 'react'
import { Upload } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { prepararUbicaciones, useGuardarUbicaciones } from '../../hooks/useRepuestos'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

// Solo actualiza la ubicación de cada repuesto; el stock no se toca
export function CargaUbicaciones({ onClose }) {
  const [plan, setPlan] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const guardar = useGuardarUbicaciones()

  const elegir = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(''); setPlan(null); setCargando(true)
    try { setPlan(await prepararUbicaciones(file)) } catch (err) { setError(err.message) } finally { setCargando(false) }
  }

  return (
    <Modal open onClose={onClose} title="Cargar ubicaciones" size="lg">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">Del archivo solo se toman el código y la ubicación. El stock no cambia.</p>
        <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-6 text-sm text-slate-600 cursor-pointer hover:border-emerald-500 hover:text-emerald-700">
          <Upload size={18} aria-hidden />{cargando ? 'Leyendo archivo…' : 'Elegir PDF o Excel (.xlsx)'}
          <input type="file" accept=".pdf,.xlsx" className="sr-only" onChange={elegir} disabled={cargando} />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {plan && (
          <>
            <p className="text-sm text-slate-700 tabular-nums">
              {nf(plan.filas)} filas con ubicación · <b>{nf(plan.cambios.length)}</b> repuestos cambian
              {plan.iguales > 0 && <> · {nf(plan.iguales)} ya estaban igual</>}
              {plan.sinCruce.length > 0 && <> · <b className="text-amber-600">{nf(plan.sinCruce.length)}</b> sin repuesto en el almacén</>}
            </p>
            <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 sticky top-0"><tr>
                  <th className="text-left p-2">Código</th><th className="text-left p-2">Descripción</th>
                  <th className="text-left p-2">Antes</th><th className="text-left p-2">Nueva</th>
                </tr></thead>
                <tbody>
                  {plan.cambios.map(c => (
                    <tr key={c.codigo_norm} className="border-t border-slate-100">
                      <td className="p-2 font-mono">{c.codigo}</td>
                      <td className="p-2 text-slate-600 max-w-[18rem] truncate">{c.descripcion}</td>
                      <td className="p-2 text-slate-400">{c.antes || '—'}</td>
                      <td className="p-2 font-semibold text-slate-900">{c.ubicacion}</td>
                    </tr>
                  ))}
                  {plan.sinCruce.map((c, i) => (
                    <tr key={`x${i}`} className="border-t border-slate-100 bg-amber-50/60 text-amber-800">
                      <td className="p-2 font-mono">{c.codigo}</td>
                      <td className="p-2 max-w-[18rem] truncate">{c.descripcion}</td>
                      <td className="p-2" colSpan={2}>No está en el almacén, no se aplica</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancelar</Button>
              <Button disabled={guardar.isPending || !plan.cambios.length}
                onClick={() => guardar.mutate(plan.cambios, { onSuccess: onClose, onError: (err) => setError(err.message) })}>
                {guardar.isPending ? 'Aplicando…' : 'Aplicar'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
