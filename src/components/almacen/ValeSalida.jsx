import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Sparkles, Plus, Trash2, ZoomIn, ZoomOut, Save, AlertTriangle } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { ClaveGemini, useClaveGemini } from '../../pages/Disponibilidad'
import { useEquiposSelect } from '../../hooks/useOrdenes'
import { useGuardarSalida, useAliasRepuestos } from '../../hooks/useRepuestos'
import { extraerVale, filaVacia, normEquipo } from '../../lib/salidas'
import { normCodigo } from '../../lib/repuestos'

const hoy = () => new Date().toLocaleDateString('sv-SE')
const IN = 'w-full border border-slate-200/80 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums'
const TH = 'px-2 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'
const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

// Vale de salida digital (mismo formato que el físico). items: repuestos del almacén de la página.
export function ValeSalida({ open, onClose, items, inicial }) {
  const [vale, setVale] = useState('')
  const [fecha, setFecha] = useState(hoy)
  const [unidad, setUnidad] = useState('ANDAYCHAGUA')
  const [req, setReq] = useState('')
  const [filas, setFilas] = useState([filaVacia()])
  const [img, setImg] = useState(null)
  const [zoom, setZoom] = useState(1)
  const [leyendo, setLeyendo] = useState(false)
  const [msg, setMsg] = useState(null)
  const [apiKey, setApiKey] = useClaveGemini()
  const fileRef = useRef(null)
  const equipos = useEquiposSelect().data ?? []
  const alias = useAliasRepuestos()
  const guardar = useGuardarSalida()
  const porNorm = useMemo(() => new Map(items.map(i => [i.codigo_norm, i])), [items])

  const cargar = (files) => {
    const f = [...(files ?? [])].find(x => /^image\/(png|jpe?g|webp)$/.test(x.type))
    if (!f) return
    setImg(prev => { if (prev) URL.revokeObjectURL(prev.url); return { file: f, url: URL.createObjectURL(f) } })
    setZoom(1); setMsg(null)
  }
  useEffect(() => { if (open && inicial) setFilas(inicial) }, [open, inicial])
  useEffect(() => {
    if (!open) return
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files ?? [])].filter(f => f.type.startsWith('image/'))
      if (files.length) { e.preventDefault(); cargar(files) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [open])

  const cerrar = () => {
    if (img) URL.revokeObjectURL(img.url)
    setImg(null); setVale(''); setFecha(hoy()); setUnidad('ANDAYCHAGUA'); setReq(''); setFilas([filaVacia()]); setMsg(null)
    onClose()
  }

  const leer = async () => {
    setLeyendo(true); setMsg(null)
    try {
      const r = await extraerVale(apiKey, img.file, items, alias.data ?? {})
      if (r.vale) setVale(r.vale)
      if (r.fecha) setFecha(r.fecha)
      if (r.requerimiento) setReq(r.requerimiento)
      setFilas(r.filas.length ? r.filas : [filaVacia()])
      const ok = r.filas.filter(f => f.codigo).length
      setMsg({ tone: 'emerald', text: `Leídas ${r.filas.length} filas: ${ok} con código, ${r.filas.length - ok} por revisar. Confirma antes de guardar.` })
    } catch (err) {
      setMsg({ tone: 'red', text: `No se pudo leer: ${err.message}` })
    } finally { setLeyendo(false) }
  }

  const setF = (i, patch) => setFilas(xs => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const elegir = (i, it) => setF(i, { codigo: it.codigo, descripcion: it.descripcion, candidatos: [] })
  const alCodigo = (i, v) => {
    const it = porNorm.get(normCodigo(v))
    setF(i, it ? { codigo: it.codigo, descripcion: it.descripcion, candidatos: [] } : { codigo: v })
  }

  const validas = filas.filter(f => f.codigo?.trim() || f.descripcion?.trim())
  const sinCodigo = validas.filter(f => !porNorm.has(normCodigo(f.codigo))).length
  // stock que quedaría por fila, encadenado si el mismo código sale dos veces
  const previa = useMemo(() => {
    const st = new Map()
    return filas.map(f => {
      const it = porNorm.get(normCodigo(f.codigo))
      if (!it) return null
      const antes = st.has(it.codigo_norm) ? st.get(it.codigo_norm) : it.stock
      const neto = (Number(f.despachado) || 0) - (Number(f.devuelto) || 0)
      st.set(it.codigo_norm, Math.max(0, antes - neto))
      return { it, antes, despues: Math.max(0, antes - neto), falta: neto > antes }
    })
  }, [filas, porNorm])

  const onGuardar = () => {
    if (!vale.trim()) return setMsg({ tone: 'red', text: 'Falta el N° de vale' })
    if (!validas.length) return setMsg({ tone: 'red', text: 'El vale no tiene filas' })
    if (sinCodigo && !confirm(`${sinCodigo} fila(s) sin código quedarán en el histórico pero no restarán stock. ¿Guardar igual?`)) return
    guardar.mutate({ vale, fecha, unidad, requerimiento: req, filas: validas.map(f => ({ ...f, equipo: normEquipo(f.equipo) })) }, {
      onSuccess: cerrar,
      onError: (err) => setMsg({ tone: 'red', text: `No se guardó: ${err.message}${/salidas_almacen|alias_repuestos/.test(err.message) ? '. ¿Ejecutaste add_salidas_almacen.sql en Supabase?' : ''}` }),
    })
  }

  return (
    <Modal open={open} onClose={cerrar} title="Vale de salida de almacén" size="xl" safeClose>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="text-xs text-slate-600">N° de vale *<input value={vale} onChange={e => setVale(e.target.value)} placeholder="001148" className={`${IN} font-mono mt-1`} /></label>
          <label className="text-xs text-slate-600">Fecha<input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className={`${IN} mt-1`} /></label>
          <label className="text-xs text-slate-600">Unidad de negocio<input value={unidad} onChange={e => setUnidad(e.target.value.toUpperCase())} className={`${IN} mt-1`} /></label>
          <label className="text-xs text-slate-600">N° requerimiento<input value={req} onChange={e => setReq(e.target.value)} className={`${IN} mt-1`} /></label>
        </div>

        {/* Foto del vale físico */}
        {!img ? (
          <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); cargar(e.dataTransfer.files) }} onClick={() => fileRef.current?.click()}
            className="border-2 border-dashed border-slate-200 hover:border-emerald-400 rounded-xl px-4 py-3 text-center cursor-pointer transition-colors text-sm text-slate-600">
            <ImagePlus size={18} className="inline mr-2 text-slate-400" aria-hidden />
            ¿Tienes el vale físico? <b>Ctrl+V</b>, arrastra la foto o haz clic para elegirla. Si no, llena las filas a mano.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <Button size="sm" variant="secondary" onClick={() => setZoom(z => Math.max(1, z - 0.5))} disabled={zoom <= 1} title="Alejar"><ZoomOut size={14} /></Button>
              <span className="text-xs text-slate-500 w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
              <Button size="sm" variant="secondary" onClick={() => setZoom(z => Math.min(4, z + 0.5))} disabled={zoom >= 4} title="Acercar"><ZoomIn size={14} /></Button>
              <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>Cambiar foto</Button>
              {apiKey && <Button size="sm" className="ml-auto" onClick={leer} disabled={leyendo || alias.isLoading}><Sparkles size={14} /> {leyendo ? 'Leyendo…' : 'Leer con IA'}</Button>}
            </div>
            <div className="border border-slate-200/80 rounded-xl overflow-auto h-64 bg-slate-50">
              <img src={img.url} alt="Foto del vale" style={{ width: `${zoom * 100}%`, maxWidth: 'none' }} className="block" />
            </div>
            {!apiKey && <ClaveGemini onGuardar={setApiKey} manual="Mientras tanto puedes llenar las filas a mano." />}
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { cargar(e.target.files); e.target.value = '' }} />
        {msg && <p className={`text-sm ${msg.tone === 'red' ? 'text-red-600' : 'text-emerald-700'}`}>{msg.text}</p>}

        <datalist id="vale-codigos">{items.map(i => <option key={i.key} value={i.codigo}>{i.descripcion} · stock {nf(i.stock)}</option>)}</datalist>
        <datalist id="vale-equipos">{equipos.map(e => <option key={e.id} value={e.codigo}>{e.nombre}</option>)}</datalist>

        <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
          <table className="w-full min-w-[1080px]">
            <thead className="bg-slate-50"><tr>
              <th className={`${TH} w-8`}>#</th><th className={`${TH} w-40`}>Código</th><th className={TH}>Descripción</th>
              <th className={`${TH} w-20`}>Solic.</th><th className={`${TH} w-20`}>Despach.</th><th className={`${TH} w-16`}>Dev.</th>
              <th className={`${TH} w-20`}>U.M.</th><th className={`${TH} w-28`}>Equipo</th><th className={`${TH} w-36`}>Mecánico</th>
              <th className={`${TH} w-40`}>Stock</th><th className="w-8" />
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {filas.map((f, i) => {
                const p = previa[i]
                return (
                  <tr key={i} className="align-top">
                    <td className="px-2 py-2 text-sm text-slate-400 tabular-nums">{i + 1}</td>
                    <td className="px-2 py-1.5"><input list="vale-codigos" value={f.codigo} onChange={e => alCodigo(i, e.target.value)} placeholder="Buscar…" aria-label={`Código fila ${i + 1}`} className={`${IN} font-mono`} /></td>
                    <td className="px-2 py-1.5">
                      <input value={f.descripcion} onChange={e => setF(i, { descripcion: e.target.value })} aria-label={`Descripción fila ${i + 1}`} className={IN} />
                      {f.texto && f.texto !== f.descripcion && <p className="text-[11px] text-slate-400 mt-0.5">En el vale: «{f.texto}»</p>}
                      {!p && f.candidatos.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className="text-[11px] text-amber-700">¿Cuál es?</span>
                          {f.candidatos.map(c => porNorm.get(c)).filter(Boolean).map(it => (
                            <button key={it.codigo_norm} type="button" onClick={() => elegir(i, it)}
                              className="text-[11px] rounded-full border border-amber-300 bg-amber-50 text-amber-900 px-2 py-0.5 hover:bg-amber-100 cursor-pointer">
                              <span className="font-mono">{it.codigo}</span> · {it.descripcion} · stk {nf(it.stock)}
                            </button>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-1.5"><input type="number" min="0" step="any" value={f.solicitado} onChange={e => setF(i, { solicitado: e.target.value })} aria-label={`Cantidad solicitada fila ${i + 1}`} className={`${IN} text-right`} /></td>
                    <td className="px-2 py-1.5"><input type="number" min="0" step="any" value={f.despachado} onChange={e => setF(i, { despachado: e.target.value })} aria-label={`Cantidad despachada fila ${i + 1}`} className={`${IN} text-right`} /></td>
                    <td className="px-2 py-1.5"><input type="number" min="0" step="any" value={f.devuelto} onChange={e => setF(i, { devuelto: e.target.value })} aria-label={`Devolución fila ${i + 1}`} className={`${IN} text-right`} /></td>
                    <td className="px-2 py-1.5"><input value={f.um} onChange={e => setF(i, { um: e.target.value.toUpperCase() })} aria-label={`Unidad fila ${i + 1}`} className={IN} /></td>
                    <td className="px-2 py-1.5"><input list="vale-equipos" value={f.equipo} onChange={e => setF(i, { equipo: e.target.value.toUpperCase() })} placeholder="ARC-027" aria-label={`Equipo fila ${i + 1}`} className={IN} /></td>
                    <td className="px-2 py-1.5"><input value={f.mecanico} onChange={e => setF(i, { mecanico: e.target.value })} aria-label={`Mecánico fila ${i + 1}`} className={IN} /></td>
                    <td className="px-2 py-2 text-xs tabular-nums">
                      {p ? (
                        <>
                          <span className="text-slate-700">{nf(p.antes)} → <b>{nf(p.despues)}</b></span>
                          {p.it.ubicacion && <span className="text-slate-400"> · {p.it.ubicacion}</span>}
                          {p.falta && <p className="text-amber-700 flex items-center gap-1 mt-0.5"><AlertTriangle size={12} aria-hidden />Stock insuficiente</p>}
                        </>
                      ) : (f.codigo || f.descripcion) && <span className="text-amber-700">Sin código en almacén</span>}
                    </td>
                    <td className="px-1 py-1.5">
                      <button type="button" onClick={() => setFilas(xs => xs.length > 1 ? xs.filter((_, j) => j !== i) : [filaVacia()])} aria-label={`Quitar fila ${i + 1}`}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => setFilas(xs => [...xs, filaVacia()])}><Plus size={14} /> Agregar fila</Button>
          <span className="text-xs text-slate-500">{validas.length} fila(s){sinCodigo ? ` · ${sinCodigo} sin código` : ''}</span>
          <Button className="ml-auto" onClick={onGuardar} disabled={guardar.isPending}><Save size={14} /> {guardar.isPending ? 'Guardando…' : 'Guardar vale y restar stock'}</Button>
        </div>
      </div>
    </Modal>
  )
}
