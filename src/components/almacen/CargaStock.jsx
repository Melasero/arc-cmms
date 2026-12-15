import { useState } from 'react'
import { Upload } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { prepararCarga, useAplicarCarga } from '../../hooks/useRepuestos'

export const MODOS = {
  reemplazo: { titulo: 'Stock de Almacén', ayuda: 'El stock del archivo reemplaza al actual; lo que no figure en el archivo pasa a 0.' },
  ingreso: { titulo: 'Ingresos', ayuda: 'La cantidad de cada fila se suma al stock actual del repuesto; si el código no existe, se crea.' },
}
const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

export function CargaStock({ modo, onClose }) {
  const [plan, setPlan] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const aplicar = useAplicarCarga()
  const cfg = MODOS[modo]

  const elegir = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(''); setPlan(null); setCargando(true)
    try { setPlan(await prepararCarga(file, modo)) } catch (err) { setError(err.message) } finally { setCargando(false) }
  }
  const confirmar = () => aplicar.mutate(plan, { onSuccess: onClose, onError: (err) => setError(err.message) })
  const filas = plan ? [...plan.actualizar, ...plan.nuevos] : []

  return (
    <Modal open={!!modo} onClose={onClose} title={cfg ? `Cargar ${cfg.titulo}` : ''} size="lg">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">{cfg?.ayuda}</p>
        <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-6 text-sm text-slate-600 cursor-pointer hover:border-emerald-500 hover:text-emerald-700">
          <Upload size={18} aria-hidden />{cargando ? 'Leyendo archivo…' : 'Elegir PDF o Excel (.xlsx)'}
          <input type="file" accept=".pdf,.xlsx" className="sr-only" onChange={elegir} disabled={cargando} />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {plan && (
          <>
            <p className="text-sm text-slate-700 tabular-nums">
              {nf(plan.filas)} filas leídas · <b>{nf(plan.actualizar.length)}</b> existentes · <b>{nf(plan.nuevos.length)}</b> nuevos
              {plan.aCero.length > 0 && <> · <b className="text-red-600">{nf(plan.aCero.length)}</b> pasan a 0</>}
            </p>
            <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-slate-50 text-slate-500 sticky top-0"><tr>
                  <th className="text-left p-2">Código</th><th className="text-left p-2">Descripción</th>
                  <th className="text-right p-2">Antes</th><th className="text-right p-2">{modo === 'ingreso' ? '+ Ingreso' : 'Cantidad'}</th><th className="text-right p-2">Nuevo</th>
                </tr></thead>
                <tbody>
                  {filas.slice(0, 200).map((f, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="p-2 font-mono">{f.codigo}{!('antes' in f) && <span className="ml-1 text-emerald-600">nuevo</span>}</td>
                      <td className="p-2 text-slate-600 max-w-[16rem] truncate">{f.descripcion}</td>
                      <td className="p-2 text-right">{nf(f.antes ?? 0)}</td>
                      <td className="p-2 text-right">{nf(f.cantidad)}</td>
                      <td className="p-2 text-right font-semibold">{nf(f.stock_gds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filas.length > 200 && <p className="text-xs text-slate-500">Mostrando 200 de {nf(filas.length)} filas; se aplican todas.</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancelar</Button>
              <Button onClick={confirmar} disabled={aplicar.isPending}>{aplicar.isPending ? 'Aplicando…' : 'Aplicar'}</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
