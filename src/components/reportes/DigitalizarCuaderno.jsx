import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Sparkles, Plus, Trash2, ZoomIn, ZoomOut, RefreshCw, Save } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { StatusDot } from '../ui/Card'
import { SISTEMAS } from '../ordenes/OTForm'
import { ClaveGemini, claveGeminiGuardada } from '../../pages/Disponibilidad'
import { useEquiposSelect } from '../../hooks/useOrdenes'
import { useGuardarParte } from '../../hooks/usePartesTurno'
import { extraerCuaderno, lineaVacia, horarios } from '../../lib/cuaderno'
import { normalizeEquipmentCode } from '../../lib/disponibilidad'

const hoy = () => new Date().toLocaleDateString('sv-SE')
const IN = 'border border-slate-200/80 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 tabular-nums'
const normCod = (v) => (v.trim() ? normalizeEquipmentCode(v.trim().replace(/^(\d{1,3})$/, 'ARC-$1')) : '')

export function DigitalizarCuaderno({ open, onClose, onGuardado }) {
  const [img, setImg] = useState(null)
  const [zoom, setZoom] = useState(1)
  const [fecha, setFecha] = useState(hoy)
  const [turno, setTurno] = useState('DIA')
  const [trabajos, setTrabajos] = useState([])
  const [pendientes, setPendientes] = useState([])
  const [leyendo, setLeyendo] = useState(false)
  const [msg, setMsg] = useState(null)
  const [apiKey, setApiKey] = useState(claveGeminiGuardada)
  const fileRef = useRef(null)
  const equipos = useEquiposSelect()
  const guardar = useGuardarParte()

  const idDe = useMemo(() => Object.fromEntries((equipos.data ?? []).map((e) => [e.codigo, e.id])), [equipos.data])
  const existe = (c) => !c || !equipos.data || c in idDe

  const cargar = (files) => {
    const f = [...(files ?? [])].find((x) => /^image\/(png|jpe?g|webp)$/.test(x.type))
    if (!f) return
    setImg((prev) => { if (prev) URL.revokeObjectURL(prev.url); return { file: f, url: URL.createObjectURL(f) } })
    setZoom(1); setMsg(null)
  }

  // Ctrl+V solo mientras el modal está abierto
  useEffect(() => {
    if (!open) return
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (files.length) { e.preventDefault(); cargar(files) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [open])

  const cerrar = () => {
    if (img) URL.revokeObjectURL(img.url)
    setImg(null); setTrabajos([]); setPendientes([]); setMsg(null); setFecha(hoy()); setTurno('DIA')
    onClose()
  }

  const leer = async () => {
    setLeyendo(true); setMsg(null)
    try {
      const r = await extraerCuaderno(apiKey, img.file)
      if (r.fecha) setFecha(r.fecha)
      if (r.turno) setTurno(r.turno)
      setTrabajos(r.trabajos); setPendientes(r.pendientes)
      setMsg({ tone: 'emerald', text: `Leídos ${r.trabajos.length} trabajos y ${r.pendientes.length} pendientes. Revisa antes de guardar.` })
    } catch (err) {
      setMsg({ tone: 'red', text: `No se pudo leer: ${err.message}` })
    } finally { setLeyendo(false) }
  }

  const setT = (i, patch) => setTrabajos((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const setP = (i, patch) => setPendientes((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  const tValidos = trabajos.filter((t) => t.equipo && t.descripcion.trim())
  const pValidos = pendientes.filter((p) => p.equipo && p.descripcion.trim())
  const hs = fecha ? horarios(trabajos, fecha, turno) : []
  const hhmm = (d) => d.toTimeString().slice(0, 5)
  const sinHoras = tValidos.some((t) => t.aplicaDm && !(t.horas > 0))
  const faltan = [...new Set([...tValidos.flatMap((t) => [t.equipo, t.canibalizadaDe]), ...pValidos.map((p) => p.equipo)].filter((c) => c && !existe(c)))]

  const onGuardar = () => guardar.mutate({ fecha, turno, trabajos: tValidos, pendientes: pValidos, idDe }, {
    onSuccess: (r) => { onGuardado?.(`Parte guardado: ${r.ots} OT, ${r.frenos} control(es) de frenos, ${r.obs} observación(es).`); cerrar() },
    onError: (err) => setMsg({ tone: 'red', text: `No se guardó: ${err.message}${/partes_turno/.test(err.message) ? '. ¿Ejecutaste add_partes_turno.sql en Supabase?' : /aplica_dm/.test(err.message) ? '. ¿Ejecutaste add_aplica_dm.sql en Supabase?' : ''}` }),
  })

  return (
    <Modal open={open} onClose={cerrar} title="Digitalizar cuaderno de turno" size="5xl">
      {!img ? (
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); cargar(e.dataTransfer.files) }}
          onClick={() => fileRef.current?.click()}
          className="border-2 border-dashed border-slate-200 hover:border-sky-400 rounded-xl p-10 text-center cursor-pointer transition-colors">
          <ImagePlus className="mx-auto text-slate-400" size={32} aria-hidden />
          <p className="text-sm text-slate-600 mt-3"><b>Ctrl+V</b> para pegar · arrastra la foto aquí · o toca para elegir / tomar foto</p>
          <p className="text-xs text-slate-400 mt-1">JPG, PNG o WEBP</p>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
            onChange={(e) => { cargar(e.target.files); e.target.value = '' }} />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {/* Foto con zoom */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1">
              <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} title="Alejar"><ZoomOut size={14} /></Button>
              <span className="text-xs text-slate-500 w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
              <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} disabled={zoom >= 4} title="Acercar"><ZoomIn size={14} /></Button>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => fileRef.current?.click()}><RefreshCw size={14} /> Cambiar foto</Button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
                onChange={(e) => { cargar(e.target.files); e.target.value = '' }} />
            </div>
            <div className="border border-slate-200/80 rounded-xl overflow-auto h-[40vh] md:h-[62vh] bg-slate-50">
              <img src={img.url} alt="Foto del cuaderno" style={{ width: `${zoom * 100}%`, maxWidth: 'none' }} className="block" />
            </div>
          </div>

          {/* Datos extraídos */}
          <div className="flex flex-col gap-3 md:max-h-[66vh] md:overflow-y-auto md:pr-1">
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-slate-600">Fecha<br />
                <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={IN} />
              </label>
              <label className="text-xs text-slate-600">Turno<br />
                <select value={turno} onChange={(e) => setTurno(e.target.value)} className={IN}>
                  <option value="DIA">Día</option><option value="NOCHE">Noche</option>
                </select>
              </label>
              {apiKey && <Button size="sm" onClick={leer} disabled={leyendo}><Sparkles size={14} /> {leyendo ? 'Leyendo…' : 'Leer con IA'}</Button>}
            </div>
            {!apiKey && <ClaveGemini onGuardar={setApiKey} manual="Mientras tanto puedes llenar las tarjetas a mano con «Agregar línea»." />}
            {msg && <p className={`text-sm ${msg.tone === 'red' ? 'text-red-600' : 'text-emerald-700'}`}>{msg.text}</p>}

            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mt-1">Trabajos realizados</h3>
            {trabajos.length === 0 && <p className="text-sm text-slate-400">Sin trabajos. Usa «Leer con IA» o agrega una línea.</p>}
            {trabajos.map((t, i) => (
              <div key={i} className="border border-slate-200/80 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input value={t.equipo} placeholder="ARC-0XX" aria-label="Equipo" onChange={(e) => setT(i, { equipo: e.target.value.toUpperCase() })}
                    onBlur={(e) => setT(i, { equipo: normCod(e.target.value) })}
                    className={`${IN} w-24 font-semibold ${existe(t.equipo) ? '' : 'border-red-400 text-red-700'}`} />
                  <select value={t.sistema} aria-label="Sistema" onChange={(e) => setT(i, { sistema: e.target.value })} className={`${IN} flex-1 min-w-32`}>
                    {SISTEMAS.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <select value={t.tipo} aria-label="Tipo" onChange={(e) => setT(i, { tipo: e.target.value })} className={`${IN} w-28`}>
                    <option value="correctivo">Correctivo</option><option value="preventivo">Preventivo</option><option value="inspeccion">Inspección</option>
                  </select>
                  <input type="number" step="0.25" min="0" value={t.horas ?? ''} placeholder="h" aria-label="Horas de parada" title="Horas de parada"
                    onChange={(e) => setT(i, { horas: e.target.value === '' ? null : Number(e.target.value), aplicaDm: Number(e.target.value) > 0 })}
                    className={`${IN} w-16 text-right ${t.aplicaDm && !(t.horas > 0) ? 'border-red-400' : ''}`} />
                  <label className="flex items-center gap-1 text-xs text-slate-600 cursor-pointer" title="Si el equipo se paró por este trabajo. Sin marcar: no cuenta para DM, MTBF ni MTTR">
                    <input type="checkbox" checked={t.aplicaDm} onChange={(e) => setT(i, { aplicaDm: e.target.checked })} /> Aplica DM
                  </label>
                  {t.horas > 0 && hs[i] && <span className="text-xs text-slate-500 tabular-nums" title="Horario asignado dentro del turno">{hhmm(hs[i].ini)}–{hhmm(hs[i].fin)}</span>}
                  <button onClick={() => setTrabajos((xs) => xs.filter((_, j) => j !== i))} aria-label="Quitar línea"
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 size={15} /></button>
                </div>
                <textarea value={t.descripcion} rows={2} aria-label="Descripción del trabajo" placeholder="Trabajo realizado"
                  onChange={(e) => setT(i, { descripcion: e.target.value })} className={`${IN} w-full resize-y`} />
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <input key={t.posiciones.join()} defaultValue={t.posiciones.join(', ')} placeholder="Pos. llantas: 1, 9, 10" aria-label="Posiciones de neumáticos"
                    onBlur={(e) => setT(i, { posiciones: [...new Set(e.target.value.split(/[^\d]+/).map(Number).filter((n) => n >= 1 && n <= 10))] })}
                    className={`${IN} w-36 text-xs`} />
                  <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={t.frenos} onChange={(e) => setT(i, { frenos: e.target.checked })} /> Regulación frenos</label>
                  <input value={t.canibalizadaDe} placeholder="Pieza sacada de ARC-0XX" aria-label="Pieza canibalizada de"
                    onChange={(e) => setT(i, { canibalizadaDe: e.target.value.toUpperCase() })} onBlur={(e) => setT(i, { canibalizadaDe: normCod(e.target.value) })}
                    className={`${IN} w-44 text-xs ${existe(t.canibalizadaDe) ? '' : 'border-red-400 text-red-700'}`} />
                </div>
                {(t.posiciones.length > 0 || t.frenos || t.canibalizadaDe) && (
                  <div className="flex flex-wrap gap-3">
                    {t.posiciones.length > 0 && <StatusDot tone="sky">Neumáticos {t.posiciones.join(', ')}</StatusDot>}
                    {t.frenos && <StatusDot tone="emerald">Control Frenos</StatusDot>}
                    {t.canibalizadaDe && <StatusDot tone="amber">Canibalización de {t.canibalizadaDe}</StatusDot>}
                  </div>
                )}
              </div>
            ))}
            <Button size="sm" variant="secondary" className="self-start" onClick={() => setTrabajos((xs) => [...xs, lineaVacia()])}><Plus size={14} /> Agregar línea</Button>

            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mt-2">Pendientes siguiente turno</h3>
            {pendientes.map((p, i) => (
              <div key={i} className="flex items-center gap-2">
                <input value={p.equipo} placeholder="ARC-0XX" aria-label="Equipo del pendiente" onChange={(e) => setP(i, { equipo: e.target.value.toUpperCase() })}
                  onBlur={(e) => setP(i, { equipo: normCod(e.target.value) })} className={`${IN} w-24 font-semibold ${existe(p.equipo) ? '' : 'border-red-400 text-red-700'}`} />
                <input value={p.descripcion} placeholder="Pendiente" aria-label="Descripción del pendiente" onChange={(e) => setP(i, { descripcion: e.target.value })} className={`${IN} flex-1`} />
                <button onClick={() => setPendientes((xs) => xs.filter((_, j) => j !== i))} aria-label="Quitar pendiente"
                  className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 size={15} /></button>
              </div>
            ))}
            <Button size="sm" variant="secondary" className="self-start" onClick={() => setPendientes((xs) => [...xs, { equipo: '', descripcion: '' }])}><Plus size={14} /> Agregar pendiente</Button>
          </div>
        </div>
      )}

      {img && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200/80 pt-4 mt-5">
          {faltan.length > 0 && <span className="text-sm text-red-600 mr-auto">No existen en el CMMS: {faltan.join(', ')}</span>}
          {sinHoras && <span className="text-sm text-red-600 mr-auto">Pon las horas en los trabajos con «Aplica DM».</span>}
          <Button variant="ghost" onClick={cerrar}>Cancelar</Button>
          <Button onClick={onGuardar} disabled={!fecha || guardar.isPending || faltan.length > 0 || sinHoras || (!tValidos.length && !pValidos.length)}>
            <Save size={15} /> {guardar.isPending ? 'Guardando…' : 'Guardar Parte del Turno'}
          </Button>
        </div>
      )}
    </Modal>
  )
}
