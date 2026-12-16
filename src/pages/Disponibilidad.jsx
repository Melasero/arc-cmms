import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Sparkles, Save, Plus, Trash2, X, KeyRound, Gauge, Activity, Wrench, Hourglass, History, ScanLine } from 'lucide-react'
import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, KpiCard, EmptyState, StatusDot, SURFACE } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { TT } from './Dashboard'
import { useDatosCmms, estadoCmms, useDiasConciliados, useGuardarDia } from '../hooks/useConciliacion'
import { supabase } from '../lib/supabase'
import { extraerCapturas, normalizeEquipmentCode, diagnosticar, kpisDia, semaforo, r1 } from '../lib/disponibilidad'

const hoy = () => new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD local
const vacio = () => ({ fecha: hoy(), equipos: [], paradas: [], improductivas: [] })
const fmtPct = (v) => (v == null ? '—' : `${r1(v).toFixed(1)}%`)
const fmtFecha = (f) => new Date(`${f}T12:00`).toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: 'short' })
const numOrNull = (v) => (v === '' ? null : Number(v))
const LS_KEY = 'gemini_api_key'
const lsGet = () => { try { return localStorage.getItem(LS_KEY) || '' } catch { return '' } }
const CELL = 'w-full bg-transparent border border-transparent hover:border-slate-200 focus:border-sky-400 focus:bg-white rounded px-1.5 py-1 outline-none tabular-nums'
const ESTADO_TONE = { Operativo: 'emerald', Inoperativo: 'red', 'En PM': 'sky' }

// Filas de la tabla con el cruce contra el CMMS
function cruzar(dia, cmms) {
  return dia.equipos.map((e) => {
    const c = cmms?.[e.codigo]
    return { ...e, cmms: c, dmCmms: c?.dmCmms ?? null, diag: c ? diagnosticar(e.dm, c) : { tone: 'slate', texto: 'No existe en CMMS' } }
  })
}

export default function Disponibilidad({ embebido = false }) {
  const [tab, setTab] = useState('importar')
  const [dia, setDia] = useState(vacio)
  const abrirDia = (d) => { setDia({ ...vacio(), ...d }); setTab('importar') }

  return (
    <div className={embebido ? '' : 'p-4 md:p-5'}>
      {!embebido && <PageHeader title="Disponibilidad" subtitle="Conciliación del reporte diario de Operaciones vs OTs del CMMS" />}
      <div className="flex gap-1 border-b border-slate-200 mb-5">
        {[['importar', 'Conciliar día', ScanLine], ['historial', 'Historial', History]].map(([val, label, Icon]) => (
          <button key={val} onClick={() => setTab(val)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px
              ${tab === val ? 'border-emerald-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            <Icon size={16} aria-hidden /> {label}
          </button>
        ))}
      </div>
      {tab === 'importar' ? <ConciliarDia dia={dia} setDia={setDia} /> : <Historial onAbrir={abrirDia} />}
    </div>
  )
}

// ── Conciliar un día ─────────────────────────────────────────────────
function ConciliarDia({ dia, setDia }) {
  const datos = useDatosCmms()
  const guardar = useGuardarDia()
  const [imgs, setImgs] = useState([])
  const [leyendo, setLeyendo] = useState(false)
  const [msg, setMsg] = useState(null)
  const [apiKey, setApiKey] = useClaveGemini()
  const fileRef = useRef(null)

  const agregar = (files) => {
    const ok = [...files].filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.type))
    if (ok.length) setImgs((xs) => [...xs, ...ok.map((file) => ({ file, url: URL.createObjectURL(file) }))])
  }
  const quitar = (i) => setImgs((xs) => { URL.revokeObjectURL(xs[i].url); return xs.filter((_, j) => j !== i) })

  // Ctrl+V en cualquier parte de la vista: solo intercepta si el portapapeles trae imágenes
  useEffect(() => {
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (files.length) { e.preventDefault(); agregar(files) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const leer = async () => {
    setLeyendo(true); setMsg(null)
    try {
      const r = await extraerCapturas(apiKey, imgs.map((x) => x.file))
      setDia({ fecha: r.fecha ?? dia.fecha, equipos: r.equipos, paradas: r.paradas, improductivas: r.improductivas })
      setMsg({ tone: 'emerald', text: `Leídos ${r.equipos.length} equipos${r.fecha ? '' : ' · no se detectó la fecha, revísala'}. Revisa y guarda.` })
    } catch (err) {
      setMsg({ tone: 'red', text: `No se pudo leer: ${err.message}` })
    } finally { setLeyendo(false) }
  }

  const onGuardar = () => guardar.mutate(dia, {
    onSuccess: () => setMsg({ tone: 'emerald', text: `Día ${dia.fecha} guardado.` }),
    onError: (err) => setMsg({ tone: 'red', text: `No se guardó: ${err.message}. ¿Ejecutaste add_disponibilidad.sql en Supabase?` }),
  })

  const cmms = useMemo(() => (datos.data && dia.fecha ? estadoCmms(datos.data, dia.fecha) : null), [datos.data, dia.fecha])
  const filas = useMemo(() => cruzar(dia, cmms), [dia, cmms])
  const k = kpisDia(filas, dia.paradas, dia.improductivas)
  const sinSustento = filas.filter((f) => f.diag.texto === 'Sin sustento OT').length

  const setEq = (i, patch) => setDia((d) => ({ ...d, equipos: d.equipos.map((e, j) => (j === i ? { ...e, ...patch } : e)) }))

  return (
    <div className="space-y-5">
      {/* Carga de capturas */}
      <Card>
        <CardHeader title="Capturas de Operaciones"
          subtitle="Pega con Ctrl+V, arrastra o selecciona las imágenes del día (Disp/Utiliz, Paradas no programadas, Horas improductivas)"
          action={<label className="flex items-center gap-2 text-sm text-slate-600">
            Fecha
            <input type="date" value={dia.fecha} onChange={(e) => setDia((d) => ({ ...d, fecha: e.target.value }))}
              className="border border-slate-200 rounded-lg px-2 py-1.5 tabular-nums" />
          </label>} />
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); agregar(e.dataTransfer.files) }}
          onClick={() => fileRef.current?.click()}
          className="border-2 border-dashed border-slate-200 hover:border-sky-400 rounded-xl p-5 text-center cursor-pointer transition-colors">
          <ImagePlus className="mx-auto text-slate-400" size={28} aria-hidden />
          <p className="text-sm text-slate-600 mt-2"><b>Ctrl+V</b> para pegar · arrastra aquí · o haz clic para elegir (JPG, PNG, WEBP)</p>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden
            onChange={(e) => { agregar(e.target.files); e.target.value = '' }} />
        </div>
        {imgs.length > 0 && (
          <div className="flex flex-wrap gap-3 mt-4">
            {imgs.map((x, i) => (
              <div key={x.url} className="relative">
                <img src={x.url} alt={`Captura ${i + 1}`} className="h-24 rounded-lg border border-slate-200 object-cover" />
                <button onClick={() => quitar(i)} aria-label={`Quitar captura ${i + 1}`}
                  className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center cursor-pointer">
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {!apiKey && <ClaveGemini onGuardar={setApiKey} />}

        <div className="flex flex-wrap items-center gap-2 mt-4">
          <Button onClick={leer} disabled={!imgs.length || !apiKey || leyendo}>
            <Sparkles size={15} /> {leyendo ? 'Leyendo capturas…' : 'Leer con IA'}
          </Button>
          <Button variant="secondary" onClick={() => setDia((d) => ({ ...d, equipos: [...d.equipos, { codigoOriginal: '', codigo: '', dm: null, uf: null }] }))}>
            <Plus size={15} /> Agregar equipo
          </Button>
          <Button variant="secondary" onClick={onGuardar} disabled={!dia.fecha || !dia.equipos.length || guardar.isPending}>
            <Save size={15} /> {guardar.isPending ? 'Guardando…' : 'Guardar día'}
          </Button>
          {msg && <span className={`text-sm ${msg.tone === 'red' ? 'text-red-600' : 'text-emerald-700'}`}>{msg.text}</span>}
        </div>
      </Card>

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard icon={Gauge} label="DM Operaciones" value={fmtPct(k.dmOps)} sub="promedio del reporte" tone={semaforo(k.dmOps)} />
        <KpiCard icon={Gauge} label="DM calculada CMMS" value={fmtPct(k.dmCmms)} sub="según OTs del día" tone={semaforo(k.dmCmms)} />
        <KpiCard icon={Activity} label="Utilización flota" value={fmtPct(k.uf)} sub="promedio del reporte" tone={semaforo(k.uf)} />
        <KpiCard icon={Wrench} label="Parada no programada" value={`${k.hParadas ?? 0} h`} sub="responsabilidad Mantenimiento" tone="amber" />
        <KpiCard icon={Hourglass} label="Horas improductivas" value={`${k.hImprod ?? 0} h`} sub="responsabilidad Operaciones" tone="violet" />
      </div>

      {/* Tabla de conciliación */}
      <Card className="!p-0 overflow-hidden">
        <div className="px-5 pt-5">
          <CardHeader title="Conciliación por equipo"
            subtitle={sinSustento ? `${sinSustento} equipo(s) con Disp. < 85% sin OT que lo sustente` : 'Edita cualquier valor; el diagnóstico se recalcula al instante'} />
        </div>
        {filas.length === 0 ? (
          <EmptyState icon={ScanLine} title="Sin datos del día" text="Pega las capturas y pulsa «Leer con IA», o agrega los equipos a mano." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Equipo</th>
                  <th className="text-right font-medium px-2 py-2.5 w-28">DM Ops (%)</th>
                  <th className="text-right font-medium px-2 py-2.5 w-28">Utiliz. (%)</th>
                  <th className="text-left font-medium px-3 py-2.5">Estado CMMS</th>
                  <th className="text-left font-medium px-3 py-2.5">OTs del día</th>
                  <th className="text-left font-medium px-3 py-2.5">Diagnóstico</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filas.map((f, i) => (
                  <tr key={i} className={f.diag.tone === 'red' ? 'bg-red-50/40' : ''}>
                    <td className="px-4 py-1.5">
                      <input value={f.codigo} aria-label="Código de equipo" placeholder="ARC-0XX"
                        onChange={(e) => setEq(i, { codigo: e.target.value.toUpperCase() })}
                        onBlur={(e) => setEq(i, { codigo: normalizeEquipmentCode(e.target.value) })}
                        className={`${CELL} font-semibold text-slate-800 w-28`} />
                      {f.codigoOriginal && f.codigoOriginal !== f.codigo && <div className="text-[11px] text-slate-400 px-1.5 truncate max-w-48">{f.codigoOriginal}</div>}
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="number" step="0.1" value={f.dm ?? ''} aria-label="DM Operaciones" onChange={(e) => setEq(i, { dm: numOrNull(e.target.value) })}
                        className={`${CELL} text-right font-semibold ${{ emerald: 'text-emerald-700', amber: 'text-amber-700', red: 'text-red-600', slate: '' }[semaforo(f.dm)]}`} />
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="number" step="0.1" value={f.uf ?? ''} aria-label="Utilización" onChange={(e) => setEq(i, { uf: numOrNull(e.target.value) })}
                        className={`${CELL} text-right`} />
                    </td>
                    <td className="px-3 py-1.5">
                      {f.cmms ? <StatusDot tone={ESTADO_TONE[f.cmms.estado]}>{f.cmms.estado}</StatusDot> : <span className="text-slate-400">—</span>}
                      {f.cmms?.horas > 0 && <span className="ml-1.5 text-xs text-slate-500 tabular-nums">{f.cmms.horas} h</span>}
                    </td>
                    <td className="px-3 py-1.5 text-xs text-slate-600 tabular-nums">
                      {f.cmms?.ots.length ? f.cmms.ots.map((o) => `${o.numero ?? 'OT'} (${o.tipo})`).join(', ') : '—'}
                    </td>
                    <td className="px-3 py-1.5"><StatusDot tone={f.diag.tone}>{f.diag.texto}</StatusDot></td>
                    <td className="pr-3">
                      <button onClick={() => setDia((d) => ({ ...d, equipos: d.equipos.filter((_, j) => j !== i) }))}
                        aria-label={`Quitar ${f.codigo || 'fila'}`} className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid md:grid-cols-2 gap-5">
        <ListaHoras titulo="Paradas no programadas" hint="Mantenimiento" items={dia.paradas}
          onChange={(paradas) => setDia((d) => ({ ...d, paradas }))} />
        <ListaHoras titulo="Horas improductivas" hint="Operaciones" items={dia.improductivas}
          onChange={(improductivas) => setDia((d) => ({ ...d, improductivas }))} />
      </div>
    </div>
  )
}

// Clave compartida: tabla config en Supabase (solo usuarios con sesión) + copia local en el navegador.
// Si este navegador ya tenía la clave y Supabase no, la sube para que la usen las demás PCs.
export function useClaveGemini() {
  const [k, setK] = useState(() => import.meta.env.VITE_GEMINI_API_KEY || lsGet())
  useEffect(() => {
    supabase.from('config').select('valor').eq('clave', LS_KEY).maybeSingle().then(({ data, error }) => {
      if (error) return // tabla aún no creada: sigue con la clave local
      if (data?.valor) { setK(data.valor); try { localStorage.setItem(LS_KEY, data.valor) } catch { /* solo esta sesión */ } }
      else if (lsGet()) supabase.from('config').upsert({ clave: LS_KEY, valor: lsGet() }).then(() => {})
    })
  }, [])
  return [k, setK]
}

export function ClaveGemini({ onGuardar, manual = 'Mientras tanto puedes llenar la tabla a mano con «Agregar equipo».' }) {
  const [v, setV] = useState('')
  return (
    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold flex items-center gap-2"><KeyRound size={15} aria-hidden /> Falta la clave de Gemini para leer las capturas</p>
      <p className="mt-1">Créala gratis en aistudio.google.com → «Get API key». Luego:</p>
      <ul className="list-disc ml-5 mt-1 space-y-0.5">
        <li>Pégala aquí abajo una sola vez: queda guardada para todas las PCs que entran con la contraseña de la app.</li>
        <li>En desarrollo local: agrega <code className="bg-white/70 px-1 rounded">VITE_GEMINI_API_KEY=tu_clave</code> al archivo <code className="bg-white/70 px-1 rounded">.env</code> y reinicia <code className="bg-white/70 px-1 rounded">npm run dev</code>. No la pongas en el build publicado: quedaría visible para cualquiera.</li>
      </ul>
      <p className="mt-1">{manual}</p>
      <form className="flex gap-2 mt-3" onSubmit={(e) => {
        e.preventDefault()
        try { localStorage.setItem(LS_KEY, v.trim()) } catch { /* sin almacenamiento: vale solo esta sesión */ }
        supabase.from('config').upsert({ clave: LS_KEY, valor: v.trim() }).then(() => {}) // compartida con las demás PCs
        onGuardar(v.trim())
      }}>
        <input type="password" value={v} onChange={(e) => setV(e.target.value)} placeholder="AIza…" aria-label="Clave de Gemini"
          className="flex-1 border border-amber-300 bg-white rounded-lg px-3 py-1.5" />
        <Button type="submit" size="sm" disabled={!v.trim()}>Usar clave</Button>
      </form>
    </div>
  )
}

function ListaHoras({ titulo, hint, items, onChange }) {
  const set = (i, patch) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const total = r1(items.reduce((s, x) => s + (Number(x.horas) || 0), 0))
  return (
    <Card>
      <CardHeader title={titulo} subtitle={`${hint} · total ${total ?? 0} h`}
        action={<Button size="sm" variant="secondary" onClick={() => onChange([...items, { motivo: '', horas: 0 }])}><Plus size={14} /> Motivo</Button>} />
      {items.length === 0 ? <p className="text-sm text-slate-400">Sin registros.</p> : (
        <div className="divide-y divide-slate-100">
          {items.map((x, i) => (
            <div key={i} className="flex items-center gap-2 py-1">
              <input value={x.motivo} placeholder="Motivo" aria-label="Motivo" onChange={(e) => set(i, { motivo: e.target.value })} className={`${CELL} flex-1`} />
              <input type="number" step="0.1" value={x.horas ?? ''} aria-label="Horas" onChange={(e) => set(i, { horas: numOrNull(e.target.value) })}
                className={`${CELL} w-20 text-right`} />
              <span className="text-xs text-slate-400">h</span>
              <button onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Quitar motivo"
                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// ── KPIs del último día conciliado (para el Dashboard) ──────────────
export function DmOpsUltimoDia() {
  const dias = useDiasConciliados()
  const datos = useDatosCmms()
  const d = dias.data?.[0]
  const k = useMemo(() => (d ? kpisDia(cruzar(d, datos.data ? estadoCmms(datos.data, d.fecha) : null), d.paradas, d.improductivas) : null), [d, datos.data])
  if (dias.error || (!dias.isLoading && !d)) return null

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
        <ScanLine size={14} aria-hidden /> DM Operativa diaria · {d ? fmtFecha(d.fecha) : '…'}
      </h2>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-6">
        <KpiCard icon={Gauge} label="DM Operaciones" value={k ? fmtPct(k.dmOps) : '…'} sub="promedio del reporte" tone={semaforo(k?.dmOps)} />
        <KpiCard icon={Gauge} label="DM calculada CMMS" value={k ? fmtPct(k.dmCmms) : '…'} sub="según OTs del día" tone={semaforo(k?.dmCmms)} />
        <KpiCard icon={Activity} label="Utilización flota" value={k ? fmtPct(k.uf) : '…'} sub="promedio del reporte" tone={semaforo(k?.uf)} />
        <KpiCard icon={Wrench} label="Parada no programada" value={`${k?.hParadas ?? 0} h`} sub="responsabilidad Mantenimiento" tone="amber" />
        <KpiCard icon={Hourglass} label="Horas improductivas" value={`${k?.hImprod ?? 0} h`} sub="responsabilidad Operaciones" tone="violet" />
      </div>
    </section>
  )
}

// ── Historial ────────────────────────────────────────────────────────
function Historial({ onAbrir }) {
  const dias = useDiasConciliados()
  const datos = useDatosCmms()

  const resumen = useMemo(() => (dias.data ?? []).map((d) => {
    const filas = cruzar(d, datos.data ? estadoCmms(datos.data, d.fecha) : null)
    return { ...d, k: kpisDia(filas, d.paradas, d.improductivas), sinSustento: filas.filter((f) => f.diag.texto === 'Sin sustento OT').length }
  }), [dias.data, datos.data])

  const serie = [...resumen].reverse().map((d) => ({ dia: d.fecha.slice(5).split('-').reverse().join('/'), dmOps: d.k.dmOps, dmCmms: d.k.dmCmms, uf: d.k.uf }))

  if (dias.error) return <Card><EmptyState icon={History} title="No se pudo leer el historial" text={`${dias.error.message}. Ejecuta supabase/add_disponibilidad.sql en Supabase.`} /></Card>
  if (!dias.isLoading && !resumen.length) return <Card><EmptyState icon={History} title="Aún no hay días conciliados" text="Guarda el primer día desde «Conciliar día»." /></Card>

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Evolución diaria" subtitle="DM Operaciones vs DM calculada en el CMMS · meta 85%" />
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={serie} margin={{ top: 4, right: 16, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="dia" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} unit="%" />
            <ReferenceLine y={85} stroke="#d97706" strokeDasharray="4 4" />
            <Tooltip {...TT} formatter={(v, n) => [v == null ? '—' : `${v}%`, n]} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line name="DM Ops" type="monotone" dataKey="dmOps" stroke="#0891b2" strokeWidth={2} dot={{ r: 3 }} />
            <Line name="DM CMMS" type="monotone" dataKey="dmCmms" stroke="#059669" strokeWidth={2} strokeDasharray="5 3" dot={{ r: 3 }} />
            <Line name="Utilización" type="monotone" dataKey="uf" stroke="#7c3aed" strokeWidth={1.5} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      <div className={`${SURFACE} overflow-x-auto`}>
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
            <tr>
              {['Fecha', 'Equipos', 'DM Ops', 'DM CMMS', 'Utiliz.', 'Parada no prog.', 'Improductivas', 'Sin sustento OT', ''].map((h, i) => (
                <th key={i} className={`font-medium px-4 py-2.5 ${i ? 'text-right' : 'text-left'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {resumen.map((d) => (
              <tr key={d.fecha} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800 capitalize">{fmtFecha(d.fecha)}</td>
                <td className="px-4 py-2.5 text-right">{d.equipos.length}</td>
                <td className="px-4 py-2.5 text-right"><StatusDot tone={semaforo(d.k.dmOps)}>{fmtPct(d.k.dmOps)}</StatusDot></td>
                <td className="px-4 py-2.5 text-right"><StatusDot tone={semaforo(d.k.dmCmms)}>{fmtPct(d.k.dmCmms)}</StatusDot></td>
                <td className="px-4 py-2.5 text-right">{fmtPct(d.k.uf)}</td>
                <td className="px-4 py-2.5 text-right">{d.k.hParadas ?? 0} h</td>
                <td className="px-4 py-2.5 text-right">{d.k.hImprod ?? 0} h</td>
                <td className={`px-4 py-2.5 text-right font-semibold ${d.sinSustento ? 'text-red-600' : 'text-slate-400'}`}>{d.sinSustento}</td>
                <td className="px-4 py-2.5 text-right"><Button size="sm" variant="secondary" onClick={() => onAbrir(d)}>Abrir</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
