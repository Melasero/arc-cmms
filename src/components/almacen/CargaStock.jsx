import { useMemo, useState } from 'react'
import { Upload, Pencil } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { prepararCarga, guiaCargada, useAplicarCarga } from '../../hooks/useRepuestos'
import { Input } from '../ui/Input'
import { useRepuestosBacklogs } from '../../hooks/useBacklogs'
import { normCodigo } from '../../lib/repuestos'

export const MODOS = {
  reemplazo: { titulo: 'Stock de Almacén', ayuda: 'El stock del archivo reemplaza al actual; lo que no figure en el archivo pasa a 0.' },
  ingreso: { titulo: 'Ingresos', ayuda: 'La cantidad de cada fila se suma al stock actual del repuesto; si el código no existe, se crea.' },
}
const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

export function CargaStock({ modo, onClose }) {
  const [plan, setPlan] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [repetida, setRepetida] = useState(null)
  const [editando, setEditando] = useState(null)
  const [cola, setCola] = useState([])
  const [total, setTotal] = useState(0)
  const aplicar = useAplicarCarga()
  const cfg = MODOS[modo]

  // Varias guías: se leen de una en una; la siguiente se lee tras aplicar la anterior, con el stock ya sumado
  const elegir = (e) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!files.length) return
    setTotal(files.length); setCola(files.slice(1)); leer(files[0])
  }
  const siguiente = () => {
    if (!cola.length) return onClose()
    const [f, ...resto] = cola
    setCola(resto); leer(f)
  }
  const leer = async (file) => {
    setError(''); setPlan(null); setEditando(null); setCargando(true)
    try {
      const p = await prepararCarga(file, modo)
      // víveres y similares vienen en la misma guía pero no son stock de almacén: se proponen excluidos
      for (const f of [...p.actualizar, ...p.nuevos]) f.excluir = /rancho|v[ií]veres|alimento/i.test(f.descripcion ?? '')
      setPlan(p)
      setRepetida(p.guia ? await guiaCargada(p.guia) : null)
    } catch (err) { setError(err.message) } finally { setCargando(false) }
  }
  const cambiarGuia = async (guia) => {
    setPlan(p => ({ ...p, guia }))
    setRepetida(guia.trim() ? await guiaCargada(guia).catch(() => null) : null)
  }
  const falta = modo === 'ingreso' && (!plan?.guia?.trim() || repetida)
  const confirmar = () => aplicar.mutate({ ...plan, actualizar: plan.actualizar.filter(f => !f.excluir), nuevos: plan.nuevos.filter(f => !f.excluir) }, { onSuccess: siguiente, onError: (err) => setError(err.message) })
  const filas = plan ? [...plan.actualizar, ...plan.nuevos] : []
  // Aviso: repuestos de la guía que esperan backlogs abiertos (cruce por N. parte)
  const reps = useRepuestosBacklogs()
  const paraBacklog = useMemo(() => {
    if (modo !== 'ingreso' || !reps) return []
    const enGuia = new Set(filas.filter(f => !f.excluir).map(f => f.codigo_norm))
    return reps.filter(r => r.backlog.estado !== 'resuelto' && r.codigo && enGuia.has(normCodigo(r.codigo)))
  }, [modo, reps, filas])
  const excluidos = filas.filter(f => f.excluir).length
  // Solo filas por cilindro (ya convertidas a galones): se corrige la cantidad y se recalcula el nuevo stock
  const corregir = (f, v) => {
    f.cantidad = Math.max(0, Number(v) || 0)
    f.stock_gds = (modo === 'ingreso' ? (f.antes ?? 0) : 0) + f.cantidad
    setPlan(p => ({ ...p }))
  }

  return (
    <Modal open={!!modo} onClose={onClose} title={cfg ? `Cargar ${cfg.titulo}` : ''} size="lg" safeClose>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">{cfg?.ayuda}</p>
        <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-6 text-sm text-slate-600 cursor-pointer hover:border-emerald-500 hover:text-emerald-700">
          <Upload size={18} aria-hidden />{cargando ? 'Leyendo archivo…' : modo === 'ingreso' ? 'Elegir una o varias guías (PDF o Excel)' : 'Elegir PDF o Excel (.xlsx)'}
          <input type="file" accept=".pdf,.xlsx" multiple={modo === 'ingreso'} className="sr-only" onChange={elegir} disabled={cargando || aplicar.isPending} />
        </label>
        {total > 1 && <p className="text-sm font-medium text-slate-700 tabular-nums">Guía {total - cola.length} de {total}{plan?.archivo && <span className="font-normal text-slate-500"> · {plan.archivo}</span>}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
        {error && cola.length > 0 && !plan && <Button variant="outline" className="self-start" onClick={siguiente}>Saltar a la siguiente guía</Button>}
        {plan && (
          <>
            {modo === 'ingreso' && (
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs text-slate-500 flex flex-col gap-1">N° de guía
                  <Input value={plan.guia} onChange={e => cambiarGuia(e.target.value)} placeholder="T001-7287" className="font-mono w-40" />
                </label>
                <label className="text-xs text-slate-500 flex flex-col gap-1">Fecha
                  <Input type="date" value={plan.fecha} onChange={e => setPlan(p => ({ ...p, fecha: e.target.value }))} className="w-40" />
                </label>
                {repetida && <p className="text-sm text-red-600 pb-2">Esta guía ya se cargó el {new Date(repetida.created_at).toLocaleDateString('es-PE')}. No se suma de nuevo.</p>}
                {!plan.guia?.trim() && <p className="text-sm text-amber-600 pb-2">Escribe el N° de guía para poder aplicar.</p>}
              </div>
            )}
            {paraBacklog.length > 0 && (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <b>Esta guía trae repuestos de backlogs:</b>
                <ul className="mt-1 text-xs">{paraBacklog.map(r => <li key={r.id}><b className="font-mono">{r.equipo ?? 'Diverso'}</b> · {r.codigo} {r.descripcion} ×{r.cantidad}</li>)}</ul>
                <p className="mt-1 text-xs">Luego entrégalos desde "Por entregar a backlogs".</p>
              </div>
            )}
            <p className="text-sm text-slate-700 tabular-nums">
              {nf(plan.filas)} filas leídas · <b>{nf(plan.actualizar.length)}</b> existentes · <b>{nf(plan.nuevos.length)}</b> nuevos
              {excluidos > 0 && <> · <b className="text-slate-500">{nf(excluidos)}</b> no se suman</>}
              {plan.aCero.length > 0 && <> · <b className="text-red-600">{nf(plan.aCero.length)}</b> pasan a 0</>}
            </p>
            <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-slate-50 text-slate-500 sticky top-0"><tr>
                  <th className="p-2 w-8"><span className="sr-only">Sumar</span></th>
                  <th className="text-left p-2">Código</th><th className="text-left p-2">Descripción</th>
                  <th className="text-right p-2">Antes</th><th className="text-right p-2">{modo === 'ingreso' ? '+ Ingreso' : 'Cantidad'}</th><th className="text-right p-2">Nuevo</th>
                </tr></thead>
                <tbody>
                  {filas.slice(0, 200).map((f, i) => (
                    <tr key={i} className={`border-t border-slate-100 ${f.excluir ? 'opacity-40 line-through' : ''}`}>
                      <td className="p-2"><input type="checkbox" checked={!f.excluir} aria-label={`Sumar ${f.descripcion}`}
                        onChange={() => { f.excluir = !f.excluir; setPlan(p => ({ ...p })) }} /></td>
                      <td className="p-2 font-mono">{f.codigo}{!('antes' in f) && <span className="ml-1 text-emerald-600">nuevo</span>}</td>
                      <td className="p-2 text-slate-600 max-w-[16rem] truncate">{f.descripcion}</td>
                      <td className="p-2 text-right">{nf(f.antes ?? 0)}</td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {!f.cilindro ? nf(f.cantidad) : editando === i
                          ? <input type="number" min="0" step="any" autoFocus aria-label={`Galones de ${f.codigo}`} defaultValue={f.cantidad}
                              onBlur={e => { corregir(f, e.target.value); setEditando(null) }} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                              className="w-20 border border-slate-300 rounded px-1 py-0.5 text-right" />
                          : <button type="button" onClick={() => setEditando(i)} title="Convertido de cilindros a galones (1 cil = 55 gal). Clic para corregir."
                              className="inline-flex items-center gap-1 text-amber-700 hover:text-amber-900">{nf(f.cantidad)} gal<Pencil size={12} aria-hidden /></button>}
                      </td>
                      <td className="p-2 text-right font-semibold">{nf(f.stock_gds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filas.length > 200 && <p className="text-xs text-slate-500">Mostrando 200 de {nf(filas.length)} filas; se aplican todas.</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancelar</Button>
              {cola.length > 0 && <Button variant="outline" onClick={siguiente} disabled={aplicar.isPending}>Saltar esta guía</Button>}
              <Button onClick={confirmar} disabled={aplicar.isPending || falta}>{aplicar.isPending ? 'Aplicando…' : cola.length ? 'Aplicar y siguiente' : 'Aplicar'}</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
