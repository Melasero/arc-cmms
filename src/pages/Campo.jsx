import { useState, useRef, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Gauge, Wrench, ClipboardList, Wind, ShieldCheck, Disc, ChevronLeft, ChevronRight, Search, CheckCircle2, Cog, Flame, Camera, X, PackageSearch, History, CircleDot, Repeat, ImagePlus, Pencil, Trash2, Plus, AlertTriangle, CheckCheck, LayoutGrid, Truck, MessageSquarePlus, Radio, Droplet } from 'lucide-react'
import { useRelevos, useCrearRelevo, useMarcarRelevo, turnoRelevo } from '../hooks/useRelevos'
import { useCrearObservacion, useActualizarObservacion, useEliminarObservacion, useLevantarObservacion, useObservaciones, uploadFotoObs } from '../hooks/useObservaciones'
import { useBacklogs, useBacklogDetail } from '../hooks/useBacklogs'
import { useGdsDe, useKitsPM, useBuscarRepuesto, useImagenesRepuestos, useSubirImagenCritico, useGuardarUbicaciones } from '../hooks/useRepuestos'
import { useHerramientas, useCrearHerramienta, useResolverHerramienta } from '../hooks/useHerramientas'
import { usePlanPM, calcNextPM, intervaloPM, pmVis, pmTipo, horasDia, useUpdateHorometro, useGuardarObsPM, useRegistrarPM, OT_ENGRASE, ultimosEngrases, estadoEngrase } from '../hooks/useMantenimiento'
import { useCreateOT, useOTsEquipo, useOrdenes } from '../hooks/useOrdenes'
import { textoDe, coincide, enTurno, hoyISO } from '../lib/buscar'
import { useNeuCocada, useNeuHistorial, useRegistrarCocada, cocadaStatus, minCocada } from '../hooks/useNeumaticos'
import {
  useMonoxido, useRevisionesTecnicas, useFrenosData, useRegistrarMonoxido, useRegistrarRT, useRegistrarFrenosData,
  estadoIntervalo, diasDesde, MONOXIDO_INTERVALO, RT_INTERVALO, FRENOS_INTERVALO,
} from '../hooks/useMonoxidoRT'
import { SISTEMAS } from '../components/ordenes/OTForm'
import OperativosEnVivo from '../components/OperativosEnVivo'
import { TIPOS_MANTENIMIENTO } from '../lib/constants'
import { cartillaDe } from '../data/cartillasPM'
import { claveStock } from '../components/mantenimiento/formatoCartilla'
import { esKitDe } from '../lib/kitsPM'
import CicloPM from '../components/mantenimiento/CicloPM'

const MODOS = {
  vivo:     { label: 'OPERATIVOS EN VIVO', icon: Radio, color: 'bg-emerald-600', sinEquipo: true, vivo: true },
  equipos:  { label: 'Estado equipos', icon: LayoutGrid, color: 'bg-cyan-700', sinEquipo: true },
  ot:        { label: 'Ingresar trabajo', icon: ClipboardList, color: 'bg-indigo-600' },
  relevos:   { label: 'RELEVOS', icon: Repeat, color: 'bg-red-600', sinEquipo: true, parpadea: true },
  almacen:  { label: 'Buscar en almacén', icon: Search, color: 'bg-blue-700', sinEquipo: true },
  obs_mec:   { label: 'Ingresar observación mecánica',  icon: Cog,   color: 'bg-slate-700', area: 'mecanica' },
  obs_sol:   { label: 'Ingresar observación soldadura', icon: Flame, color: 'bg-amber-600', area: 'soldadura' },
  historico: { label: 'Buscar histórico', icon: History, color: 'bg-indigo-600', sinEquipo: true },
  horometro: { label: 'Horómetro',        icon: Gauge,         color: 'bg-sky-600' },
  pm:        { label: 'Preventivo (PM)',  icon: Wrench,        color: 'bg-emerald-600' },
  co:        { label: 'Monóxido CO',      icon: Wind,          color: 'bg-teal-600' },
  rt:        { label: 'Revisión técnica', icon: ShieldCheck,   color: 'bg-violet-600' },
  frenos:    { label: 'Frenos',           icon: Disc,          color: 'bg-orange-600' },
  engrase:   { label: 'Engrase',          icon: Droplet,       color: 'bg-yellow-600' },
  repuestos: { label: 'Backlogs',  icon: PackageSearch, color: 'bg-rose-600', sinEquipo: true },
  neumaticos: { label: 'Neumáticos', icon: CircleDot, color: 'bg-zinc-700' },
  herramientas: { label: 'Herramientas en mal estado', icon: Wrench, color: 'bg-orange-600', sinEquipo: true },
  galeria:  { label: 'Observaciones', icon: AlertTriangle, color: 'bg-purple-700', sinEquipo: true, brilla: true },
  obs_operadores: { label: 'Observaciones de operadores', icon: MessageSquarePlus, color: 'bg-sky-700', sinEquipo: true },
  obs_ops:   { label: 'Ingresar observaciones', icon: MessageSquarePlus, color: 'bg-amber-600', area: 'operaciones', soloOps: true },
  ficha:     { label: 'Ficha del equipo', icon: Truck, color: 'bg-slate-800', oculto: true },
}
// Link de Operaciones: solo ver + ingresar observaciones
const OPS = ['vivo', 'equipos', 'relevos', 'obs_ops', 'co', 'rt', 'frenos'] // 'galeria' quitado por ahora
const TURNOS = [
  { v: 'Día',   l: '☀️ Día',   on: 'border-amber-500 bg-amber-50 text-amber-800' },
  { v: 'Noche', l: '🌙 Noche', on: 'border-indigo-600 bg-indigo-50 text-indigo-800' },
]

const hoy = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD en hora local
const horaAhora = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) // HH:MM
const DURACIONES = [
  { m: 10, l: '10 min' }, { m: 15, l: '15 min' }, { m: 30, l: '30 min' }, { m: 60, l: '1 h' },
  { m: 120, l: '2 h' }, { m: 180, l: '3 h' }, { m: 300, l: '5 h' }, { m: 480, l: '8 h' },
]
const fmtF =(d) => d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—'
const num = (n) => n == null ? '—' : Number(n).toLocaleString('es-PE')
const TONO = { rojo: 'text-red-600', ambar: 'text-amber-600', verde: 'text-emerald-600', gris: 'text-slate-500' }

const leerNombre = () => { try { return localStorage.getItem('campo_nombre') ?? '' } catch { return '' } }
const guardarNombre = (v) => { try { localStorage.setItem('campo_nombre', v) } catch { /* sin storage */ } }

// ── Piezas de UI ─────────────────────────────────────────────
const inputCls = 'w-full min-h-12 rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30'

function Campo_({ label, children }) {
  return <label className="flex flex-col gap-1.5"><span className="text-sm font-semibold text-slate-700">{label}</span>{children}</label>
}

function Opciones({ value, onChange, opciones }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0,1fr))` }}>
      {opciones.map(o => (
        <button type="button" key={String(o.v)} onClick={() => onChange(o.v)}
          className={`min-h-12 rounded-xl border-2 px-2 text-sm font-semibold transition-colors ${value === o.v ? o.on : 'border-slate-200 bg-white text-slate-600'}`}>
          {o.l}
        </button>
      ))}
    </div>
  )
}

const RESULTADOS = [
  { v: 'aprobado',  l: 'Aprobado',  on: 'border-emerald-600 bg-emerald-50 text-emerald-700' },
  { v: 'observado', l: 'Observado', on: 'border-amber-500 bg-amber-50 text-amber-700' },
  { v: 'rechazado', l: 'Rechazado', on: 'border-red-600 bg-red-50 text-red-700' },
]

function BotonGuardar({ busy, error, children = 'Guardar' }) {
  return (
    <div className="sticky bottom-0 -mx-4 mt-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
      {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">No se guardó: {error.message ?? String(error)}</p>}
      <button type="submit" disabled={busy}
        className="min-h-14 w-full rounded-xl bg-emerald-600 text-lg font-bold text-white active:bg-emerald-700 disabled:opacity-60">
        {busy ? 'Guardando…' : children}
      </button>
    </div>
  )
}

// ── Formularios por tipo ─────────────────────────────────────
function FormHorometro({ e, onOk }) {
  const upd = useUpdateHorometro()
  const [horas, setHoras] = useState('')
  const [fecha, setFecha] = useState(hoy())
  const h = parseFloat(horas)
  const menor = !isNaN(h) && e.horas_uso != null && h < e.horas_uso
  const submit = async (ev) => {
    ev.preventDefault()
    if (isNaN(h) || h < 0) return
    await upd.mutateAsync({ equipoId: e.id, horas: h, fecha })
    onOk(`Horómetro ${num(h)} h`)
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">Actual: <b className="tabular-nums text-slate-900">{num(e.horas_uso)} h</b> · {fmtF(e.fecha_horometro)}</p>
      <Campo_ label="Nuevo horómetro (h)">
        <input autoFocus required inputMode="decimal" type="number" step="0.1" min="0" value={horas}
          onChange={ev => setHoras(ev.target.value)} className={`${inputCls} text-2xl font-bold tabular-nums`} placeholder={e.horas_uso ?? ''} />
      </Campo_>
      {menor && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Es menor al horómetro actual ({num(e.horas_uso)} h). Revisa antes de guardar.</p>}
      <Campo_ label="Fecha"><input type="date" value={fecha} onChange={ev => setFecha(ev.target.value)} className={inputCls} /></Campo_>
      <BotonGuardar busy={upd.isPending} error={upd.error} />
    </form>
  )
}

// Solo lectura: el mecánico ve qué PM le toca y cuánto falta. El registro se hace en PC.
function VistaPM({ e, pmDone, base, fechas, soloVer }) {
  const [nota, setNota] = useState(null) // { n, texto } mientras se escribe
  const guardarNota = useGuardarObsPM()
  const registrar = useRegistrarPM()
  const [reg, setReg] = useState(null) // { horometro, fecha } mientras se registra
  if (e.horas_uso == null) return <p className="rounded-xl bg-slate-100 px-4 py-6 text-center text-slate-600">Este equipo aún no tiene horómetro registrado.</p>
  const { nextHoras, horasRest, nextNum, tipo } = calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, pmDone, e.linea, e.codigo)
  const est = horasRest <= 0 ? ['VENCIDO', 'bg-red-600', 'bg-red-600']
    : horasRest < 30 ? ['URGENTE', 'bg-red-500', 'bg-red-500']
    : horasRest <= 150 ? ['PRÓXIMO', 'bg-amber-500', 'bg-amber-500']
    : ['AL DÍA', 'bg-emerald-600', 'bg-emerald-500']
  const iv = intervaloPM(e.linea)
  const avance = Math.min(100, Math.max(0, ((iv - horasRest) / iv) * 100))
  const sig = calcNextPM(nextHoras, nextHoras, nextNum, e.linea, e.codigo)
  return (
    <div className="flex flex-col gap-4">
      <div className={`rounded-2xl ${est[1]} px-5 py-5 text-white shadow-sm`}>
        <p className="text-sm font-bold tracking-wide text-white/90">{est[0]}</p>
        <p className="mt-1 text-4xl font-extrabold tabular-nums">{horasRest <= 0 ? `+${num(-horasRest)} h` : `${num(horasRest)} h`}</p>
        <p className="text-base font-semibold text-white/90">{horasRest <= 0 ? 'pasado de su preventivo' : 'faltan para su preventivo'}</p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Le toca</p>
        <p className="text-3xl font-bold text-slate-900">PM#{pmVis(nextNum, base)} · {tipo}</p>
        <p className="text-sm text-slate-600 tabular-nums">a las {num(nextHoras)} h</p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(avance)} aria-valuemin={0} aria-valuemax={100} aria-label={`Avance del intervalo de ${iv} h`}>
          <div className={`h-full ${est[2]}`} style={{ width: `${avance}%` }} />
        </div>
        <p className="mt-1 text-xs text-slate-500">Intervalo de {iv} h</p>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Ciclo de preventivos</p>
        <div className="mt-2 flex justify-center">
          <CicloPM pmDone={pmDone} nextNum={nextNum} nextHoras={nextHoras} ring={horasRest < 30 ? 'ring-red-500' : horasRest <= 150 ? 'ring-amber-500' : 'ring-emerald-500'} base={base} linea={e.linea} codigo={e.codigo} fechas={fechas}
            notas={e.obs_pm ?? {}} onNota={soloVer ? undefined : (n) => setNota({ n, texto: e.obs_pm?.[n] ?? '' })} />
        </div>
        {nota ? (
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-left">
            <label htmlFor="nota-pm" className="text-sm font-bold text-amber-900">Observación para el PM#{pmVis(nota.n, base)} · {tipo}</label>
            <textarea id="nota-pm" rows={3} autoFocus value={nota.texto} onChange={ev => setNota({ ...nota, texto: ev.target.value })}
              placeholder="Ej. revisar fuga en mando final" className="mt-2 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-base" />
            {guardarNota.error && <p className="mt-1 text-sm text-red-700">No se guardó: {guardarNota.error.message}</p>}
            <div className="mt-2 flex gap-2">
              <button onClick={() => setNota(null)} className="flex-1 rounded-lg border border-slate-300 bg-white py-2.5 font-semibold text-slate-700">Cancelar</button>
              <button disabled={guardarNota.isPending} onClick={() => guardarNota.mutate({ equipoId: e.id, n: nota.n, texto: nota.texto }, { onSuccess: () => setNota(null) })}
                className="flex-1 rounded-lg bg-amber-600 py-2.5 font-bold text-white disabled:opacity-50">{guardarNota.isPending ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </div>
        ) : e.obs_pm?.[nextNum] ? (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-left text-sm text-amber-900"><b>Obs. PM#{pmVis(nextNum, base)}:</b> {e.obs_pm[nextNum]}</p>
        ) : !soloVer && <p className="mt-2 text-xs text-slate-500">Toca la bolita del próximo PM para anotar una observación</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Horómetro actual</p>
          <p className="text-xl font-bold tabular-nums text-slate-900">{num(e.horas_uso)} h</p>
          <p className="text-xs text-slate-500">{fmtF(e.fecha_horometro)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Último PM</p>
          <p className="text-xl font-bold tabular-nums text-slate-900">{e.ultima_hora_pm != null ? `${num(e.ultima_hora_pm)} h` : '—'}</p>
          <p className="text-xs text-slate-500">{fmtF(e.fecha_ultima_pm)}</p>
        </div>
      </div>
      <RepuestosPM e={e} tipo={tipo} />
      {!soloVer && (reg ? (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <p className="text-lg font-bold text-emerald-900">Registrar PM#{pmVis(nextNum, base)} · {tipo}</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-sm font-medium text-slate-700">Fecha
              <input type="date" value={reg.fecha} onChange={ev => setReg({ ...reg, fecha: ev.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2.5 text-base" />
            </label>
            <label className="text-sm font-medium text-slate-700">Horómetro (h)
              <input type="number" inputMode="decimal" value={reg.horometro} onChange={ev => setReg({ ...reg, horometro: ev.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2.5 text-base tabular-nums" />
            </label>
          </div>
          {registrar.error && <p className="mt-2 text-sm text-red-700">No se guardó: {registrar.error.message}</p>}
          <div className="mt-3 flex gap-2">
            <button onClick={() => setReg(null)} className="flex-1 rounded-lg border border-slate-300 bg-white py-3 font-semibold text-slate-700">Cancelar</button>
            <button disabled={registrar.isPending || !(Number(reg.horometro) > 0) || !reg.fecha}
              onClick={() => registrar.mutate({ equipoId: e.id, pmNum: nextNum, tipo, horometro: Number(reg.horometro), fecha: reg.fecha, horasActual: e.horas_uso }, { onSuccess: () => setReg(null) })}
              className="flex-1 rounded-lg bg-emerald-600 py-3 font-bold text-white disabled:opacity-50">{registrar.isPending ? 'Guardando…' : 'Confirmar PM'}</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setReg({ horometro: String(e.horas_uso ?? ''), fecha: new Date().toLocaleDateString('en-CA') })}
          className="w-full rounded-2xl bg-emerald-600 py-4 text-lg font-bold text-white active:scale-[0.98] transition-transform">
          Registrar PM#{pmVis(nextNum, base)} · {tipo} como hecho
        </button>
      ))}
      <p className="text-center text-sm text-slate-500">Después: PM#{pmVis(sig.nextNum, base)} · {sig.tipo} a las {num(sig.nextHoras)} h</p>
    </div>
  )
}

// Repuestos del PM que le toca + stock en almacén (solo lectura, no toca almacén)
function RepuestosPM({ e, tipo }) {
  const reps = cartillaDe(e, tipo)?.repuestos || []
  const { data: gds, isLoading } = useGdsDe(reps.filter(r => r.c).flatMap(r => [r.c.trim(), claveStock(r.c)]))
  const kits = (useKitsPM().data || []).filter(k => esKitDe(k.descripcion, e))
  const stock = new Map()
  for (const g of gds || []) stock.set(claveStock(g.codigo_norm), (stock.get(claveStock(g.codigo_norm)) || 0) + (g.stock_gds || 0))
  const kitBox = kits.length > 0 && (
    <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Kits de mantenimiento disponibles</p>
      {kits.map(k => {
        const leToca = esKitDe(k.descripcion, e, tipo)
        return (
          <div key={k.codigo} className={`mt-2 rounded-xl px-3 py-2 ${leToca ? 'bg-emerald-600 text-white' : 'bg-white text-emerald-900'}`}>
            <p className="text-sm font-bold">{k.descripcion} <span className="tabular-nums">· {num(k.stock_gds)} und</span></p>
            {leToca && <p className="text-xs font-semibold">Es el que le toca ahora ({tipo})</p>}
            {k.ubicacion && <p className="text-xs">Ubicación: {k.ubicacion}</p>}
          </div>
        )
      })}
    </div>
  )
  if (!reps.length) return kitBox || <p className="rounded-xl bg-slate-100 px-4 py-3 text-center text-sm text-slate-600">Sin cartilla de repuestos para este equipo.</p>
  const completos = reps.filter(r => (stock.get(claveStock(r.c)) || 0) >= r.n).length
  return (
    <>
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Repuestos {tipo}</p>
        {!isLoading && <p className={`text-sm font-bold ${completos === reps.length ? 'text-emerald-700' : 'text-amber-600'}`}>{completos} de {reps.length} en almacén</p>}
      </div>
      <ul className="mt-2 divide-y divide-slate-100">
        {reps.map((r, i) => {
          const st = stock.get(claveStock(r.c)) || 0
          const ok = st >= r.n
          return (
            <li key={i} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-tight text-slate-900">{r.d}</p>
                <p className="font-mono text-xs text-slate-500">{r.c} · necesita {r.n} {r.u}</p>
              </div>
              <span className={`shrink-0 rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums ${isLoading ? 'bg-slate-100 text-slate-400' : ok ? 'bg-emerald-100 text-emerald-800' : st > 0 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700'}`}>
                {isLoading ? '…' : `${num(st)} ${r.u}`}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs text-slate-500">Stock informativo de almacén. Verde: alcanza · Ámbar: falta · Rojo: no hay.</p>
    </div>
    {kitBox}
    </>
  )
}

const txtEngr = (s) => s.dias == null ? 'no operativo' : s.dias < 0 ? `atrasado ${-s.dias} d` : s.dias === 0 ? 'toca hoy' : `en ${s.dias} d`

// Engrase de un toque: OT preventiva cerrada de 30 min que no baja la DM ni corre el ciclo de PM
function FormEngrase({ e, s, nombre, onOk }) {
  const crear = useCreateOT()
  const hecho = async () => {
    const fin = new Date(), ini = new Date(fin.getTime() - 30 * 60000) // recién terminado: cierra ahora (no pasa al día siguiente)
    await crear.mutateAsync({
      equipo_id: e.id, tipo: 'preventivo', titulo: OT_ENGRASE, sistema: 'LUBRICACION / FLUIDOS',
      trabajos_realizados: OT_ENGRASE, creado_por: nombre || null, estado: 'cerrada',
      fecha_apertura: ini.toISOString(), fecha_inicio: ini.toISOString(), fecha_cierre: fin.toISOString(),
      horas_trabajo: 0.5, aplica_dm: false,
    })
    onOk('Engrase registrado')
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-slate-700">
        {s.real ? <>Último engrase: <b>{fmtF(s.ultimo)}</b> (hace {s.hace} d) · <b>{txtEngr(s)}</b></> : <>Sin engrase registrado · <span className="text-slate-500">(Proyectado) {txtEngr(s)}</span></>}
        {s.real && s.hace === 0 && <p className="mt-2 text-sm text-amber-700">Ya hay un engrase registrado hoy para este equipo.</p>}
      </div>
      <form onSubmit={(ev) => { ev.preventDefault(); hecho() }}>
        <BotonGuardar busy={crear.isPending} error={crear.error}>Engrase hecho ahora</BotonGuardar>
      </form>
    </div>
  )
}

function FormOT({ e, nombre, onOk }) {
  const crear = useCreateOT()
  const upd = useUpdateHorometro()
  const [f, setF] = useState({ tipo: 'correctivo', sistema: '', trabajos: '', terminada: true, horas: '', fecha: hoy(), hora: horaAhora(), dur: 60 })
  const set = (k) => (ev) => setF(s => ({ ...s, [k]: ev.target?.value ?? ev }))
  const submit = async (ev) => {
    ev.preventDefault()
    const trabajos = f.trabajos.trim()
    if (!trabajos) return
    const inicio = new Date(`${f.fecha}T${f.hora || '00:00'}`)
    const fin = new Date(inicio.getTime() + f.dur * 60000)
    const h = parseFloat(f.horas)
    await crear.mutateAsync({
      equipo_id: e.id, tipo: f.tipo, titulo: trabajos.split('\n')[0].slice(0, 80),
      sistema: f.sistema || null, trabajos_realizados: trabajos, creado_por: nombre || null,
      estado: f.terminada ? 'cerrada' : 'abierta', fecha_apertura: inicio.toISOString(),
      fecha_inicio: f.terminada ? inicio.toISOString() : null, fecha_cierre: f.terminada ? fin.toISOString() : null,
      horas_trabajo: f.terminada ? f.dur / 60 : 0,
      horometro_cierre: isNaN(h) ? null : h,
    })
    // El horómetro de la OT también actualiza el del equipo si es mayor
    // (la OT ya está guardada: si esto falla no se deja reintentar todo, porque la duplicaría)
    let falta = ''
    if (!isNaN(h) && h > (e.horas_uso ?? 0)) await upd.mutateAsync({ equipoId: e.id, horas: h, fecha: hoy() }).catch(() => { falta = '. Falta el horómetro: regístralo aparte' })
    onOk(`OT creada (${f.terminada ? 'cerrada' : 'abierta'})${falta}`)
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Campo_ label={f.terminada ? 'Trabajo realizado' : 'Trabajo por realizar'}>
        <textarea autoFocus required rows={4} value={f.trabajos} onChange={set('trabajos')} className={`${inputCls} py-3`} placeholder="Ej. Cambio de manguera hidráulica del cilindro" />
      </Campo_>
      <Campo_ label="Tipo">
        <select value={f.tipo} onChange={set('tipo')} className={inputCls}>
          {Object.values(TIPOS_MANTENIMIENTO).map(t => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
        </select>
      </Campo_>
      <Campo_ label="Sistema">
        <select value={f.sistema} onChange={set('sistema')} className={inputCls}>
          <option value="">— Elegir —</option>
          {SISTEMAS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </Campo_>
      <Campo_ label="Estado">
        <Opciones value={f.terminada} onChange={set('terminada')} opciones={[
          { v: true,  l: 'Ya terminada',  on: 'border-emerald-600 bg-emerald-50 text-emerald-700' },
          { v: false, l: 'Queda abierta', on: 'border-amber-500 bg-amber-50 text-amber-700' },
        ]} />
      </Campo_>
      <div className="grid grid-cols-2 gap-3">
        <Campo_ label="Fecha"><input type="date" required value={f.fecha} onChange={set('fecha')} className={inputCls} /></Campo_>
        <Campo_ label="Hora de inicio"><input type="time" required value={f.hora} onChange={set('hora')} className={inputCls} /></Campo_>
      </div>
      {f.terminada && (
        <Campo_ label="¿Cuánto duró?">
          <div className="grid grid-cols-4 gap-2">
            {DURACIONES.map(d => (
              <button type="button" key={d.m} onClick={() => set('dur')(d.m)}
                className={`min-h-12 rounded-xl border-2 px-1 text-sm font-semibold transition-colors ${f.dur === d.m ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600'}`}>
                {d.l}
              </button>
            ))}
          </div>
        </Campo_>
      )}
      <Campo_ label="Horómetro (opcional)">
        <input inputMode="decimal" type="number" step="0.1" min="0" value={f.horas} onChange={set('horas')} className={`${inputCls} tabular-nums`} placeholder={e.horas_uso ?? ''} />
      </Campo_>
      <BotonGuardar busy={crear.isPending || upd.isPending} error={crear.error || upd.error}>Crear OT</BotonGuardar>
    </form>
  )
}

// Selector de fotos con dos botones: cámara directa + galería
function Botonesfoto({ subiendo, onFiles }) {
  const camRef = useRef(), galRef = useRef()
  return (
    <div className="grid grid-cols-2 gap-2">
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={ev => onFiles(ev.target.files)} />
      <input ref={galRef} type="file" accept="image/*" multiple className="hidden" onChange={ev => onFiles(ev.target.files)} />
      <button type="button" disabled={subiendo} onClick={() => camRef.current?.click()}
        className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white text-sm font-bold text-slate-700 active:bg-slate-100 disabled:opacity-60">
        <Camera size={22} /> {subiendo ? 'Subiendo…' : 'Cámara'}
      </button>
      <button type="button" disabled={subiendo} onClick={() => galRef.current?.click()}
        className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white text-sm font-bold text-slate-700 active:bg-slate-100 disabled:opacity-60">
        <ImagePlus size={22} /> Galería
      </button>
    </div>
  )
}

// Historial de observaciones del equipo con check de levantamiento y editar
function HistorialObs({ e, area, soloVer = false }) {
  const { data = [], isLoading } = useObservaciones(e.id)
  const actualizar = useActualizarObservacion()
  const levantar = useLevantarObservacion()
  const eliminar = useEliminarObservacion()
  const [editId, setEditId] = useState(null)
  const [editDesc, setEditDesc] = useState('')
  const lista = area ? data.filter(o => o.area === area) : data
  if (isLoading) return <p className="py-6 text-center text-slate-500">Cargando…</p>
  if (!lista.length) return <p className="py-6 text-center text-slate-500">Sin observaciones registradas.</p>
  // pendientes primero, luego levantadas
  const ordenada = [...lista].sort((a, b) => (a.levantada ? 1 : 0) - (b.levantada ? 1 : 0))
  return (
    <ul className="flex flex-col gap-3">
      {ordenada.map(o => {
        const levantada = !!o.levantada
        return (
          <li key={o.id} className={`rounded-xl border px-4 py-3 ${levantada ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-300 bg-amber-50'}`}>
            {/* Encabezado con estado */}
            <div className="flex items-center gap-2 mb-1">
              {levantada
                ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCheck size={13} /> Levantada {o.levantada_en ? fmtF(o.levantada_en) : ''}</span>
                : <span className="flex items-center gap-1 text-xs font-semibold text-amber-700"><AlertTriangle size={13} /> Pendiente</span>}
              <span className="ml-auto text-xs text-slate-500 tabular-nums">{fmtF(o.fecha)}{o.creado_por && ` · ${o.creado_por}`}</span>
            </div>
            {/* Texto / edición */}
            {editId === o.id ? (
              <form onSubmit={async ev => { ev.preventDefault(); await actualizar.mutateAsync({ id: o.id, descripcion: editDesc, fotos: o.fotos }); setEditId(null) }}
                className="flex flex-col gap-2 mt-1">
                <textarea rows={3} value={editDesc} onChange={ev => setEditDesc(ev.target.value)}
                  className={`${inputCls} py-2 text-sm`} />
                <div className="flex gap-2">
                  <button type="submit" disabled={actualizar.isPending}
                    className="flex-1 min-h-10 rounded-xl bg-emerald-600 text-sm font-bold text-white disabled:opacity-60">
                    {actualizar.isPending ? 'Guardando…' : 'Guardar'}
                  </button>
                  <button type="button" onClick={() => setEditId(null)}
                    className="flex-1 min-h-10 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700">
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <p className={`whitespace-pre-line text-sm ${levantada ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{o.descripcion}</p>
            )}
            {o.fotos?.length > 0 && (
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {o.fotos.map(u => <img key={u} src={u} alt="" loading="lazy" className="aspect-square rounded-lg border border-slate-200 object-cover" />)}
              </div>
            )}
            {/* Acciones */}
            {editId !== o.id && !soloVer && (
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={levantar.isPending}
                  onClick={() => levantar.mutate({ id: o.id, levantada: !levantada })}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    levantada
                      ? 'border-amber-300 bg-amber-50 text-amber-700 active:bg-amber-100'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-700 active:bg-emerald-100'
                  }`}>
                  {levantada ? <><AlertTriangle size={13} /> Marcar pendiente</> : <><CheckCheck size={13} /> Marcar levantada</>}
                </button>
                {!levantada && (
                  <button type="button" onClick={() => { setEditId(o.id); setEditDesc(o.descripcion) }}
                    className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 active:bg-slate-100">
                    <Pencil size={13} /> Editar
                  </button>
                )}
                <button type="button" disabled={eliminar.isPending} aria-label="Borrar observación"
                  onClick={() => confirm('¿Borrar esta observación? Úsalo solo si fue un error.') && eliminar.mutate(o.id)}
                  className="flex items-center justify-center rounded-lg border border-red-200 bg-white px-3 py-2 text-red-600 active:bg-red-50 disabled:opacity-60">
                  <Trash2 size={15} />
                </button>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function FormObs({ modo, e, equipos, nombre, onOk }) {
  const esHerr = modo === 'herramientas', esRel = modo === 'relevos'
  const esObs = !esHerr && !esRel
  const esOps = MODOS[modo]?.area === 'operaciones'
  const [quien, setQuien] = useState(nombre)
  const [turno, setTurno] = useState('')
  const crearObs = useCrearObservacion(), crearHerr = useCrearHerramienta(), crearRel = useCrearRelevo()
  const crear = esRel ? crearRel : esHerr ? crearHerr : crearObs
  const [tab, setTab] = useState('nueva') // 'nueva' | 'historial'
  const [herr, setHerr] = useState('')
  const [codigo, setCodigo] = useState('')
  const [desc, setDesc] = useState('')
  const [fotos, setFotos] = useState([])
  const [subiendo, setSubiendo] = useState(false)
  const [errFoto, setErrFoto] = useState('')
  const agregar = async (files) => {
    if (!files?.length) return
    setSubiendo(true); setErrFoto('')
    try {
      const urls = await Promise.all([...files].map(uploadFotoObs))
      setFotos(f => [...f, ...urls])
    } catch (er) { setErrFoto(er.message ?? String(er)) }
    finally { setSubiendo(false) }
  }
  const submit = async (ev) => {
    ev.preventDefault()
    if (esRel) {
      if (!desc.trim()) return
      await crearRel.mutateAsync({ equipoCodigo: codigo, nota: desc.trim(), fotos, creadoPor: nombre })
      setCodigo(''); setDesc(''); setFotos([])
      return onOk('Relevo anotado')
    }
    if (esHerr) {
      if (!herr.trim()) return
      await crearHerr.mutateAsync({ herramienta: herr.trim(), descripcion: desc.trim(), fotos, creadoPor: nombre })
      setHerr(''); setDesc(''); setFotos([])
      return onOk('Herramienta reportada')
    }
    if (!desc.trim() && !fotos.length) return
    if (esOps) guardarNombre(quien)
    const por = esOps ? [quien.trim(), turno && `Turno ${turno}`].filter(Boolean).join(' · ') : nombre
    await crear.mutateAsync({ equipoId: e.id, descripcion: desc.trim(), fotos, area: MODOS[modo].area, creadoPor: por })
    setDesc(''); setFotos([])
    onOk(esOps ? 'Gracias, tu observación la tiene el equipo de mantenimiento ARC.' : `${MODOS[modo].label.replace('Ingresar o', 'O')} guardada`)
  }

  // Tabs solo para obs_mec / obs_sol
  const conTabs = esObs && e
  return (
    <div className="flex flex-col gap-4">
      {conTabs && (
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {[['nueva', <Plus size={15} />, 'Nueva'], ['historial', <History size={15} />, 'Historial']].map(([v, ic, lbl]) => (
            <button key={v} type="button" onClick={() => setTab(v)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2.5 text-sm font-semibold transition-colors ${tab === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
              {ic}{lbl}
            </button>
          ))}
        </div>
      )}

      {(!conTabs || tab === 'nueva') && (
        <form onSubmit={submit} className="flex flex-col gap-4">
          {esRel && (
            <Campo_ label="Equipo (opcional)">
              <select value={codigo} onChange={ev => setCodigo(ev.target.value)} className={inputCls}>
                <option value="">General / sin equipo</option>
                {equipos.map(q => <option key={q.id} value={q.codigo}>{q.codigo} · {q.tipo || q.nombre}</option>)}
              </select>
            </Campo_>
          )}
          {esHerr && (
            <Campo_ label="¿Qué herramienta?">
              <input required value={herr} onChange={ev => setHerr(ev.target.value)} className={inputCls} placeholder="Ej. Esmeril 4½″, llave de impacto" />
            </Campo_>
          )}
          {esOps && <>
            <Campo_ label="Tu nombre (opcional)"><input value={quien} onChange={ev => setQuien(ev.target.value)} className={inputCls} placeholder="Ej. Juan Pérez" /></Campo_>
            <Campo_ label="Turno (opcional)"><Opciones value={turno} onChange={v => setTurno(t => t === v ? '' : v)} opciones={TURNOS} /></Campo_>
          </>}
          <Botonesfoto subiendo={subiendo} onFiles={agregar} />
          {errFoto && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">No se subió la foto: {errFoto}</p>}
          {fotos.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {fotos.map((url, i) => (
                <div key={url} className="relative aspect-square">
                  <img src={url} alt="" className="h-full w-full rounded-lg border border-slate-200 object-cover" />
                  <button type="button" aria-label="Quitar foto" onClick={() => setFotos(f => f.filter((_, j) => j !== i))}
                    className="absolute -right-1.5 -top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-red-600 text-white shadow"><X size={16} /></button>
                </div>
              ))}
            </div>
          )}
          <Campo_ label={esRel ? 'Qué queda pendiente' : esHerr ? '¿Qué le pasa? (opcional)' : 'Observación (opcional)'}>
            <textarea rows={3} required={esRel} value={desc} onChange={ev => setDesc(ev.target.value)} className={`${inputCls} py-3`} placeholder={esRel ? 'Ej. Falta echar aceite al motor' : esHerr ? 'Ej. No enciende, disco gastado' : 'Ej. Soldadura agrietada en soporte del brazo'} />
          </Campo_>
          <BotonGuardar busy={crear.isPending || subiendo} error={crear.error}>{esRel ? 'Anotar relevo' : esHerr ? 'Reportar herramienta' : 'Guardar observación'}</BotonGuardar>
        </form>
      )}

      {conTabs && tab === 'historial' && e && (
        <HistorialObs e={e} area={MODOS[modo].area} soloVer={esOps} />
      )}
    </div>
  )
}

function FormRegistro({ modo, e, nombre, onOk }) {
  const co = useRegistrarMonoxido(), rt = useRegistrarRT(), fr = useRegistrarFrenosData()
  const mut = { co, rt, frenos: fr }[modo]
  const [f, setF] = useState({ fecha: hoy(), resultado: 'aprobado', aprobado: true, nivel_co: '', observaciones: '' })
  const set = (k) => (v) => setF(s => ({ ...s, [k]: v?.target ? v.target.value : v }))
  const submit = async (ev) => {
    ev.preventDefault()
    const base = { equipoId: e.id, fecha: f.fecha, tecnico: nombre, observaciones: f.observaciones }
    await mut.mutateAsync(modo === 'co' ? { ...base, aprobado: f.aprobado, nivel_co: f.nivel_co } : { ...base, resultado: f.resultado })
    onOk(`${MODOS[modo].label} registrado`)
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-base font-bold text-slate-900">Registrar nueva prueba</p>
      {modo === 'co' ? (
        <>
          <Campo_ label="Resultado">
            <Opciones value={f.aprobado} onChange={set('aprobado')} opciones={[
              { v: true,  l: 'Aprobado',  on: 'border-emerald-600 bg-emerald-50 text-emerald-700' },
              { v: false, l: 'Rechazado', on: 'border-red-600 bg-red-50 text-red-700' },
            ]} />
          </Campo_>
          <Campo_ label="Nivel CO (ppm, opcional)">
            <input inputMode="decimal" type="number" step="0.1" min="0" value={f.nivel_co} onChange={set('nivel_co')} className={inputCls} />
          </Campo_>
        </>
      ) : (
        <Campo_ label="Resultado"><Opciones value={f.resultado} onChange={set('resultado')} opciones={RESULTADOS} /></Campo_>
      )}
      <Campo_ label="Fecha"><input type="date" value={f.fecha} onChange={set('fecha')} className={inputCls} /></Campo_>
      <Campo_ label="Observaciones (opcional)"><textarea rows={2} value={f.observaciones} onChange={set('observaciones')} className={`${inputCls} py-3`} /></Campo_>
      <BotonGuardar busy={mut.isPending} error={mut.error} />
    </form>
  )
}

// Monóxido / RT / Frenos: estado, mismo estilo que VistaPM. Estado = misma regla que la PC.
function VistaRegistro({ modo, e, u }) {
  const iv = { co: MONOXIDO_INTERVALO, rt: RT_INTERVALO, frenos: FRENOS_INTERVALO }[modo]
  if (!u) return <p className="rounded-xl bg-slate-100 px-4 py-6 text-center text-slate-600">Este equipo aún no tiene registro de {MODOS[modo].label}.</p>
  const dias = diasDesde(u.fecha)
  const resta = Math.round(iv - dias)
  const est = { vencido: ['VENCIDO', 'bg-red-600'], proximo: ['PRÓXIMO', 'bg-amber-500'], ok: ['AL DÍA', 'bg-emerald-600'] }[estadoIntervalo(dias, iv)]
  const fecha = new Date(new Date(u.fecha).getTime() + iv * 86400000)
    .toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const avance = Math.min(100, Math.max(0, (dias / iv) * 100))
  const res = modo === 'co' ? (u.aprobado ? 'aprobado' : 'rechazado') : u.resultado
  const resInfo = RESULTADOS.find(x => x.v === res)
  return (
    <div className="flex flex-col gap-4">
      <div className={`rounded-2xl ${est[1]} px-5 py-5 text-white shadow-sm`}>
        <p className="text-sm font-bold tracking-wide text-white/90">{est[0]}</p>
        <p className="mt-1 text-4xl font-extrabold tabular-nums">{resta < 0 ? `+${-resta}` : resta} {Math.abs(resta) === 1 ? 'día' : 'días'}</p>
        <p className="text-base font-semibold text-white/90">{resta < 0 ? 'pasado de su vencimiento' : 'faltan para vencer'}</p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fecha de vencimiento</p>
        <p className="text-3xl font-bold tabular-nums text-slate-900">{fecha}</p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(avance)} aria-valuemin={0} aria-valuemax={100} aria-label={`Avance del intervalo de ${iv} días`}>
          <div className={`h-full ${est[1]}`} style={{ width: `${avance}%` }} />
        </div>
        <p className="mt-1 text-xs text-slate-500">Intervalo de {iv} días</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Última prueba</p>
          <p className="text-xl font-bold tabular-nums text-slate-900">{fmtF(u.fecha)}</p>
          <p className="text-xs text-slate-500">{u.tecnico || '—'}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Resultado</p>
          <p className={`text-xl font-bold ${res === 'aprobado' ? 'text-emerald-700' : res === 'rechazado' ? 'text-red-600' : 'text-amber-600'}`}>{resInfo?.l ?? res ?? '—'}</p>
          {modo === 'co' && u.nivel_co != null && <p className="text-xs text-slate-500">{num(u.nivel_co)} ppm</p>}
        </div>
      </div>
      {u.observaciones && <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">{u.observaciones}</p>}
    </div>
  )
}

// ── Repuestos pedidos (solo lectura: backlogs) ───────────────
const ESTADO_BL = {
  pendiente:  { l: 'Solicitado', cls: 'bg-sky-50 text-sky-700' },
  en_gestion: { l: 'Solicitado', cls: 'bg-sky-50 text-sky-700' },
  aprobado:   { l: 'Aprobado',   cls: 'bg-blue-50 text-blue-700' },
  resuelto:   { l: 'Resuelto',   cls: 'bg-emerald-50 text-emerald-700' },
  cancelado:  { l: 'Cancelado',  cls: 'bg-slate-100 text-slate-600' },
}

function DetalleRepuestos({ id }) {
  const { data, isLoading } = useBacklogDetail(id)
  if (isLoading) return <p className="pt-2 text-sm text-slate-500">Cargando…</p>
  const rep = data?.repuestos ?? []
  if (!rep.length) return <p className="pt-2 text-sm text-slate-500">Sin repuestos detallados.</p>
  return (
    <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
      {rep.map(r => (
        <li key={r.id} className="flex items-baseline gap-2 py-2 text-sm">
          <b className="w-10 shrink-0 tabular-nums text-slate-900">{num(r.cantidad)}×</b>
          <span className="flex-1 text-slate-800">{r.descripcion || '—'}{r.codigo && <span className="text-slate-500"> · {r.codigo}</span>}</span>
        </li>
      ))}
    </ul>
  )
}

function Repuestos() {
  const { data: backlogs = [], isLoading, error } = useBacklogs()
  const [filtro, setFiltro] = useState('todos')
  const [q, setQ] = useState('')
  const [abierto, setAbierto] = useState(null)
  const term = q.trim().toLowerCase()
  const lista = backlogs.filter(b =>
    (filtro === 'todos' || (filtro === 'activos' ? ['pendiente', 'en_gestion', 'aprobado'].includes(b.estado) : b.estado === 'resuelto'))
    && (!term || b.equipo?.codigo?.toLowerCase().includes(term)))
  return (
    <div className="flex flex-col gap-3">
      <Opciones value={filtro} onChange={setFiltro} opciones={[
        { v: 'activos',  l: 'Por llegar', on: 'border-rose-600 bg-rose-50 text-rose-700' },
        { v: 'resuelto', l: 'Resueltos',  on: 'border-emerald-600 bg-emerald-50 text-emerald-700' },
        { v: 'todos',    l: 'Todos',      on: 'border-slate-700 bg-slate-100 text-slate-800' },
      ]} />
      <div className="relative">
        <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="search" value={q} onChange={ev => setQ(ev.target.value)} placeholder="Buscar equipo (ej. 012)" className={`${inputCls} pl-12`} />
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">No se pudo cargar: {error.message}</p>}
      {isLoading && <p className="py-10 text-center text-slate-500">Cargando pedidos…</p>}
      {!isLoading && !error && lista.length === 0 && <p className="py-10 text-center text-slate-500">No hay pedidos aquí.</p>}
      <ul className="flex flex-col gap-2">
        {lista.map(b => {
          const est = ESTADO_BL[b.estado] ?? ESTADO_BL.pendiente
          const abre = abierto === b.id
          return (
            <li key={b.id} className="rounded-xl border border-slate-200 bg-white">
              <button onClick={() => setAbierto(abre ? null : b.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">{b.equipo?.codigo ?? '—'} <span className="font-normal text-slate-500 tabular-nums">· {fmtF(b.fecha)}</span></p>
                  <p className={`text-sm text-slate-700 ${abre ? '' : 'line-clamp-2'}`}>{b.descripcion || 'Sin descripción'}</p>
                  <p className="mt-0.5 text-xs text-slate-500">Pidió: {b.solicitante}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${est.cls}`}>{est.l}</span>
              </button>
              {abre && <div className="px-4 pb-3"><DetalleRepuestos id={b.id} /></div>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ── Neumáticos (misma tabla neu_cocada que la PC) ────────────
const POS_NEU = ['Del. Chofer', 'Del. Copiloto', 'E2 Chofer Ext', 'E2 Chofer Int', 'E2 Copiloto Int', 'E2 Copiloto Ext', 'E3 Chofer Ext', 'E3 Chofer Int', 'E3 Copiloto Int', 'E3 Copiloto Ext']
const POS_TIPO = { minicargador: ['Del. Izq', 'Del. Der', 'Post. Izq', 'Post. Der'], motoniveladora: ['Del. Izq', 'Del. Der', 'E2 Izq', 'E2 Der', 'E3 Izq', 'E3 Der'] }
const CLS_NEU = { retiro: 'border-red-400 bg-red-50', alerta: 'border-amber-400 bg-amber-50', ok: 'border-emerald-300 bg-emerald-50', sin_dato: 'border-slate-200 bg-white' }
const mmOrNull = (v) => (v === '' || v == null ? null : Number(v))
const minRowNeu = (r) => {
  const v = POS_NEU.map((_, i) => minCocada(r[`p${i + 1}e`], r[`p${i + 1}i`])).filter(x => x != null)
  return v.length ? Math.min(...v) : null
}

function FormNeu({ e, last, onOk }) {
  const reg = useRegistrarCocada()
  const pos = POS_TIPO[e.tipo?.toLowerCase()] ?? POS_NEU
  const { data: hist = [] } = useNeuHistorial(e.id)
  // Cada medición guarda todas las posiciones; la fecha de una posición es cuando su valor cambió por última vez.
  const actualizado = pos.map((_, i) => {
    const k = [`p${i + 1}e`, `p${i + 1}i`]
    if (!hist[0] || k.every(x => hist[0][x] == null)) return null
    let j = 0
    while (hist[j + 1] && k.every(x => hist[j + 1][x] == hist[j][x])) j++
    return hist[j].fecha
  })
  const [f, setF] = useState(() => {
    // si el horómetro del equipo es de hoy, viene puesto
    const s = { fecha: hoy(), horometro: e.horas_uso != null && e.fecha_horometro?.slice(0, 10) === hoy() ? e.horas_uso : '' }
    pos.forEach((_, i) => { for (const k of [`p${i + 1}e`, `p${i + 1}i`]) s[k] = last?.[k] ?? '' })
    return s
  })
  const set = (k) => (ev) => setF(s => ({ ...s, [k]: ev.target.value }))
  const mins = pos.map((_, i) => minCocada(mmOrNull(f[`p${i + 1}e`]), mmOrNull(f[`p${i + 1}i`])))
  const cuenta = (st) => mins.filter(m => cocadaStatus(m) === st).length
  const submit = async (ev) => {
    ev.preventDefault()
    const payload = { equipo_id: e.id, fecha: f.fecha }
    if (f.horometro !== '') payload.horometro = Number(f.horometro)
    pos.forEach((_, i) => { for (const k of [`p${i + 1}e`, `p${i + 1}i`]) if (f[k] !== '') payload[k] = Number(f[k]) })
    await reg.mutateAsync(payload)
    onOk('Medición de neumáticos guardada')
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
        <p className="font-semibold text-slate-800">
          {last ? `Última medición: ${fmtF(last.fecha)}` : 'Este equipo aún no tiene mediciones'}
        </p>
        <p className="mt-0.5 tabular-nums text-slate-600">
          <b className="text-red-700">{cuenta('retiro')}</b> en retiro (≤8 mm) · <b className="text-amber-700">{cuenta('alerta')}</b> en alerta (≤14 mm)
        </p>
        {last && <p className="mt-1 text-xs text-slate-500">Los campos vienen con la última medición. Cambia solo los que midas hoy.</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo_ label="Fecha"><input type="date" required value={f.fecha} onChange={set('fecha')} className={inputCls} /></Campo_>
        <Campo_ label="Horómetro (h)"><input type="number" inputMode="decimal" step="any" value={f.horometro} onChange={set('horometro')} className={inputCls} /></Campo_>
      </div>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-[1fr_5rem_5rem] gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <span>Cocada (mm)</span><span className="text-center">Ext</span><span className="text-center">Int</span>
        </div>
        {pos.map((d, i) => (
          <div key={i} className={`grid grid-cols-[1fr_5rem_5rem] items-center gap-2 rounded-xl border-2 px-3 py-2 ${CLS_NEU[cocadaStatus(mins[i])]}`}>
            <span className="text-sm font-bold text-slate-900">P{i + 1} <span className="font-normal text-slate-500">{d}</span>
              {actualizado[i] && <span className="block text-[11px] font-normal text-slate-500">act. {fmtF(actualizado[i])}</span>}</span>
            {['e', 'i'].map(l => (
              <input key={l} type="number" inputMode="decimal" min="0" max="40" step="any" value={f[`p${i + 1}${l}`]} onChange={set(`p${i + 1}${l}`)}
                aria-label={`P${i + 1} ${l === 'e' ? 'exterior' : 'interior'}`}
                className="h-12 w-full rounded-lg border border-slate-300 bg-white text-center text-lg font-semibold tabular-nums focus:border-slate-900 focus:outline-none" />
            ))}
          </div>
        ))}
      </div>
      <BotonGuardar busy={reg.isPending} error={reg.error}>Guardar medición</BotonGuardar>
    </form>
  )
}

const ESTADO_OT = {
  abierta:    { l: 'Abierta',    cls: 'bg-amber-50 text-amber-700' },
  en_proceso: { l: 'En proceso', cls: 'bg-sky-50 text-sky-700' },
  cerrada:    { l: 'Terminada',  cls: 'bg-emerald-50 text-emerald-700' },
}

const ESTADO_OT_CLR = {
  cerrada:    'bg-emerald-100 text-emerald-800',
  en_proceso: 'bg-amber-100 text-amber-800',
  abierta:    'bg-sky-100 text-sky-800',
  cancelada:  'bg-slate-100 text-slate-500',
}
const ESTADO_OT_L = { cerrada: 'Cerrada', en_proceso: 'En proceso', abierta: 'Abierta', cancelada: 'Cancelada' }

// Buscador del inicio: equipos, secciones, OT y atajo al almacén
function BuscadorGlobal({ q, equipos, ir, limpiar }) {
  const { data: ots = [] } = useOrdenes()
  const indice = useMemo(() => ots.map(o => [o, textoDe(o)]), [ots])
  const secciones = Object.entries(MODOS).filter(([, m]) => !m.oculto && !m.soloOps && coincide(textoDe(m.label), q))
  const hallOT = indice.filter(([, t]) => coincide(t, q)).map(([o]) => o)
  const fila = 'flex min-h-12 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 text-left active:bg-slate-100'
  const Titulo = ({ children }) => <p className="mt-1 text-xs font-bold uppercase tracking-wide text-slate-500">{children}</p>
  return (
    <div className="flex flex-col gap-2">
      {equipos.length > 0 && <Titulo>Equipos</Titulo>}
      {equipos.slice(0, 5).map(e => (
        <button key={e.id} onClick={() => { limpiar(); ir('ficha', e.id) }} className={fila}>
          <span className="font-bold text-slate-900">{e.codigo}</span><span className="truncate text-slate-500">{e.tipo || e.nombre}</span>
          <ChevronRight size={20} className="ml-auto shrink-0 text-slate-400" />
        </button>
      ))}
      {secciones.length > 0 && <Titulo>Secciones</Titulo>}
      {secciones.map(([k, m]) => (
        <button key={k} onClick={() => { limpiar(); ir(k) }} className={fila}>
          <m.icon size={20} className="shrink-0 text-slate-500" /><span className="font-semibold text-slate-800">{m.label}</span>
          <ChevronRight size={20} className="ml-auto shrink-0 text-slate-400" />
        </button>
      ))}
      <Titulo>Órdenes de trabajo · {hallOT.length}</Titulo>
      {hallOT.slice(0, 3).map(o => (
        <button key={o.id} onClick={() => { limpiar(); ir('historico', null, q.trim()) }} className={`${fila} flex-col !items-start gap-0.5`}>
          <span className="text-sm font-bold text-slate-900">{o.equipo?.codigo ?? '—'} <span className="font-normal text-slate-500">{fmtF(o.fecha_cierre ?? o.fecha_apertura)}{o.sistema && ` · ${o.sistema}`}</span></span>
          <span className="line-clamp-2 text-sm text-slate-700">{o.trabajos_realizados || o.titulo || '—'}</span>
        </button>
      ))}
      {hallOT.length > 3 && (
        <button onClick={() => { limpiar(); ir('historico', null, q.trim()) }} className="text-left text-sm font-semibold text-indigo-700">Ver las {hallOT.length} OT →</button>
      )}
      <button onClick={() => { limpiar(); ir('almacen', null, q.trim()) }} className={`${fila} mt-1`}>
        <Search size={20} className="shrink-0 text-blue-700" /><span className="text-slate-800">Buscar “{q.trim()}” en almacén</span>
        <ChevronRight size={20} className="ml-auto shrink-0 text-slate-400" />
      </button>
    </div>
  )
}

function HistoricoGlobal({ inicial = '' }) {
  const { data = [], isLoading, error } = useOrdenes()
  const [q, setQ] = useState(inicial)
  const [dia, setDia] = useState('')
  const [turno, setTurno] = useState('')
  const indice = useMemo(() => new Map(data.map(o => [o.id, textoDe(o)])), [data])
  if (isLoading) return <p className="py-10 text-center text-slate-500">Cargando historial…</p>
  if (error) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Error: {error.message}</p>
  // sin búsqueda: las últimas 80; con búsqueda: en todas las OT (se muestran hasta 150)
  const filtro = q.trim() || dia || turno
  const hallados = filtro ? data.filter(o => enTurno(o, dia, turno) && coincide(indice.get(o.id), q)) : data
  const filtradas = hallados.slice(0, filtro ? 150 : 80)
  const chip = (on) => `min-h-11 flex-1 rounded-xl border px-2 text-sm font-bold ${on ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`
  const esCerradaVivo = (o) => o.estado === 'cerrada' && o.creado_por === 'Operativos en vivo'
  return (
    <div>
      <div className="relative mb-3">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input value={q} onChange={ev => setQ(ev.target.value)} placeholder="Buscar en todo: equipo, falla, técnico, fecha…"
          className="w-full min-h-12 rounded-xl border border-slate-300 bg-white pl-9 pr-4 text-base text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30" />
        {q && <button onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><X size={16} /></button>}
      </div>
      <div className="mb-2 flex gap-2">
        <input type="date" aria-label="Día" value={dia} onChange={ev => setDia(ev.target.value)}
          className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900" />
        <button onClick={() => setDia(dia === hoyISO() ? '' : hoyISO())} className={chip(dia === hoyISO())}>Hoy</button>
      </div>
      <div className="mb-3 flex gap-2">
        {[['', 'Todo el día'], ['dia', 'Día 07–19'], ['noche', 'Noche 19–07']].map(([v, l]) => (
          <button key={v} onClick={() => setTurno(v)} className={chip(turno === v)}>{l}</button>
        ))}
      </div>
      <p className="mb-3 text-sm text-slate-500">{filtro ? `${hallados.length} de ${data.length} OT${hallados.length > filtradas.length ? ` (se muestran ${filtradas.length})` : ''}` : `Últimas ${filtradas.length} de ${data.length} OT`} · más reciente primero</p>
      {filtradas.length === 0 && <p className="py-6 text-center text-slate-500">Sin resultados{q && ` para "${q}"`}</p>}
      <ul className="flex flex-col gap-2">
        {filtradas.map(o => {
          const cls = ESTADO_OT_CLR[o.estado] ?? ESTADO_OT_CLR.abierta
          const lbl = ESTADO_OT_L[o.estado] ?? o.estado
          const eq = o.equipo
          return (
            <li key={o.id} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-black text-slate-900 tabular-nums">{eq?.codigo ?? '—'} <span className="text-xs font-normal text-slate-500">{eq?.tipo || eq?.nombre}</span></p>
                  <p className="text-xs text-slate-500 tabular-nums">{fmtF(o.fecha_cierre ?? o.fecha_apertura)}{o.tipo && ` · ${o.tipo}`}{o.sistema && ` · ${o.sistema}`}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{lbl}</span>
              </div>
              <p className="mt-1.5 text-sm text-slate-800 whitespace-pre-line">
                {esCerradaVivo(o) && !o.trabajos_realizados ? (o.titulo || '—') : (o.trabajos_realizados || o.titulo || '—')}
              </p>
              {o.horometro_cierre != null && <p className="mt-1 text-xs text-slate-400 tabular-nums">{num(o.horometro_cierre)} h{o.horas_trabajo > 0 ? ` · ${o.horas_trabajo} h trabajo` : ''}</p>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Historico({ e }) {
  const { data = [], isLoading, error } = useOTsEquipo(e.id)
  const [q, setQ] = useState('')
  if (isLoading) return <p className="py-10 text-center text-slate-500">Cargando historial…</p>
  if (error) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">No se pudo cargar: {error.message}</p>
  if (!data.length) return <p className="py-10 text-center text-slate-500">Este equipo no tiene OT registradas.</p>
  const filtradas = q.trim() ? data.filter(o => coincide(textoDe(o), q)) : data
  return (
    <div>
      <div className="relative mb-3">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar en todo: repuesto, falla, técnico, fecha…"
          className="w-full min-h-12 rounded-xl border border-slate-300 bg-white pl-9 pr-4 text-base text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30" />
        {q && <button onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><X size={16} /></button>}
      </div>
      <p className="mb-2 text-sm text-slate-500">
        {q ? `${filtradas.length} de ${data.length} OT` : `${data.length} OT`} · la más reciente primero
      </p>
      {filtradas.length === 0 && <p className="py-6 text-center text-slate-500">Sin resultados para "{q}"</p>}
      <ul className="flex flex-col gap-2">
        {filtradas.map(o => {
          const est = ESTADO_OT[o.estado] ?? ESTADO_OT.abierta
          return (
            <li key={o.id} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold tabular-nums text-slate-900">{fmtF(o.fecha_cierre ?? o.fecha_apertura)}</p>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${est.cls}`}>{est.l}</span>
              </div>
              <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {o.tipo}{o.sistema && ` · ${o.sistema}`}
              </p>
              <p className="mt-1.5 whitespace-pre-line text-sm text-slate-800">{o.trabajos_realizados || o.titulo}</p>
              <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                {[o.horometro_cierre != null && `${num(o.horometro_cierre)} h`, o.horas_trabajo > 0 && `${o.horas_trabajo} h de trabajo`, o.creado_por].filter(Boolean).join(' · ')}
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function RelevosLista({ soloVer }) {
  const { data = [], isLoading } = useRelevos()
  const marcar = useMarcarRelevo()
  const hm = (d) => new Date(d).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
  if (isLoading) return null
  const T = {
    dia:   { titulo: '☀️ Relevos TURNO DÍA',   sub: '07:00 – 19:00', borde: 'border-amber-400', head: 'bg-amber-100 text-amber-900' },
    noche: { titulo: '🌙 Relevos TURNO NOCHE', sub: '19:00 – 07:00', borde: 'border-indigo-500', head: 'bg-indigo-100 text-indigo-900' },
  }
  return (
    <section className="mb-6 flex flex-col gap-4">
      {!data.length && <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center text-sm text-slate-500">No hay relevos pendientes. Cada relevo queda pendiente hasta marcarlo realizado.</p>}
      {['dia', 'noche'].map(t => {
        // cada equipo va completo al turno de su relevo más reciente (data viene ordenada por creado desc)
        const cod = r => r.equipo_codigo || 'General'
        const rs = data.filter(r => turnoRelevo(data.find(x => cod(x) === cod(r)).creado) === t)
        if (!rs.length) return null
        return (
          <div key={t}>
            <h2 className={`mb-2 flex items-baseline justify-between rounded-lg px-3 py-2 text-base font-bold ${T[t].head}`}>
              {T[t].titulo} ({rs.length}) <span className="text-xs font-semibold opacity-80">{T[t].sub}</span>
            </h2>
            <ul className="flex flex-col gap-2">
              {/* un mismo equipo = una sola tarjeta; cada relevo es una línea con su botón */}
              {[...new Set(rs.map(r => r.equipo_codigo || 'General'))].map(cod => {
                const items = rs.filter(r => (r.equipo_codigo || 'General') === cod)
                const pend = items.filter(r => !r.realizado).length
                return (
                  <li key={cod} className={`rounded-xl border-l-4 ${pend ? `${T[t].borde} bg-white` : 'border-emerald-400 bg-emerald-50/60'} px-4 py-3 shadow-sm`}>
                    <p className={`mb-1 font-black ${pend ? 'text-slate-900' : 'text-slate-500'}`}>{cod} <span className="text-xs font-semibold text-slate-500">· {pend ? `${pend} pendiente${pend > 1 ? 's' : ''}` : 'todo realizado'}</span></p>
                    <div className="flex flex-col divide-y divide-slate-100">
                      {items.map(r => (
                        <div key={r.id} className="py-1.5">
                          <div className="flex items-start gap-2">
                            <p className={`flex-1 whitespace-pre-line ${r.realizado ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{r.nota}</p>
                            {!soloVer && (
                              <button type="button" disabled={marcar.isPending}
                                onClick={() => marcar.mutate({ id: r.id, realizado: !r.realizado }, { onError: e => alert('No se pudo marcar: ' + e.message) })}
                                aria-label={r.realizado ? 'Volver a pendiente' : 'Marcar realizado'}
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border disabled:opacity-60 ${
                                  r.realizado ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-rose-300 bg-rose-50 text-rose-600'}`}>
                                {r.realizado ? <AlertTriangle size={16} /> : <Trash2 size={16} />}
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 tabular-nums">{hm(r.creado)}{r.creado_por && ` · ${r.creado_por}`}{r.realizado && ` · realizado, se quita a las ${hm(r.expira)}`}</p>
                          {r.fotos?.length > 0 && (
                            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                              {r.fotos.map(u => <img key={u} src={u} alt="" loading="lazy" className="aspect-square rounded-md border border-slate-200 object-cover" />)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

// ── Todo sobre un equipo, solo lectura ───────────────────────
function FichaEquipo({ e, reg, neu, pmDone, base, fechas, soloVer }) {
  const r = neu.find(x => x.equipo_id === e.id)
  const m = r && minRowNeu(r)
  const Sec = ({ t, children }) => <section className="flex flex-col gap-2"><h2 className="text-sm font-bold uppercase tracking-wide text-slate-600">{t}</h2>{children}</section>
  return (
    <div className="flex flex-col gap-6">
      <Sec t="Preventivo (PM)"><VistaPM e={e} pmDone={pmDone} base={base} fechas={fechas} soloVer={soloVer} /></Sec>
      <Sec t="Monóxido CO"><VistaRegistro modo="co" e={e} u={reg.co.ultimos[e.id]} /></Sec>
      <Sec t="Revisión técnica"><VistaRegistro modo="rt" e={e} u={reg.rt.ultimos[e.id]} /></Sec>
      {e.linea !== 'amarilla' && <Sec t="Frenos"><VistaRegistro modo="frenos" e={e} u={reg.frenos.ultimos[e.id]} /></Sec>}
      <Sec t="Neumáticos">
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-lg font-bold text-slate-900">
          {m == null ? 'Sin medición' : <>Cocada mínima {m} mm <span className="text-sm font-normal text-slate-500">· {fmtF(r.fecha)}</span></>}
        </p>
      </Sec>
      <Sec t="Observaciones"><HistorialObs e={e} soloVer /></Sec>
    </div>
  )
}

// ── Galería visual de todas las observaciones ────────────────
function GaleriaObs({ fuera, incluir = () => true }) {
  const { data = [], isLoading } = useObservaciones(null)
  const [dias, setDias] = useState(7)
  const FILTROS = [{ v: 0, l: 'Hoy' }, { v: 7, l: '7 días' }, { v: 30, l: '30 días' }, { v: null, l: 'Todo' }]
  const desde = dias === null ? null : dias === 0
    ? (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d })()
    : new Date(Date.now() - dias * 86400000)
  const lista = data.filter(o => incluir(o) && !fuera.has(o.equipo_id) && (!desde || new Date(o.fecha) >= desde))
  if (isLoading) return <p className="py-10 text-center text-slate-500">Cargando…</p>
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {FILTROS.map(f => (
          <button key={String(f.v)} onClick={() => setDias(f.v)}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors ${dias === f.v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
            {f.l}
          </button>
        ))}
      </div>
      {!lista.length && <p className="py-10 text-center text-slate-500">Sin observaciones en este período.</p>}
      <ul className="flex flex-col gap-3">
        {lista.map(o => {
          const A = {
            mecanica:    ['border-l-slate-700 border border-slate-200', 'bg-slate-700', 'text-slate-500', 'Mecánica'],
            operaciones: ['border-l-sky-600 border border-sky-100', 'bg-sky-600', 'text-sky-700', 'Operaciones'],
          }[o.area] ?? ['border-l-amber-500 border border-amber-100', 'bg-amber-500', 'text-amber-600', 'Soldadura']
          return (
            <li key={o.id} className={`overflow-hidden rounded-2xl bg-white shadow-sm border-l-4 ${A[0]}`}>
              <div className="px-4 pt-3 pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-0.5 text-xs font-bold text-white ${A[1]}`}>
                    {o.equipo?.codigo ?? '—'}
                  </span>
                  <span className={`text-xs font-semibold ${A[2]}`}>
                    {A[3]}
                  </span>
                  {o.levantada && (
                    <span className="ml-auto flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                      <CheckCheck size={11} /> Levantada
                    </span>
                  )}
                </div>
                {o.descripcion && <p className={`mt-2 text-sm leading-snug ${o.levantada ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{o.descripcion}</p>}
                <p className="mt-1 text-xs text-slate-400">{fmtF(o.fecha)}{o.creado_por && ` · ${o.creado_por}`}</p>
              </div>
              {o.fotos?.length > 0 && (
                <div className={`grid gap-0.5 ${o.fotos.length === 1 ? 'grid-cols-1' : o.fotos.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                  {o.fotos.map(u => (
                    <a key={u} href={u} target="_blank" rel="noreferrer">
                      <img src={u} alt="" loading="lazy" className={`w-full object-cover ${o.fotos.length === 1 ? 'aspect-video' : 'aspect-square'}`} />
                    </a>
                  ))}
                </div>
              )}
              {!o.fotos?.length && <div className="pb-1" />}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ── Buscador de almacén: código o descripción → ubicación grande ──
export function BuscarAlmacen({ editar = false, inicial = '' }) {
  const [q, setQ] = useState(inicial)
  const { data = [], isFetching, error } = useBuscarRepuesto(q)
  // primero lo que está en almacén, luego el catálogo
  const lista = [...data].sort((a, b) => (b.en_almacen ? 1 : 0) - (a.en_almacen ? 1 : 0))
  const { data: urls = {} } = useImagenesRepuestos(lista.map(r => r.imagen))
  const [foto, setFoto] = useState(null)
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="search" autoFocus value={q} onChange={ev => setQ(ev.target.value)}
          placeholder="Código o descripción (ej. faro, 22935409)" className={`${inputCls} pl-12 text-lg`} />
      </div>
      {q.trim().length < 2 && <p className="py-8 text-center text-slate-500">Escribe al menos 2 letras o números.</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">No se pudo buscar: {error.message}</p>}
      {isFetching && <p className="text-center text-sm text-slate-500">Buscando…</p>}
      {q.trim().length >= 2 && !isFetching && !lista.length && <p className="py-8 text-center text-slate-500">No se encontró “{q}”.</p>}
      <ul className="flex flex-col gap-3">
        {lista.map(r => <TarjetaRepuesto key={`${r.franquicia}|${r.codigo}`} r={r} url={urls[r.imagen]} onVer={setFoto} editar={editar} />)}
      </ul>
      {foto && (
        <button type="button" onClick={() => setFoto(null)} aria-label="Cerrar foto"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <img src={foto} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        </button>
      )}
    </div>
  )
}

// Tarjeta del buscador: foto y ubicación se guardan directo en el almacén (repuestos_gds)
function TarjetaRepuesto({ r, url, onVer, editar }) {
  const subir = useSubirImagenCritico(), guardar = useGuardarUbicaciones()
  const [editUb, setEditUb] = useState(false)
  const [ub, setUb] = useState('')
  const [err, setErr] = useState('')
  const stock = r.stock_gds ?? 0
  const alFoto = async (files) => {
    const file = files?.[0]
    if (!file) return
    setErr('')
    try { await subir.mutateAsync({ part_number: r.codigo_norm, gds: { franquicia: r.franquicia, codigo: r.codigo }, file }) }
    catch (e) { setErr('No se pudo subir la foto: ' + e.message) }
  }
  const guardarUb = () => {
    const ubicacion = ub.trim().toUpperCase()
    if (!ubicacion) return
    setErr('')
    guardar.mutate([{ codigo_norm: r.codigo_norm, ubicacion }], {
      onSuccess: () => setEditUb(false),
      onError: e => setErr('No se pudo guardar la ubicación: ' + e.message),
    })
  }
  return (
    <li className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex gap-3 p-3">
        {url
          ? <button type="button" onClick={() => onVer(url)} aria-label={`Ver foto de ${r.descripcion}`} className="shrink-0">
              <img src={url} alt="" loading="lazy" className="h-24 w-24 rounded-xl border border-slate-200 object-cover" />
            </button>
          : <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <Camera size={22} /><span className="mt-1 text-[11px]">Sin foto</span>
            </div>}
        <div className="min-w-0 flex-1">
          <p className="break-all font-mono text-base font-bold text-slate-900">{r.codigo}</p>
          <p className="line-clamp-2 text-sm text-slate-700">{r.descripcion || '—'}</p>
          <p className={`mt-1 text-sm font-bold tabular-nums ${stock > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
            Stock: {num(stock)}{!r.en_almacen && <span className="ml-2 font-normal text-slate-400">(no está en almacén)</span>}
          </p>
        </div>
      </div>
      {editar && <div className="px-3 pb-3">
        <p className="mb-1 text-xs font-semibold text-slate-500">{url ? 'Cambiar foto' : 'Agregar foto'}</p>
        <Botonesfoto subiendo={subir.isPending} onFiles={alFoto} />
      </div>}
      {editUb ? (
        <div className="flex gap-2 bg-slate-100 p-3">
          <input autoFocus value={ub} onChange={e => setUb(e.target.value)} onKeyDown={e => e.key === 'Enter' && guardarUb()}
            placeholder="Ej. A-3-2" aria-label={`Ubicación de ${r.codigo}`} className={`${inputCls} flex-1 uppercase`} />
          <button type="button" onClick={guardarUb} disabled={guardar.isPending || !ub.trim()}
            className="min-h-12 rounded-xl bg-blue-700 px-4 font-bold text-white disabled:opacity-50">{guardar.isPending ? '…' : 'Guardar'}</button>
          <button type="button" onClick={() => setEditUb(false)} aria-label="Cancelar" className="min-h-12 rounded-xl px-2 text-slate-500"><X size={22} /></button>
        </div>
      ) : (
        <button type="button" disabled={!editar} onClick={() => { setUb(r.ubicacion || ''); setEditUb(true) }}
          className={`relative block w-full px-4 py-3 text-center ${r.ubicacion ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-500'}`}>
          {editar && <Pencil size={18} className="absolute right-4 top-3 opacity-70" />}
          <span className="block text-[11px] font-semibold uppercase tracking-widest opacity-80">Ubicación</span>
          <span className={`block ${r.ubicacion ? 'text-3xl font-extrabold tracking-wide' : 'text-base font-semibold'}`}>{r.ubicacion || (editar ? 'Sin ubicación · tocar para escribir' : 'Sin ubicación')}</span>
        </button>
      )}
      {err && <p className="bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
    </li>
  )
}

// ── Vista de estado de todos los equipos ─────────────────────
function VistaEquipos({ equipos, reg, neu, pmCounts, pmBase }) {
  const [q, setQ] = useState('')
  const DOT  = { rojo: 'bg-red-500', ambar: 'bg-amber-400', verde: 'bg-emerald-500', gris: 'bg-slate-300' }
  const PILL = {
    rojo:  'bg-red-50 text-red-700 border border-red-200',
    ambar: 'bg-amber-50 text-amber-700 border border-amber-200',
    verde: 'bg-emerald-50 text-emerald-700 border border-emerald-100',
    gris:  'bg-slate-100 text-slate-500',
  }
  // Solo visual: fecha en que vence (último + intervalo) y cuánto falta; el color sigue la lógica de siempre
  const hoy0 = new Date(); hoy0.setHours(12, 0, 0, 0)
  const faltan = (d) => { const n = Math.round((d - hoy0) / 86400000); return n < 0 ? `vencido hace ${-n} d` : n === 0 ? 'vence hoy' : `faltan ${n} d` }
  const stInterval = (ultimos, id, intervalo) => {
    const u = ultimos[id]
    if (!u) return { c: 'gris', t: 'Sin registro' }
    const est = estadoIntervalo(diasDesde(u.fecha), intervalo)
    const v = new Date(String(u.fecha).length === 10 ? u.fecha + 'T12:00:00' : u.fecha); v.setHours(12, 0, 0, 0); v.setDate(v.getDate() + intervalo)
    return { c: { vencido: 'rojo', proximo: 'ambar', ok: 'verde' }[est] ?? 'gris', t: `Vence ${fmtF(v.toISOString())}`, f: faltan(v) }
  }
  const stPm = (e) => {
    if (e.horas_uso == null) return { c: 'gris', t: 'Sin horómetro' }
    const done = e.ultimo_pm_num ?? pmCounts[e.id] ?? 0
    const { horasRest, tipo } = calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, done, e.linea, e.codigo)
    const d = new Date((e.fecha_horometro ? String(e.fecha_horometro).slice(0, 10) : hoy0.toLocaleDateString('sv')) + 'T12:00:00')
    d.setDate(d.getDate() + Math.ceil(Math.max(0, horasRest) / horasDia(e.linea).prom))
    const fecha = d < hoy0 ? 'hoy' : fmtF(d.toISOString())
    const t = `${tipo} ~${fecha}`
    if (horasRest <= 0)   return { c: 'rojo',  t, f: `pasado ${num(-horasRest)} h` }
    return { c: horasRest <= 150 ? 'ambar' : 'verde', t, f: `faltan ${num(horasRest)} h` }
  }
  const stNeu = (e) => {
    const r = neu.find(x => x.equipo_id === e.id)
    const m = r && minRowNeu(r)
    if (m == null) return { c: 'gris', t: '—' }
    return { c: { retiro: 'rojo', alerta: 'ambar', ok: 'verde' }[cocadaStatus(m)] ?? 'gris', t: `${m}mm` }
  }
  const RANGO = { rojo: 0, ambar: 1, verde: 2, gris: 3 }
  const score = (e) => {
    const ss = [
      stInterval(reg.co.ultimos, e.id, MONOXIDO_INTERVALO),
      stInterval(reg.rt.ultimos, e.id, RT_INTERVALO),
      ...(e.linea !== 'amarilla' ? [stInterval(reg.frenos.ultimos, e.id, FRENOS_INTERVALO)] : []),
      stPm(e), stNeu(e),
    ]
    return Math.min(...ss.map(s => RANGO[s.c]))
  }
  const term = q.trim().toLowerCase()
  const lista = equipos
    .filter(e => !term || e.codigo?.toLowerCase().includes(term) || e.tipo?.toLowerCase().includes(term) || e.nombre?.toLowerCase().includes(term))
    .sort((a, b) => score(a) - score(b))
  const BORDE = { 0: 'border-l-red-500', 1: 'border-l-amber-400', 2: 'border-l-emerald-400', 3: 'border-l-slate-200' }
  const Caja = ({ label, s }) => (
    <div className={`rounded-lg px-2.5 py-1.5 ${PILL[s.c]}`}>
      <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide opacity-80"><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[s.c]}`} />{label}</p>
      <p className="text-sm font-bold tabular-nums leading-tight">{s.t}</p>
      {s.f && <p className="text-xs tabular-nums">{s.f}</p>}
    </div>
  )
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="search" value={q} onChange={ev => setQ(ev.target.value)} placeholder="Buscar equipo…" className={`${inputCls} pl-11`} />
      </div>
      <ul className="flex flex-col gap-2">
        {lista.map(e => {
          const sc = score(e)
          return (
            <li key={e.id} className={`rounded-xl border border-slate-200 bg-white px-4 py-3 border-l-4 ${BORDE[sc] ?? BORDE[3]}`}>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="text-base font-bold text-slate-900">{e.codigo}</span>
                <span className="text-sm text-slate-500">{e.tipo || e.nombre}</span>
                {e.horas_uso != null && <span className="ml-auto text-xs tabular-nums text-slate-400">{num(e.horas_uso)} h</span>}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Caja label="Preventivo" s={stPm(e)} />
                <Caja label="Monóxido CO" s={stInterval(reg.co.ultimos, e.id, MONOXIDO_INTERVALO)} />
                <Caja label="Revisión técnica" s={stInterval(reg.rt.ultimos, e.id, RT_INTERVALO)} />
                {e.linea !== 'amarilla' && <Caja label="Frenos" s={stInterval(reg.frenos.ultimos, e.id, FRENOS_INTERVALO)} />}
                <Caja label="Neumáticos" s={stNeu(e)} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function HerramientasLista() {
  const { data = [], isLoading } = useHerramientas()
  const resolver = useResolverHerramienta()
  if (isLoading || !data.length) return null
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-700">Reportadas y sin arreglar ({data.length})</h2>
      <ul className="flex flex-col gap-2">
        {data.map(h => (
          <li key={h.id} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900">{h.herramienta}</p>
                {h.descripcion && <p className="text-sm text-slate-700">{h.descripcion}</p>}
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{fmtF(h.fecha)}{h.creado_por && ` · ${h.creado_por}`}</p>
              </div>
              <button disabled={resolver.isPending} onClick={() => window.confirm(`¿"${h.herramienta}" ya se arregló o se cambió?`) && resolver.mutate(h.id)}
                className="shrink-0 rounded-lg border border-emerald-600 px-3 py-2 text-sm font-semibold text-emerald-700 active:bg-emerald-50">Ya está</button>
            </div>
            {h.fotos?.length > 0 && (
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {h.fotos.map(u => <img key={u} src={u} alt="" loading="lazy" className="aspect-square rounded-md border border-slate-200 object-cover" />)}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

// ── Página ───────────────────────────────────────────────────
export default function Campo({ perfil }) {
  const ops = perfil === 'operaciones'
  const [params, setParams] = useSearchParams()
  const pm_ = params.get('m')
  // almacén solo entra a ver preventivos (desde su propio link)
  const modo = MODOS[pm_] && (perfil === 'almacen' ? pm_ === 'pm' : ops ? OPS.includes(pm_) || pm_ === 'ficha' : !MODOS[pm_].soloOps) ? pm_ : null
  const equipoId = params.get('e')
  const [q, setQ] = useState('')
  const [ok, setOk] = useState('')
  const [nombre, setNombre] = useState(leerNombre)

  const { equipos, pmCounts, pmBase, pmFechas, pmHechos, isLoading, error } = usePlanPM()
  const ultEngr = useMemo(() => ultimosEngrases(pmHechos, equipos), [pmHechos, equipos])
  const engrDe = (e) => estadoEngrase(e, equipos, ultEngr[e.id])
  const reg = { co: useMonoxido(), rt: useRevisionesTecnicas(), frenos: useFrenosData() }
  const { data: neu = [] } = useNeuCocada()
  const INTERVALOS = { co: MONOXIDO_INTERVALO, rt: RT_INTERVALO, frenos: FRENOS_INTERVALO }

  const pmDone = (e) => e.ultimo_pm_num ?? pmCounts[e.id] ?? 0
  const equipo = equipos.find(e => String(e.id) === equipoId)

  // Navegar con historial: el botón "atrás" del celular vuelve un paso
  const ir = (m, e, b) => { setOk(''); setParams(Object.fromEntries(Object.entries({ m, e, b }).filter(([, v]) => v != null))) }
  const buscado = params.get('b') ?? ''
  const [cambiarNombre, setCambiarNombre] = useState(false)
  const atras = () => window.history.length > 1 ? window.history.back() : ir(equipoId ? modo : null)
  const onOk = (msg) => { setQ(''); setParams({ m: modo }, { replace: true }); setOk(`${equipo.codigo}: ${msg}`) }

  // Dato rápido de cada equipo según la sección
  const info = (e) => {
    if (modo === 'horometro') return { t: `${num(e.horas_uso)} h · ${fmtF(e.fecha_horometro)}`, c: 'gris' }
    if (modo === 'pm' || modo === 'ot') {
      if (e.horas_uso == null) return { t: 'Sin horómetro', c: 'gris' }
      const { horasRest, nextNum, tipo } = calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, pmDone(e), e.linea, e.codigo)
      const t = `PM#${pmVis(nextNum, pmBase[e.id])} ${tipo} · ${horasRest <= 0 ? `vencido ${num(-horasRest)} h` : `faltan ${num(horasRest)} h`}`
      return { t, c: horasRest < 30 ? 'rojo' : horasRest <= 150 ? 'ambar' : 'verde' }
    }
    if (modo === 'engrase') {
      const s = engrDe(e)
      return s.real ? { t: `Último hace ${s.hace} d · ${txtEngr(s)}`, c: s.dias < 0 ? 'rojo' : s.dias === 0 ? 'ambar' : 'verde' } : { t: `(Proyectado) ${txtEngr(s)}`, c: 'gris' }
    }
    if (modo === 'neumaticos') {
      const r = neu.find(x => x.equipo_id === e.id)
      const m = r && minRowNeu(r)
      if (m == null) return { t: 'Sin medición', c: 'gris' }
      return { t: `Mín ${m} mm · ${fmtF(r.fecha)}`, c: { retiro: 'rojo', alerta: 'ambar', ok: 'verde' }[cocadaStatus(m)] ?? 'gris' }
    }
    if (modo === 'historico' || modo === 'ficha' || MODOS[modo].area) return { t: e.nombre || '—', c: 'gris' }
    const u = reg[modo].ultimos[e.id]
    const est = estadoIntervalo(diasDesde(u?.fecha), INTERVALOS[modo])
    return {
      t: u ? `Vence ${new Date(new Date(u.fecha).getTime() + INTERVALOS[modo] * 86400000).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })} · ${{ vencido: 'VENCIDO', proximo: 'por vencer', ok: 'al día' }[est]}` : 'Sin registro',
      c: { vencido: 'rojo', proximo: 'ambar', ok: 'verde' }[est] ?? 'gris',
    }
  }

  const term = q.trim().toLowerCase()
  const inop = (e) => e.estado && e.estado !== 'operativo' && e.estado !== 'stand_by'
  const lista = equipos.filter(e => {
    if (e.estado === 'fuera_servicio') return false       // en taller / no operativo siguen visibles
    if (modo === 'frenos' && e.linea === 'amarilla') return false // frenos: solo línea blanca
    return !term || e.codigo?.toLowerCase().includes(term) || e.nombre?.toLowerCase().includes(term) || e.tipo?.toLowerCase().includes(term)
  })
  const resta = (e) => e.horas_uso == null ? Infinity : calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, pmDone(e), e.linea).horasRest
  // lo más urgente arriba: vencido → por vencer → al día → sin datos (en PM, además por horas que faltan)
  const RANGO = { rojo: 0, ambar: 1, verde: 2, gris: 3 }
  if (modo && !MODOS[modo].sinEquipo) lista.sort((a, b) => (RANGO[info(a).c] - RANGO[info(b).c]) || (modo === 'pm' ? resta(a) - resta(b) : 0))

  const M = modo && MODOS[modo]
  const titulo = equipo ? equipo.codigo : M ? M.label : ops ? 'ARC Operaciones' : 'Mantenimiento Taller'

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className={`sticky top-0 z-10 flex min-h-14 items-center gap-2 px-2 text-white ${M ? M.color : 'bg-slate-950'}`}>
        {modo ? (
          <button onClick={atras} aria-label="Volver" className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/20"><ChevronLeft size={26} /></button>
        ) : <span className="w-3" />}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold">{titulo}</h1>
          {equipo && <p className="truncate text-xs text-white/80">{M.label} · {equipo.tipo || equipo.nombre}{inop(equipo) && <span className={`ml-2 rounded-full px-2 py-0.5 font-bold text-white ${equipo.estado === 'en_mantenimiento' ? 'bg-amber-500' : 'bg-red-600'}`}>{equipo.estado === 'en_mantenimiento' ? 'EN TALLER' : 'INOPERATIVO'}</span>}</p>}
        </div>
      </header>

      <main className="mx-auto w-full max-w-md px-4 pb-8 pt-4">
        {ok && (
          <div role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-white">
            <CheckCircle2 size={22} className="shrink-0" /><span className="font-semibold">{ok}</span>
          </div>
        )}
        {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Sin conexión con la base de datos: {error.message}</p>}

        {/* Inicio: secciones */}
        {!modo && (
          <div className="flex flex-col gap-4">
            {ops ? (
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input type="search" value={q} onChange={ev => setQ(ev.target.value)} placeholder="Buscar tu equipo (ej. 027)" aria-label="Buscar equipo" className={`${inputCls} pl-12`} />
                </div>
                {term && lista.slice(0, 8).map(e => (
                  <button key={e.id} onClick={() => { setQ(''); ir('ficha', e.id) }}
                    className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-left active:bg-slate-100">
                    <span className="font-bold text-slate-900">{e.codigo}</span><span className="truncate text-slate-500">{e.tipo || e.nombre}</span>
                    <ChevronRight size={20} className="ml-auto shrink-0 text-slate-400" />
                  </button>
                ))}
                {term && !lista.length && <p className="py-3 text-center text-slate-500">No hay equipos con “{q}”.</p>}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input type="search" value={q} onChange={ev => setQ(ev.target.value)} placeholder="Buscar: equipo, falla, repuesto, sección…" aria-label="Buscador global" className={`${inputCls} pl-12`} />
                </div>
                {term ? <BuscadorGlobal q={q} equipos={lista} ir={ir} limpiar={() => setQ('')} /> : (
                  cambiarNombre ? (
                    <input autoFocus value={nombre} onChange={ev => { setNombre(ev.target.value); guardarNombre(ev.target.value) }}
                      onBlur={() => setCambiarNombre(false)} className={inputCls} placeholder="Tu nombre (queda en cada registro)" />
                  ) : (
                    <button onClick={() => setCambiarNombre(true)} className="self-start text-sm text-slate-500">
                      Registras como: <b className="text-slate-700">{nombre || 'sin nombre'}</b> · <span className="text-emerald-700 underline">cambiar</span>
                    </button>
                  )
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              {Object.entries(MODOS).filter(([k, m]) => ops ? OPS.includes(k) : !m.oculto && !m.soloOps).map(([k, m]) => (
                <button key={k} onClick={() => ir(k)}
                  style={m.parpadea ? { animation: 'relevo-brillo 1.4s ease-in-out infinite' } : m.brilla ? { animation: 'obs-brillo 1.4s ease-in-out infinite' } : m.vivo ? { animation: 'vivo-brillo 1.6s ease-in-out infinite' } : undefined}
                  className={`${m.parpadea || m.brilla || m.vivo ? 'relevo-parpadeo ' : ''}${m.vivo ? 'col-span-2 py-5 ' : 'aspect-[4/3] '}flex flex-col items-center justify-center gap-2 rounded-2xl ${m.color} p-3 text-white shadow-sm active:scale-[0.97] transition-transform`}>
                  <m.icon size={34} />
                  <span className="text-center text-base font-bold leading-tight">{m.label}</span>
                </button>
              ))}
            </div>
            {!ops && (
              <Link to="/almacen-movil" className="mx-auto mt-2 inline-flex min-h-11 items-center gap-1.5 px-3 text-sm text-slate-400 active:text-slate-600">
                <PackageSearch size={16} aria-hidden />Ir a almacén<ChevronRight size={16} aria-hidden />
              </Link>
            )}
          </div>
        )}

        {/* Elegir equipo */}
        {modo === 'vivo' && <OperativosEnVivo puedeMarcar={!ops} />}
        {modo === 'relevos' && (ops ? <RelevosLista soloVer /> : <><RelevosLista /><FormObs modo={modo} equipos={equipos} nombre={nombre} onOk={(m) => { setOk(m) }} /></>)}
        {modo === 'repuestos' && <Repuestos />}
        {modo === 'herramientas' && <><FormObs modo={modo} nombre={nombre} onOk={setOk} /><HerramientasLista /></>}
        {modo === 'galeria' && <GaleriaObs fuera={new Set(equipos.filter(inop).map(e => e.id))} incluir={o => ops || o.area !== 'operaciones'} />}
        {modo === 'obs_operadores' && <GaleriaObs fuera={new Set(equipos.filter(inop).map(e => e.id))} incluir={o => o.area === 'operaciones'} />}
        {modo === 'almacen' && <BuscarAlmacen inicial={buscado} />}
        {modo === 'historico' && <HistoricoGlobal inicial={buscado} />}
        {modo === 'equipos' && <VistaEquipos equipos={equipos.filter(e => e.estado !== 'fuera_servicio')} reg={reg} neu={neu} pmCounts={pmCounts} pmBase={pmBase} />}

        {modo && !equipo && !M.sinEquipo && (
          <div className="flex flex-col gap-3">
            <div className="relative">
              <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="search" value={q} onChange={ev => setQ(ev.target.value)} placeholder="Buscar equipo (ej. 012)" className={`${inputCls} pl-12`} />
            </div>
            {isLoading && <p className="py-10 text-center text-slate-500">Cargando equipos…</p>}
            {!isLoading && lista.length === 0 && <p className="py-10 text-center text-slate-500">No hay equipos con “{q}”.</p>}
            <ul className="flex flex-col gap-2">
              {lista.map(e => {
                const i = info(e)
                return (
                  <li key={e.id}>
                    <button onClick={() => ir(modo, e.id)}
                      className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 text-left active:bg-slate-100">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900">{e.codigo} <span className="font-normal text-slate-500">· {e.tipo || e.nombre}</span>
                          {inop(e) && <span className={`ml-2 rounded-full px-2 py-0.5 align-middle text-[11px] font-bold text-white ${e.estado === 'en_mantenimiento' ? 'bg-amber-500' : 'bg-red-600'}`}>{e.estado === 'en_mantenimiento' ? 'EN TALLER' : 'INOPERATIVO'}</span>}</p>
                        <p className={`truncate text-sm font-medium tabular-nums ${TONO[i.c]}`}>{i.t}</p>
                      </div>
                      <ChevronRight size={20} className="shrink-0 text-slate-400" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {/* Formulario */}
        {modo && equipo && !M.sinEquipo && (
          modo === 'neumaticos' ? <FormNeu key={equipo.id} e={equipo} last={neu.find(x => x.equipo_id === equipo.id)} onOk={onOk} />

          : modo === 'ficha' ? <FichaEquipo e={equipo} reg={reg} neu={neu} pmDone={pmDone(equipo)} base={pmBase[equipo.id]} fechas={pmFechas[equipo.id]} soloVer={ops} />
          : modo === 'horometro' ? <FormHorometro e={equipo} onOk={onOk} />
          : modo === 'pm' ? <VistaPM e={equipo} pmDone={pmDone(equipo)} base={pmBase[equipo.id]} fechas={pmFechas[equipo.id]} soloVer={ops || perfil === 'almacen'} />
          : modo === 'ot' ? <FormOT e={equipo} nombre={nombre} onOk={onOk} />
          : modo === 'engrase' ? <FormEngrase key={equipo.id} e={equipo} s={engrDe(equipo)} nombre={nombre} onOk={onOk} />
          : MODOS[modo].area ? <FormObs modo={modo} e={equipo} nombre={nombre} onOk={onOk} />
          : <><VistaRegistro modo={modo} e={equipo} u={reg[modo].ultimos[equipo.id]} />{!ops && <FormRegistro modo={modo} e={equipo} nombre={nombre} onOk={onOk} />}</>
        )}
      </main>
    </div>
  )
}
