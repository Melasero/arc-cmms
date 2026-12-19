import { useMemo, useState } from 'react'
import { Upload, Pencil, Trash2 } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { prepararCarga, guiaCargada, useAplicarCarga, useAlmacen } from '../../hooks/useRepuestos'
import { Input } from '../ui/Input'
import { useRepuestosBacklogs } from '../../hooks/useBacklogs'
import { normCodigo } from '../../lib/repuestos'
import { codigoCorto, buscarStock, indexar, parecidos } from '../../lib/stockAlmacen'

export const MODOS = {
  reemplazo: { titulo: 'Cargar Stock de Almacén', ayuda: 'El stock del archivo reemplaza al actual; lo que no figure en el archivo pasa a 0.' },
  ingreso: { titulo: 'Ingresar guía', ayuda: 'La cantidad de cada fila se suma al stock actual del repuesto. Si llegó más o menos de lo que dice la guía, haz clic en la cantidad para corregirla. Si un repuesto es nuevo, búscalo por nombre en el stock o crea un código corto.' },
}
const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const clave = (f) => `${f.franquicia}|${f.codigo}`
// La fila pasa a sumar al repuesto r del stock (false si r ya está en otra fila de la guía)
function sumarA(f, r, filas) {
  if (filas.some(x => x !== f && !x.excluir && clave(x) === clave(r))) { alert(`${r.codigo} ya está en otra fila de esta guía`); return false }
  Object.assign(f, { franquicia: r.franquicia, codigo: r.codigo, codigo_norm: r.codigo_norm, descripcion: r.descripcion,
    ubicacion: r.ubicacion ?? null, antes: r.stock_gds ?? 0, stock_gds: (r.stock_gds ?? 0) + f.cantidad, editCod: false })
  return true
}

// Código de un repuesto nuevo: buscar por nombre en el stock (→ suma al existente) o crear un código corto
function CodigoNuevo({ f, almacen, filas, onCambio, onCancelar }) {
  const [q, setQ] = useState('')
  const usados = new Set([...almacen, ...filas.filter(x => x !== f)].map(x => x.codigo))
  const sugerido = codigoCorto(f.descripcion, usados)
  const res = buscarStock(almacen, q)
  const otraFila = (k) => filas.some(x => x !== f && !x.excluir && clave(x) === k)
  const elegir = (r) => { if (sumarA(f, r, filas)) onCambio() }
  const crear = (cod) => {
    cod = normCodigo(cod).toUpperCase()
    if (!cod) return
    const ex = almacen.find(r => r.franquicia === '' && normCodigo(r.codigo).toUpperCase() === cod)
    if (ex) return elegir(ex) // ya existe: suma a ese
    if (otraFila(`|${cod}`)) return alert(`${cod} ya está en otra fila de esta guía`)
    // código nuevo en una fila que sumaba a uno existente: ya no hay stock previo
    if ('antes' in f) { delete f.antes; f.stock_gds = f.cantidad }
    Object.assign(f, { franquicia: '', codigo: cod, codigo_norm: cod, editCod: false })
    onCambio()
  }
  return (
    <div className="flex flex-col gap-1 min-w-[18rem]">
      <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && crear(q)}
        placeholder="Buscar por nombre o escribir código…" aria-label={`Código para ${f.descripcion}`}
        className="border border-slate-300 rounded px-2 py-1 font-sans text-xs focus:border-emerald-500 outline-none" />
      {res.map(r => (
        <button key={clave(r)} type="button" onClick={() => elegir(r)}
          className="text-left rounded px-2 py-1 bg-slate-50 hover:bg-emerald-50 border border-slate-200 font-sans">
          <b className="font-mono">{r.codigo}</b> · {r.descripcion} <span className="text-slate-500">({nf(r.stock_gds)})</span>
        </button>
      ))}
      {q.trim() && !res.length && <p className="text-slate-500 font-sans">No está en el stock. Enter crea el código {normCodigo(q).toUpperCase()}.</p>}
      <button type="button" onClick={() => crear(sugerido)}
        className="self-start rounded px-2 py-0.5 border border-emerald-300 text-emerald-700 hover:bg-emerald-50 font-sans">
        Crear código <b className="font-mono">{sugerido}</b>
      </button>
      {!f.sinCodigo && <button type="button" onClick={onCancelar} className="self-start text-slate-500 hover:text-slate-800 underline font-sans">
        Dejar {f.orig.codigo}</button>}
    </div>
  )
}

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
      // k: clave estable de la fila (se pueden borrar filas)
      ;[...p.actualizar, ...p.nuevos].forEach((f, i) => { f.k = i })
      for (const f of [...p.actualizar, ...p.nuevos]) f.excluir = /rancho|v[ií]veres|alimento/i.test(f.descripcion ?? '')
      // sin código en la guía: el código queda en blanco hasta buscarlo en el stock o crear uno corto
      for (const f of p.nuevos) { f.orig = { ...f }; f.editCod = modo === 'ingreso' && f.sinCodigo }
      if (modo === 'ingreso') for (const f of p.actualizar) f.orig = { ...f }
      setPlan(p)
      setRepetida(p.guia ? await guiaCargada(p.guia) : null)
    } catch (err) { setError(err.message) } finally { setCargando(false) }
  }
  const cambiarGuia = async (guia) => {
    setPlan(p => ({ ...p, guia }))
    setRepetida(guia.trim() ? await guiaCargada(guia).catch(() => null) : null)
  }
  const almacenQ = useAlmacen().data
  const almacen = almacenQ ?? []
  const indice = useMemo(() => indexar(almacenQ ?? []), [almacenQ])
  const sinCod = plan ? plan.nuevos.filter(f => f.editCod && !f.excluir) : []
  const falta = modo === 'ingreso' && (!plan?.guia?.trim() || repetida || sinCod.length > 0)
  const refrescar = () => setPlan(p => ({ ...p }))
  const borrar = (f) => { setEditando(null); setPlan(p => ({ ...p, actualizar: p.actualizar.filter(x => x !== f), nuevos: p.nuevos.filter(x => x !== f) })) }
  const deshacer = (f) => { Object.assign(f, f.orig, { editCod: true, excluir: f.excluir }); if (!('antes' in f.orig)) delete f.antes; refrescar() }
  // vuelve al código que traía la guía, conservando la cantidad corregida
  const restaurar = (f) => {
    Object.assign(f, f.orig, { editCod: false, excluir: f.excluir, cantidad: f.cantidad, stock_gds: (f.orig.antes ?? 0) + f.cantidad })
    if (!('antes' in f.orig)) delete f.antes
    refrescar()
  }
  const usarSugeridos = () => {
    const usados = new Set([...almacen, ...plan.actualizar, ...plan.nuevos.filter(f => !f.editCod)].map(x => x.codigo))
    for (const f of sinCod) { const c = codigoCorto(f.descripcion, usados); usados.add(c); Object.assign(f, { codigo: c, codigo_norm: c, editCod: false }) }
    refrescar()
  }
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
  // Cantidad corregida a mano (llegó más o menos de lo que dice la guía, o cilindros → galones): se recalcula el nuevo stock
  const corregir = (f, v) => {
    if (!('cantGuia' in f)) f.cantGuia = f.cantidad
    f.cantidad = Math.max(0, Number(v) || 0)
    f.stock_gds = (modo === 'ingreso' ? (f.antes ?? 0) : 0) + f.cantidad
    setPlan(p => ({ ...p }))
  }

  return (
    <Modal open={!!modo} onClose={onClose} title={cfg?.titulo ?? ''} size="xl" safeClose>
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
            {sinCod.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <span>Faltan <b>{nf(sinCod.length)}</b> códigos nuevos: búscalos por nombre en el stock o crea uno corto.</span>
                <Button variant="outline" onClick={usarSugeridos}>Usar códigos sugeridos en los vacíos</Button>
              </div>
            )}
            <div className="max-h-[55vh] overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-slate-50 text-slate-500 sticky top-0"><tr>
                  <th className="p-2 w-8"><span className="sr-only">Sumar</span></th>
                  <th className="text-left p-2">Código</th><th className="text-left p-2">Descripción</th>
                  <th className="text-right p-2">Antes</th><th className="text-right p-2">{modo === 'ingreso' ? '+ Ingreso' : 'Cantidad'}</th><th className="text-right p-2">Nuevo</th>{modo === 'ingreso' && <th className="p-2 w-8"><span className="sr-only">Eliminar</span></th>}
                </tr></thead>
                <tbody>
                  {filas.slice(0, 200).map((f, i) => (
                    <tr key={f.k ?? i} className={`border-t border-slate-100 ${f.excluir ? 'opacity-40 line-through' : ''}`}>
                      <td className="p-2"><input type="checkbox" checked={!f.excluir} aria-label={`Sumar ${f.descripcion}`}
                        onChange={() => { f.excluir = !f.excluir; setPlan(p => ({ ...p })) }} /></td>
                      <td className="p-2 font-mono align-top">
                        {f.editCod ? <CodigoNuevo f={f} almacen={almacen} filas={filas} onCambio={refrescar} onCancelar={() => restaurar(f)} /> : <>
                          {f.codigo}
                          {!('antes' in f) ? <span className="ml-1 text-emerald-600 font-sans">nuevo</span> : f.orig && f.codigo !== f.orig.codigo && <span className="ml-1 text-sky-600 font-sans">existente</span>}
                          {f.orig && <button type="button" onClick={() => { if (f.sinCodigo) deshacer(f); else { f.editCod = true; refrescar() } }}
                            className="ml-2 text-slate-500 hover:text-emerald-700 underline font-sans">cambiar</button>}
                          {modo === 'ingreso' && !('antes' in f) && !f.excluir && (() => {
                            const p = parecidos(indice, f.descripcion, 1)[0]
                            return p && <span className="block mt-1 font-sans text-amber-800">¿Es el mismo que <b className="font-mono">{p.codigo}</b> (stock {nf(p.stock_gds)})?
                              <button type="button" onClick={() => sumarA(f, p, filas) && refrescar()} className="ml-1 rounded px-1.5 py-0.5 border border-amber-400 bg-amber-50 hover:bg-amber-100">Sumar a ese</button></span>
                          })()}
                        </>}
                      </td>
                      <td className="p-2 text-slate-600 max-w-[28rem] align-top" title={f.descripcion}>
                        {modo === 'ingreso'
                          ? <input value={f.descripcion ?? ''} onChange={e => { f.descripcion = e.target.value; refrescar() }} aria-label={`Descripción de ${f.codigo || 'repuesto'}`}
                              className="w-full min-w-[14rem] bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-500 focus:bg-white rounded px-1 py-0.5 outline-none" />
                          : f.descripcion}
                      </td>
                      <td className="p-2 text-right">{nf(f.antes ?? 0)}</td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {!f.cilindro && modo !== 'ingreso' ? nf(f.cantidad) : editando === i
                          ? <input type="number" min="0" step="any" autoFocus aria-label={`Cantidad recibida de ${f.codigo}`} defaultValue={f.cantidad}
                              onBlur={e => { corregir(f, e.target.value); setEditando(null) }} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                              className="w-20 border border-slate-300 rounded px-1 py-0.5 text-right" />
                          : <button type="button" onClick={() => setEditando(i)} title={f.cilindro ? 'Convertido de cilindros a galones (1 cil = 55 gal). Clic para corregir.' : 'Clic para corregir la cantidad que llegó físicamente'}
                              className={`inline-flex items-center gap-1 ${f.cilindro || ('cantGuia' in f && f.cantGuia !== f.cantidad) ? 'text-amber-700 hover:text-amber-900 font-semibold' : 'text-slate-700 hover:text-emerald-700'}`}>
                              {nf(f.cantidad)}{f.cilindro && ' gal'}<Pencil size={12} aria-hidden /></button>}
                        {'cantGuia' in f && f.cantGuia !== f.cantidad && <div className="text-[10px] text-slate-400">guía: {nf(f.cantGuia)}</div>}
                      </td>
                      <td className="p-2 text-right font-semibold">{nf(f.stock_gds)}</td>
                      {modo === 'ingreso' && <td className="p-2 text-right">
                        <button type="button" onClick={() => borrar(f)} title="Eliminar fila" aria-label={`Eliminar fila ${f.descripcion}`}
                          className="p-1 text-slate-400 hover:text-red-600 rounded"><Trash2 size={14} aria-hidden /></button>
                      </td>}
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
