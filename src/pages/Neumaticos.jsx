import { useEffect, useState, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'

const Visor3D = lazy(() => import('../components/neumaticos/Visor3D'))
import { AlertTriangle, CheckCircle2, XCircle, Plus, Truck, ShoppingCart, Clock, Zap, TrendingDown, Gauge, Pencil, Trash2 } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Input'
import { SURFACE, KpiCard, EmptyState } from '../components/ui/Card'
import { useEquiposSelect } from '../hooks/useOrdenes'
import { desgastePeriodo } from '../lib/desgaste'
import { pedidoLlanta } from '../lib/pedidos'
import { TIPOS_LLANTA } from '../lib/repuestos'
import { costear } from '../lib/costos'
import { usePrecios } from '../hooks/usePrecios'
import { Costo, PreciosFaltantes } from '../components/costos/PreciosFaltantes'
import { cuentaLlantas, gastoLlanta, proyectarLlantas, ENTREGA } from '../lib/pedirLlantas'
import { horasDia } from '../hooks/useMantenimiento'
import { useSolpedsAsignadas } from '../components/control/PedidosAlmacen'
import { useNeuCocada, useNeuSimulado, useNeuHistorial, useRegistrarCocada, useEditarMedicionNeu, useEliminarMedicionNeu, rendimientoPos, cocadaStatus, minCocada, cocadaNueva, useNeuStock, useEditarNeuStock, NEU_PARAMS } from '../hooks/useNeumaticos'

const POSICIONES = [
  { num: 1,  keyE: 'p1e',  keyI: 'p1i',  label: 'P1',  desc: 'Del. Chofer' },
  { num: 2,  keyE: 'p2e',  keyI: 'p2i',  label: 'P2',  desc: 'Del. Copiloto' },
  { num: 3,  keyE: 'p3e',  keyI: 'p3i',  label: 'P3',  desc: 'E2 Chofer Ext' },
  { num: 4,  keyE: 'p4e',  keyI: 'p4i',  label: 'P4',  desc: 'E2 Chofer Int' },
  { num: 5,  keyE: 'p5e',  keyI: 'p5i',  label: 'P5',  desc: 'E2 Copiloto Int' },
  { num: 6,  keyE: 'p6e',  keyI: 'p6i',  label: 'P6',  desc: 'E2 Copiloto Ext' },
  { num: 7,  keyE: 'p7e',  keyI: 'p7i',  label: 'P7',  desc: 'E3 Chofer Ext' },
  { num: 8,  keyE: 'p8e',  keyI: 'p8i',  label: 'P8',  desc: 'E3 Chofer Int' },
  { num: 9,  keyE: 'p9e',  keyI: 'p9i',  label: 'P9',  desc: 'E3 Copiloto Int' },
  { num: 10, keyE: 'p10e', keyI: 'p10i', label: 'P10', desc: 'E3 Copiloto Ext' },
]

// Equipos de llanta simple: usan P1..Pn de a dos por eje (izq, der)
const N_NEU = { motoniveladora: 6, minicargador: 4 }
const posDe = (tipo) => {
  const n = N_NEU[tipo?.toLowerCase().replace(/\s/g, '')]
  if (!n) return POSICIONES
  return POSICIONES.slice(0, n).map((p, k) => ({ ...p, desc: `${k < 2 ? 'Del.' : n === 4 ? 'Post.' : `E${Math.floor(k / 2) + 1}`} ${k % 2 ? 'Der' : 'Izq'}` }))
}

function statusCls(mm) {
  const s = cocadaStatus(mm)
  if (s === 'retiro') return { bg: 'bg-red-100 border-red-300 text-red-700', icon: <XCircle size={10} /> }
  if (s === 'alerta') return { bg: 'bg-amber-100 border-amber-300 text-amber-700', icon: <AlertTriangle size={10} /> }
  if (s === 'ok') return { bg: 'bg-emerald-50 border-emerald-200 text-emerald-700', icon: <CheckCircle2 size={10} /> }
  return { bg: 'bg-slate-100 border-slate-200 text-slate-500', icon: null }
}

// Barra de progreso de cocada (0 a la cocada de nuevo de esa posición)
function CocadaBar({ mm, nuevo }) {
  if (mm == null) return <div className="h-1.5 bg-slate-100 rounded-full" />
  const pct = Math.max(0, Math.min(100, (mm / nuevo) * 100))
  const color = mm <= NEU_PARAMS.retiro ? 'bg-red-500'
    : mm <= NEU_PARAMS.alerta ? 'bg-amber-500'
    : 'bg-emerald-500'
  return (
    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
      <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

// Stock de neumáticos nuevos; se ajusta a mano con − / +
function StockNeu() {
  const { data, error } = useNeuStock()
  const editar = useEditarNeuStock()
  if (error) return <p className="mb-4 text-xs text-amber-700">Stock de nuevos: falta ejecutar supabase/add_neu_stock.sql ({error.message})</p>
  const cambiar = (tipo, n) => editar.mutate({ tipo, cantidad: Math.max(0, n) }, { onError: (e) => alert(e.message) })
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3 mb-5">
      {[['delantero', 'Delanteros nuevos', 'Pos. 1 y 2 · cocada de nuevo 23–25 mm'], ['posterior', 'Posteriores nuevos', 'Cocada de nuevo 33–36 mm'],
        ['motoniveladora', 'Motoniveladora nuevos', 'Usa 6'], ['minicargador', 'Minicargador nuevos', 'Usa 4']].map(([tipo, titulo, sub]) => {
        const n = data?.[tipo]?.cantidad, almacen = data?.[tipo]?.almacen
        return (
          <div key={tipo} className={`${SURFACE} flex items-center gap-3 px-4 py-3`}>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{titulo}</div>
              <div className="text-[11px] text-slate-500">{sub}{almacen && ' · sale del almacén'}</div>
            </div>
            {!almacen && <button type="button" onClick={() => cambiar(tipo, n - 1)} disabled={n == null || n <= 0 || editar.isPending} aria-label={`Restar un ${tipo}`}
              className="w-10 h-10 rounded-lg border border-slate-200 text-lg font-bold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-40">−</button>}
            <span className={`w-12 text-center text-2xl font-bold tabular-nums ${n === 0 ? 'text-red-600' : 'text-slate-900'}`}>{n ?? '—'}</span>
            {!almacen && <button type="button" onClick={() => cambiar(tipo, n + 1)} disabled={n == null || editar.isPending} aria-label={`Sumar un ${tipo}`}
              className="w-10 h-10 rounded-lg border border-slate-200 text-lg font-bold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-40">+</button>}
          </div>
        )
      })}
    </div>
  )
}

// Rueda individual — muestra el mínimo entre E e I
function Rueda({ pos, row }) {
  const mm = minCocada(row[pos.keyE], row[pos.keyI])
  const { bg, icon } = statusCls(mm)
  return (
    <div className={`flex flex-col items-center p-2 rounded-lg border ${bg} min-w-[52px]`}>
      <div className="text-[11px] font-bold mb-0.5">{pos.label}</div>
      <div className="text-xs font-mono font-bold tabular-nums">{mm != null ? `${mm}` : '—'}</div>
      {mm != null && <div className="text-[10px]">mm</div>}
      {row.sim && <div className="text-[10px] whitespace-nowrap">med. {minCocada(row.sim.real[pos.keyE], row.sim.real[pos.keyI]) ?? '—'}</div>}
      <div className="mt-1">{icon}</div>
      <div className="w-full mt-1"><CocadaBar mm={mm} nuevo={cocadaNueva(pos.label)} /></div>
    </div>
  )
}

// ── Componente de detalle gráfico (vista superior volquete) ────────────────

function TireCell({ mm, label }) {
  const { bg } = statusCls(mm)
  return (
    <div className={`flex flex-col items-center px-2 py-2 rounded border ${bg} w-14`}>
      <div className="text-[11px] font-semibold">{label}</div>
      <div className="text-base font-mono font-bold leading-none mt-0.5">{mm != null ? mm : '—'}</div>
      {mm != null && <div className="text-[10px] leading-none mt-1">mm</div>}
    </div>
  )
}

function TruckLayout({ row }) {
  const e = num => row[`p${num}e`] ?? null
  const i = num => row[`p${num}i`] ?? null

  // Eje delantero: P1 (izq) y P2 (der) — llanta simple, mostramos I y E
  const FrontTire = ({ num }) => (
    <div className="flex flex-col items-center gap-1">
      <div className="text-[11px] font-bold text-slate-600">P{num}</div>
      <div className="flex gap-0.5">
        <TireCell mm={i(num)} label="I" />
        <TireCell mm={e(num)} label="E" />
      </div>
    </div>
  )

  // Eje trasero: cada llanta vista de frente → [I][E] (interior izq, exterior der)
  const DualTire = ({ num }) => (
    <div className="flex flex-col items-center gap-1">
      <div className="text-[11px] font-bold text-slate-600">P{num}</div>
      <div className="flex gap-0.5">
        <TireCell mm={i(num)} label="I" /><TireCell mm={e(num)} label="E" />
      </div>
    </div>
  )

  const leyenda = (
    <div className="flex gap-3 pt-1 border-t border-slate-200 justify-center">
      <span className="text-[11px] text-slate-500">I = Interior · E = Exterior</span>
      <span className="text-[11px] text-red-500">■ Retiro &lt;{NEU_PARAMS.retiro}mm</span>
      <span className="text-[11px] text-amber-500">■ Alerta &lt;{NEU_PARAMS.alerta}mm</span>
      <span className="text-[11px] text-emerald-600">■ OK</span>
    </div>
  )

  // Motoniveladora / minicargador: una llanta por lado en cada eje
  const pos = posDe(row.equipo?.tipo)
  if (pos.length < 10) {
    const ejes = []
    for (let k = 0; k < pos.length; k += 2) ejes.push([pos[k].num, pos[k + 1].num])
    return (
      <div className="bg-slate-50 rounded-xl p-4 space-y-2">
        {ejes.map(([izq, der], idx) => (
          <div key={izq} className="space-y-2">
            {idx === 1 && (
              <div className="bg-slate-200 rounded-lg h-8 flex items-center justify-center">
                <span className="text-xs text-slate-500 font-semibold tracking-wider uppercase">{row.equipo?.tipo}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <FrontTire num={izq} />
              <div className="flex-1 flex flex-col items-center mx-3">
                <span className="text-[11px] text-slate-500 font-medium tracking-wide uppercase">
                  {idx === 0 ? 'Eje delantero' : ejes.length === 2 ? 'Eje posterior' : `Eje ${idx + 1}`}
                </span>
                <div className="w-full h-px bg-slate-300 mt-1" />
              </div>
              <FrontTire num={der} />
            </div>
          </div>
        ))}
        {leyenda}
      </div>
    )
  }

  // Tándem 6×4: por eje [chofer ext, chofer int, copiloto int, copiloto ext]
  const rearAxles = [[3,4,5,6],[7,8,9,10]]

  return (
    <div className="bg-slate-50 rounded-xl p-4 space-y-2">
      {/* Eje delantero */}
      <div className="flex items-center justify-between">
        <FrontTire num={1} />
        <div className="flex-1 flex flex-col items-center mx-3">
          <span className="text-[11px] text-slate-500 font-medium tracking-wide uppercase">Eje delantero</span>
          <div className="w-full h-px bg-slate-300 mt-1" />
        </div>
        <FrontTire num={2} />
      </div>

      {/* Carrocería */}
      <div className="bg-slate-200 rounded-lg h-8 flex items-center justify-center gap-2">
        <Truck size={14} className="text-slate-500" />
        <span className="text-xs text-slate-500 font-semibold tracking-wider">VOLQUETE</span>
      </div>

      {/* Ejes traseros */}
      {rearAxles.map(([lo, li, ri, ro], idx) => (
        <div key={idx} className="flex items-center justify-between">
          <div className="flex gap-2"><DualTire num={lo} side="left" /><DualTire num={li} side="left" /></div>
          <div className="flex-1 flex flex-col items-center mx-3">
            <span className="text-[10px] text-slate-500 uppercase tracking-wide">Eje {idx + 2}</span>
            <div className="w-full h-px bg-slate-300 mt-1" />
          </div>
          <div className="flex gap-2"><DualTire num={ri} side="right" /><DualTire num={ro} side="right" /></div>
        </div>
      ))}

      {leyenda}
    </div>
  )
}

// Resumen por equipo
const fechaLima = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
const horasTxt = (h) => Math.round(h).toLocaleString('es-PE')

function EquipoNeu({ row, onSelect, simulado }) {
  const pos = posDe(row.equipo?.tipo)
  const mins = pos.map(p => minCocada(row[p.keyE], row[p.keyI]))
  const retiro = mins.filter(v => v != null && v <= NEU_PARAMS.retiro).length
  const alerta = mins.filter(v => v != null && v > NEU_PARAMS.retiro && v <= NEU_PARAMS.alerta).length
  const finiteVals = mins.filter(v => v != null)
  const minVal = finiteVals.length > 0 ? Math.min(...finiteVals) : null
  const fechaStr = row.fecha ? new Date(row.fecha+'T00:00:00').toLocaleDateString('es-PE',{day:'2-digit',month:'2-digit',year:'numeric'}) : '—'
  // Solo cálculo en pantalla: no guarda medición
  const [calcFecha, setCalcFecha] = useState(row.equipo?.fecha_horometro?.slice(0, 10) || new Date().toISOString().slice(0, 10))
  const [calcHoro, setCalcHoro] = useState(row.equipo?.horas_uso ?? '')
  const dias = row.fecha && calcFecha ? Math.round((new Date(calcFecha) - new Date(row.fecha)) / 864e5) : null
  const horas = row.horometro != null && calcHoro !== '' ? Number(calcHoro) - Number(row.horometro) : null

  const borderCol = retiro > 0 ? 'border-l-red-500' : alerta > 0 ? 'border-l-amber-500' : 'border-l-emerald-400'

  return (
    <div
      className={`${SURFACE} border-l-4 ${borderCol} p-4 cursor-pointer hover:shadow-md transition-shadow`}
      onClick={onSelect}
    >
      {/* Equipo header */}
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <Truck size={13} className="text-slate-500" />
            <span className="font-bold font-mono text-slate-900">{row.equipo?.codigo}</span>
            <span className="text-xs text-slate-500 truncate">{row.equipo?.nombre}</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Medición: {fechaStr} · {row.horometro != null ? `${row.horometro} h` : 'sin horómetro'}
          </div>
          {simulado && (row.sim
            ? <p className="mt-1.5 text-xs font-semibold text-sky-700 tabular-nums">Simulado al {fechaLima(row.sim.hasta)}: ~{horasTxt(row.sim.hHoy)} h, unas {horasTxt(row.sim.horas)} h trabajadas desde la medición</p>
            : <p className="mt-1.5 text-xs font-semibold text-amber-700">Sin simular: está fuera de servicio, sin horómetro o le falta otra medición. Se muestra lo medido</p>)}
          {!simulado && <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs" onClick={e => e.stopPropagation()}>
            <span className="text-slate-500">Al:</span>
            <input type="date" aria-label="Fecha de cálculo" value={calcFecha} onChange={e => setCalcFecha(e.target.value)}
              className="rounded border border-slate-200 px-1.5 py-0.5 tabular-nums" />
            <input type="number" aria-label="Horómetro de cálculo" placeholder="Horómetro" value={calcHoro} onChange={e => setCalcHoro(e.target.value)}
              className="w-24 rounded border border-slate-200 px-1.5 py-0.5 tabular-nums" />
            <span className="font-semibold text-slate-700 tabular-nums">
              {dias != null ? `${dias} días` : '—'} · {horas != null ? `${horas.toLocaleString('es-PE')} h trabajadas` : 'h: falta horómetro de medición'}
            </span>
          </div>}
        </div>
        <div className="flex gap-1.5">
          {retiro > 0 && (
            <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
              <XCircle size={9} /> {retiro} retiro
            </span>
          )}
          {alerta > 0 && (
            <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200">
              <AlertTriangle size={9} /> {alerta} alerta
            </span>
          )}
          {retiro === 0 && alerta === 0 && (
            <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
              <CheckCircle2 size={9} /> OK
            </span>
          )}
        </div>
      </div>

      {/* Ruedas del equipo — valor mínimo por posición */}
      <div className="flex flex-wrap gap-1.5">
        {pos.map(p => <Rueda key={p.keyE} pos={p} row={row} />)}
      </div>

      <div className="mt-2 text-[12px] text-slate-500">
        Mín: {minVal != null ? `${minVal} mm` : '—'}
        {' · '}Alerta &lt;{NEU_PARAMS.alerta}mm · Retiro &lt;{NEU_PARAMS.retiro}mm
        {' · '}Click para ver detalle I/E
      </div>
    </div>
  )
}

// ── Formulario nueva medición ──────────────────────────────────────────────
// medicion: fila existente de neu_cocada → modo edición
function MedicionForm({ onClose, equipoId = '', medicion = null }) {
  const { data: equipos = [] } = useEquiposSelect()
  const registrar = useRegistrarCocada()
  const editar = useEditarMedicionNeu()
  const guardando = registrar.isPending || editar.isPending

  const initForm = () => {
    const m = medicion ?? {}
    const f = { equipo_id: m.equipo_id ?? equipoId, fecha: m.fecha ?? new Date().toISOString().slice(0,10), horometro: m.horometro ?? '' }
    for (const p of POSICIONES) { f[p.keyE] = m[p.keyE] ?? ''; f[p.keyI] = m[p.keyI] ?? '' }
    return f
  }
  const [form, setForm] = useState(initForm)
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    if (!form.equipo_id) return
    if (medicion) {
      // En edición los campos vacíos se guardan como null para poder borrar un dato errado
      const num = v => v === '' ? null : Number(v)
      const cambios = { id: medicion.id, equipo_id: form.equipo_id, fecha: form.fecha, horometro: num(form.horometro) }
      for (const p of POSICIONES) { cambios[p.keyE] = num(form[p.keyE]); cambios[p.keyI] = num(form[p.keyI]) }
      try { await editar.mutateAsync(cambios); onClose() } catch (err) { alert(err.message) }
      return
    }
    const payload = { equipo_id: form.equipo_id, fecha: form.fecha }
    if (form.horometro) payload.horometro = Number(form.horometro)
    for (const p of POSICIONES) {
      if (form[p.keyE] !== '') payload[p.keyE] = Number(form[p.keyE])
      if (form[p.keyI] !== '') payload[p.keyI] = Number(form[p.keyI])
    }
    await registrar.mutateAsync(payload)
    onClose()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4">
        <Select label="Equipo *" value={form.equipo_id} onChange={set('equipo_id')}>
          <option value="">Seleccionar...</option>
          {equipos.map(eq => <option key={eq.id} value={eq.id}>{eq.codigo} – {eq.nombre}</option>)}
        </Select>
        <Input label="Fecha *" type="date" value={form.fecha} onChange={set('fecha')} />
      </div>
      <Input label="Horómetro (h)" type="number" value={form.horometro} onChange={set('horometro')} placeholder="Opcional" />

      <div>
        <div className="text-xs font-semibold text-slate-700 mb-2 uppercase tracking-wide">Cocada por posición (mm)</div>
        <div className="grid grid-cols-5 gap-2">
          {posDe(equipos.find(eq => String(eq.id) === String(form.equipo_id))?.tipo).map(p => (
            <div key={p.keyE} className="space-y-1">
              <label className="text-[12px] text-slate-500 block">
                {p.label} <span className="text-slate-500">({p.desc})</span>
              </label>
              <div className="flex gap-1">
                <div className="flex-1">
                  <input
                    type="number" min="0" max="40" step="0.5"
                    value={form[p.keyE]} onChange={set(p.keyE)}
                    placeholder="E"
                    className="w-full border border-slate-200 rounded px-1 py-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                  <div className="text-[10px] text-center text-slate-500">Ext</div>
                </div>
                <div className="flex-1">
                  <input
                    type="number" min="0" max="40" step="0.5"
                    value={form[p.keyI]} onChange={set(p.keyI)}
                    placeholder="I"
                    className="w-full border border-slate-200 rounded px-1 py-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                  <div className="text-[10px] text-center text-slate-500">Int</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={guardando || !form.equipo_id}>
          {guardando ? 'Guardando...' : medicion ? 'Guardar cambios' : 'Registrar medición'}
        </Button>
      </div>
    </form>
  )
}

// ── Pestaña Pedidos ────────────────────────────────────────────────────────
function PedidosNeu({ mediciones }) {
  // Para cada equipo y cada posición, clasifica E e I por separado
  const items = []
  for (const row of mediciones) {
    for (const pos of POSICIONES) {
      const vals = [
        { key: pos.keyE, label: 'Ext', mm: row[pos.keyE] },
        { key: pos.keyI, label: 'Int', mm: row[pos.keyI] },
      ]
      for (const v of vals) {
        if (v.mm == null) continue
        const st = cocadaStatus(v.mm)
        if (st === 'retiro' || st === 'alerta') {
          items.push({
            equipo: row.equipo,
            pos: pos.label,
            lado: v.label,
            mm: v.mm,
            estado: st,
          })
        }
      }
    }
  }

  const inmediatos = items.filter(i => i.estado === 'retiro')
  const alertas = items.filter(i => i.estado === 'alerta')
  // "próximo" = alerta muy cerca al retiro (≤10mm)
  const proximos = alertas.filter(i => i.mm <= 10)
  const siguientes = alertas.filter(i => i.mm > 10)

  const Section = ({ titulo, items: list, color, icon: Icon, badge }) => {
    if (list.length === 0) return null
    // Agrupa por equipo
    const byEquipo = {}
    for (const it of list) {
      const cod = it.equipo?.codigo ?? '?'
      if (!byEquipo[cod]) byEquipo[cod] = { equipo: it.equipo, posiciones: [] }
      byEquipo[cod].posiciones.push(`${it.pos}${it.lado}`)
    }
    return (
      <div className={`${SURFACE} ${color.border} overflow-hidden`}>
        <div className={`flex items-center gap-2 px-4 py-3 ${color.header}`}>
          <Icon size={15} className={color.icon} />
          <span className={`font-semibold text-sm ${color.icon}`}>{titulo}</span>
          <span className={`ml-auto text-xs font-bold px-2 py-0.5 rounded-full ${color.badge}`}>{list.length} neumático{list.length !== 1 ? 's' : ''}</span>
        </div>
        {badge && <div className={`px-4 py-1 text-xs ${color.note}`}>{badge}</div>}
        <div className="divide-y divide-slate-100">
          {Object.entries(byEquipo).map(([cod, grp]) => (
            <div key={cod} className="flex items-center px-4 py-2.5 gap-3">
              <span className="font-mono font-bold text-sm text-slate-800 w-20">{cod}</span>
              <span className="text-xs text-slate-500 flex-1">{grp.equipo?.nombre}</span>
              <div className="flex flex-wrap gap-1 justify-end">
                {grp.posiciones.map((p, i) => (
                  <span key={i} className={`text-[12px] font-bold px-1.5 py-0.5 rounded ${color.tag}`}>{p}</span>
                ))}
              </div>
              <span className={`text-xs font-bold ${color.icon} w-16 text-right`}>{grp.posiciones.length} unid.</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* KPIs resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard icon={Zap} tone="red" label="Retirar ahora" value={inmediatos.length} />
        <KpiCard icon={Clock} tone="amber" label="Pedir este mes" value={proximos.length} />
        <KpiCard icon={ShoppingCart} tone="sky" label="Pedir próximo mes" value={siguientes.length} />
      </div>

      {items.length === 0 && (
        <div className={SURFACE}>
          <EmptyState icon={CheckCircle2} title="¡Todos los neumáticos en buen estado!" text="No hay pedidos pendientes" />
        </div>
      )}

      <Section
        titulo="Retirar y reponer inmediatamente"
        items={inmediatos}
        icon={Zap}
        badge={`Cocada ≤${NEU_PARAMS.retiro}mm — FUERA DE SERVICIO`}
        color={{
          border: 'border-red-200', header: 'bg-red-50', icon: 'text-red-700',
          badge: 'bg-red-200 text-red-800', note: 'bg-red-50 text-red-600', tag: 'bg-red-100 text-red-700'
        }}
      />
      <Section
        titulo="Pedir este mes"
        items={proximos}
        icon={Clock}
        badge={`Cocada ≤10mm — ordenar antes de que llegue a retiro`}
        color={{
          border: 'border-amber-200', header: 'bg-amber-50', icon: 'text-amber-700',
          badge: 'bg-amber-200 text-amber-800', note: 'bg-amber-50 text-amber-600', tag: 'bg-amber-100 text-amber-700'
        }}
      />
      <Section
        titulo="Pedir el próximo mes"
        items={siguientes}
        icon={ShoppingCart}
        badge={`Cocada 10–${NEU_PARAMS.alerta}mm — en alerta, planificar pedido`}
        color={{
          border: 'border-sky-200', header: 'bg-sky-50', icon: 'text-sky-700',
          badge: 'bg-sky-200 text-sky-800', note: 'bg-sky-50 text-sky-600', tag: 'bg-sky-100 text-sky-700'
        }}
      />
    </div>
  )
}

// ── Pestaña Historial ──────────────────────────────────────────────────────
// fijo: equipo elegido desde otra pestaña (Rendimiento); oculta el selector propio
function HistorialNeu({ mediciones, fijo }) {
  const [equipoId, setEquipoId] = useState('')
  const id = fijo || equipoId || mediciones[0]?.equipo_id
  const pos = posDe(mediciones.find(m => String(m.equipo_id) === String(id))?.equipo?.tipo)
  const { data: filas = [], isLoading } = useNeuHistorial(id)
  const editar = useEditarMedicionNeu()
  const eliminar = useEliminarMedicionNeu()
  const [edit, setEdit] = useState(null) // { id, valor }
  const [editMed, setEditMed] = useState(null) // fila completa a editar
  const guardarHoro = () => {
    if (!edit) return
    const horometro = edit.valor === '' ? null : Number(edit.valor)
    editar.mutate({ id: edit.id, horometro }, { onSuccess: () => setEdit(null), onError: e => alert(e.message) })
  }
  const fmt = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'
  const minFila = (r) => {
    const v = pos.map(p => minCocada(r[p.keyE], r[p.keyI])).filter(x => x != null)
    return v.length ? Math.min(...v) : null
  }

  return (
    <div className="space-y-4">
      {fijo ? <h3 className="text-sm font-semibold text-slate-700">Historial de mediciones</h3> : (
        <div className="max-w-xs">
          <Select label="Equipo" value={id ?? ''} onChange={e => setEquipoId(e.target.value)}>
            {mediciones.map(m => <option key={m.equipo_id} value={m.equipo_id}>{m.equipo?.codigo} – {m.equipo?.nombre}</option>)}
          </Select>
        </div>
      )}
      {isLoading && <p className="text-slate-500 text-sm py-6 text-center">Cargando...</p>}
      {!isLoading && filas.length === 0 && (
        <div className={SURFACE}><EmptyState icon={Gauge} title="Sin mediciones" text="Este equipo no tiene mediciones registradas" /></div>
      )}
      {filas.length > 0 && (
        <div className={`${SURFACE} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2 text-left font-semibold">Fecha</th>
                <th className="px-3 py-2 text-right font-semibold">Horómetro</th>
                {pos.map(p => <th key={p.num} className="px-1 py-2 text-center font-semibold" title={p.desc}>{p.label}</th>)}
                <th className="px-3 py-2 text-right font-semibold">Mín</th>
                <th className="px-3 py-2 text-right font-semibold" title="Cambio del mínimo respecto a la medición anterior">Cambio</th>
                <th className="px-2 py-2"><span className="sr-only">Editar / eliminar</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filas.map((r, idx) => {
                const m = minFila(r)
                const prev = filas[idx + 1] ? minFila(filas[idx + 1]) : null
                const d = m != null && prev != null ? Math.round((m - prev) * 10) / 10 : null
                return (
                  <tr key={r.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 font-medium tabular-nums text-slate-800 whitespace-nowrap">{fmt(r.fecha)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {edit?.id === r.id ? (
                        <input type="number" autoFocus aria-label="Horómetro de la medición" value={edit.valor}
                          disabled={editar.isPending}
                          onChange={e => setEdit({ id: r.id, valor: e.target.value })}
                          onKeyDown={e => { if (e.key === 'Enter') guardarHoro(); if (e.key === 'Escape') setEdit(null) }}
                          onBlur={guardarHoro}
                          className="w-24 rounded border border-sky-300 px-1.5 py-0.5 text-right tabular-nums" />
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          {r.horometro ?? '—'}
                          <button type="button" onClick={() => setEdit({ id: r.id, valor: r.horometro ?? '' })}
                            aria-label={`Editar horómetro del ${fmt(r.fecha)}`}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-sky-600 cursor-pointer">
                            <Pencil size={12} />
                          </button>
                        </span>
                      )}
                    </td>
                    {pos.map(p => {
                      const v = minCocada(r[p.keyE], r[p.keyI])
                      return (
                        <td key={p.num} className="px-1 py-1.5 text-center">
                          <span className={`inline-block min-w-9 rounded border px-1.5 py-0.5 text-xs font-bold tabular-nums ${statusCls(v).bg}`}>{v ?? '—'}</span>
                        </td>
                      )
                    })}
                    <td className="px-3 py-2 text-right font-bold tabular-nums text-slate-900">{m ?? '—'}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${d == null ? 'text-slate-400' : d < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                      {d == null ? '—' : d > 0 ? `+${d}` : d}
                    </td>
                    <td className="px-2 py-2 text-center whitespace-nowrap">
                      <button type="button" onClick={() => setEditMed(r)} aria-label={`Editar medición del ${fmt(r.fecha)}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-sky-600 cursor-pointer">
                        <Pencil size={14} />
                      </button>
                      <button type="button" disabled={eliminar.isPending} aria-label={`Eliminar medición del ${fmt(r.fecha)}`}
                        onClick={() => confirm(`¿Eliminar la medición del ${fmt(r.fecha)}${r.horometro != null ? ` (${r.horometro} h)` : ''}? No se puede deshacer.`) && eliminar.mutate(r.id, { onError: e => alert(e.message) })}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer disabled:opacity-50">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
            Cada celda es el valor mínimo entre exterior e interior (mm). Más reciente primero. Retiro &le;{NEU_PARAMS.retiro} mm · alerta &le;{NEU_PARAMS.alerta} mm.
          </p>
        </div>
      )}
      <Modal open={!!editMed} onClose={() => setEditMed(null)} title={editMed ? `Editar medición del ${fmt(editMed.fecha)}` : ''} size="lg">
        {editMed && <MedicionForm key={editMed.id} medicion={editMed} onClose={() => setEditMed(null)} />}
      </Modal>
    </div>
  )
}

// ── Desgaste entre dos mediciones registradas ──────────────────────────────
function DesgasteNeu({ equipoId, tipo }) {
  const pos = posDe(tipo)
  const { data: filas = [], isLoading } = useNeuHistorial(equipoId)
  const [desdeId, setDesdeId] = useState('')
  const [hastaId, setHastaId] = useState('')
  const fmt = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'

  if (isLoading) return <p className="text-slate-500 text-sm py-6 text-center">Cargando...</p>
  if (filas.length < 2) return <EmptyState icon={Gauge} title="Sin datos para comparar" text="Se necesitan al menos 2 mediciones registradas de este equipo" />

  const porId = (id) => filas.find(r => String(r.id) === String(id))
  let a = porId(desdeId) ?? filas[1]
  let b = porId(hastaId) ?? filas[0]
  if (a.fecha > b.fecha) [a, b] = [b, a]
  const dias = Math.round((new Date(b.fecha) - new Date(a.fecha)) / 864e5)
  const horas = a.horometro != null && b.horometro != null ? b.horometro - a.horometro : null
  const delta = (k) => a[k] != null && b[k] != null ? Math.round((a[k] - b[k]) * 10) / 10 : null
  const deltas = pos.flatMap(p => [delta(p.keyE), delta(p.keyI)]).filter(v => v != null)
  const max = deltas.length ? Math.max(...deltas) : null
  const prom = deltas.length ? Math.round(deltas.reduce((s, v) => s + v, 0) / deltas.length * 10) / 10 : null
  const opciones = filas.map(r => <option key={r.id} value={r.id}>{fmt(r.fecha)}{r.horometro != null ? ` · ${r.horometro} h` : ''}</option>)
  const celda = (k) => {
    const d = delta(k)
    return (
      <td className="px-2 py-1.5 text-center tabular-nums whitespace-nowrap">
        <span className="text-slate-500">{a[k] ?? '—'} → {b[k] ?? '—'}</span>
        <span className={`ml-2 font-bold ${d == null ? 'text-slate-400' : d > 0 ? 'text-red-600' : 'text-slate-500'}`}>{d == null ? '—' : d > 0 ? `−${d}` : d < 0 ? `+${-d}` : '0'}</span>
      </td>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48"><Select label="Desde" value={a.id} onChange={e => setDesdeId(e.target.value)}>{opciones}</Select></div>
        <div className="w-48"><Select label="Hasta" value={b.id} onChange={e => setHastaId(e.target.value)}>{opciones}</Select></div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        {[['Días', dias], ['Horas trabajadas', horas ?? 'falta horómetro'], ['Desgaste máx.', max != null ? `${max} mm` : '—'], ['Desgaste prom.', prom != null ? `${prom} mm` : '—']].map(([t, v]) => (
          <div key={t} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-xs text-slate-500">{t}</p>
            <p className="font-bold tabular-nums text-slate-900">{v}</p>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2 text-left font-semibold">Pos.</th>
              <th className="px-2 py-2 text-center font-semibold">Exterior (mm)</th>
              <th className="px-2 py-2 text-center font-semibold">Interior (mm)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pos.map(p => (
              <tr key={p.num}>
                <td className="px-3 py-1.5 font-medium text-slate-800" title={p.desc}>{p.label}</td>
                {celda(p.keyE)}
                {celda(p.keyI)}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
          Valor anterior → actual. En rojo los mm de cocada perdidos entre {fmt(a.fecha)} y {fmt(b.fecha)}.
        </p>
      </div>
    </div>
  )
}

const isoDia = (d) => new Date(Date.now() + d * 864e5).toLocaleDateString('sv')
const PERIODOS = [['Día', 1], ['Semana', 7], ['Mes', 30]]

// Desgaste por día, semana, mes o entre dos fechas, y rendimiento medido / estimado contra el ideal de la flota
function DesgastePeriodo() {
  const { data: sim, error } = useNeuSimulado(true)
  const [desde, setDesde] = useState(() => isoDia(-30))
  const [hasta, setHasta] = useState(() => isoDia(0))
  const [equipo, setEquipo] = useState('')
  if (error) return <p className="text-sm text-red-700">No se pudo calcular el desgaste: {error.message}</p>
  if (!sim) return <p className="py-6 text-center text-sm text-slate-500">Calculando desgaste...</p>

  const todas = desgastePeriodo(sim, desde, hasta)
  const equipos = [...new Map(todas.map(f => [f.equipo, f.codigo]))]
  const filas = todas.filter(f => !equipo || f.equipo === equipo)
  const grupos = Object.keys(TITULO_TIPO).map(tipo => ({ tipo, tasa: sim.tasas[tipo], filas: filas.filter(f => f.tipo === tipo) }))
  const conRitmo = grupos.filter(g => g.tasa?.mmh > 0 && g.filas.length)
  const mm = (v, d = 1) => v.toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d })
  const hmm = (t) => t > 0 ? `${Math.round(1 / t)} h/mm` : '—'
  const num = 'px-2 py-2 text-right tabular-nums whitespace-nowrap'
  const Fecha = ({ label, ...p }) => (
    <label className="text-xs font-medium text-slate-600">{label}
      <input type="date" className="mt-1 block min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" {...p} />
    </label>
  )
  return (
    <section className={`${SURFACE} overflow-hidden`}>
      <div className="flex flex-wrap items-end gap-3 p-3">
        <h3 className="w-full text-sm font-bold uppercase tracking-wide text-slate-800">Desgaste por fechas</h3>
        <div className="inline-flex rounded-lg border border-slate-200 p-1" role="group" aria-label="Periodo">
          {PERIODOS.map(([t, d]) => {
            const on = desde === isoDia(-d) && hasta === isoDia(0)
            return <button key={t} type="button" aria-pressed={on} onClick={() => { setDesde(isoDia(-d)); setHasta(isoDia(0)) }}
              className={`min-h-11 rounded-md px-4 text-sm font-semibold cursor-pointer ${on ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{t}</button>
          })}
        </div>
        {Fecha({ label: 'Desde', value: desde, max: hasta, onChange: e => e.target.value && setDesde(e.target.value) })}
        {Fecha({ label: 'Hasta', value: hasta, min: desde, onChange: e => e.target.value && setHasta(e.target.value) })}
        <div className="w-44"><Select label="Equipo" value={equipo} onChange={e => setEquipo(e.target.value)}>
          <option value="">Toda la flota</option>{equipos.map(([id, cod]) => <option key={id} value={id}>{cod}</option>)}
        </Select></div>
      </div>

      {desde >= hasta ? <p className="px-3 pb-4 text-sm text-amber-700">La fecha «Hasta» debe ser posterior a «Desde».</p>
        : !conRitmo.length ? <p className="px-3 pb-4 text-sm text-slate-500">Todavía no hay mediciones suficientes para calcular el desgaste.</p>
        : conRitmo.map(g => {
          const diario = g.filas.reduce((s, f) => s + f.mmh * f.horas / f.dias, 0) / g.filas.length
          const ideal = g.tasa.ideal
          const detalle = equipo ? g.filas[0].llantas.map(l => ({ ...l, id: l.n, nombre: `P${l.n}`, horas: g.filas[0].horas, dias: g.filas[0].dias })) : g.filas.map(f => ({ ...f, id: f.equipo, nombre: f.codigo }))
          return (
            <div key={g.tipo}>
              <p className="px-3 text-sm text-slate-600"><b className="text-slate-800">{TITULO_TIPO[g.tipo]}</b>, desgaste estimado por llanta (promedio)</p>
              <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
                {[['Por día', diario, 2], ['Por semana', diario * 7, 1], ['Por mes', diario * 30, 1], [`Del ${fechaLima(desde)} al ${fechaLima(hasta)}`, diario * g.filas[0].dias, 1]].map(([t, v, d]) => (
                  <div key={t} className="rounded-lg border border-slate-200 px-3 py-2">
                    <p className="text-xs text-slate-500">{t}</p>
                    <p className="text-xl font-bold tabular-nums text-slate-900">{mm(v, d)} <span className="text-sm font-medium text-slate-500">mm</span></p>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto border-t border-slate-200">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <th className="px-3 py-2 text-left font-semibold">{equipo ? 'Llanta' : 'Equipo'}</th>
                      {['Horas/día', 'mm/día', 'mm/semana', 'mm/mes', 'mm en el periodo', 'Rend. medido', 'Rend. estimado', '% del ideal'].map(t => <th key={t} className="px-2 py-2 text-right font-semibold whitespace-nowrap">{t}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detalle.map(f => {
                      const hd = f.horas / f.dias, d = f.mmh * hd, real = f.medido ?? f.mmh
                      return (
                        <tr key={f.id}>
                          <td className="px-3 py-2 font-semibold text-slate-800">{f.nombre}</td>
                          <td className={num}>{mm(hd)}</td>
                          <td className={num}>{mm(d, 2)}</td>
                          <td className={num}>{mm(d * 7)}</td>
                          <td className={num}>{mm(d * 30)}</td>
                          <td className={`${num} font-bold text-slate-900`}>{mm(f.mmh * f.horas)}</td>
                          <td className={num}>{hmm(f.medido)}</td>
                          <td className={num}>{hmm(f.mmh)}</td>
                          <td className={`${num} font-semibold`}>{ideal && real > 0 ? `${Math.round(ideal.mmh / real * 100)}%` : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {ideal && <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-600">
                <b>Rendimiento ideal: {hmm(ideal.mmh)}</b>, lo que ya logra uno de los mejores equipos de tu flota ({sim.equipos.find(e => e.id === ideal.equipo)?.codigo}). Más h/mm es mejor. El % usa lo medido en esas fechas; si no hay dos mediciones, lo estimado.
              </p>}
            </div>
          )
        })}
      {grupos.filter(g => !conRitmo.includes(g) && (!equipo || g.filas.length)).map(g => (
        <p key={g.tipo} className="border-t border-slate-100 px-3 py-2 text-xs text-slate-600"><b>{TITULO_TIPO[g.tipo]}:</b> {g.tasa ? 'las mediciones aún no muestran un desgaste claro' : 'falta una segunda medición para calcular'}</p>
      ))}
    </section>
  )
}

// Pestaña Rendimiento: elegir equipo y ver cuánto dura cada neumático
function RendimientoTab({ mediciones }) {
  const [equipoId, setEquipoId] = useState('')
  const id = equipoId || mediciones[0]?.equipo_id
  const { data: filas = [], isLoading } = useNeuHistorial(id)
  const med = mediciones.find(m => String(m.equipo_id) === String(id))
  const fmt = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'
  return (
    <div className="space-y-4">
      <DesgastePeriodo />
      <div className="max-w-xs">
        <Select label="Equipo" value={id ?? ''} onChange={e => setEquipoId(e.target.value)}>
          {mediciones.map(m => <option key={m.equipo_id} value={m.equipo_id}>{m.equipo?.codigo} – {m.equipo?.nombre}</option>)}
        </Select>
      </div>
      {isLoading ? <p className="text-slate-500 text-sm py-6 text-center">Cargando...</p>
        : filas.length === 0 ? <div className={SURFACE}><EmptyState icon={Gauge} title="Sin mediciones" text="Este equipo no tiene mediciones registradas" /></div>
        : <RendimientoNeu filas={filas} fmt={fmt} pos={posDe(med?.equipo?.tipo)} modo="dias" />}
      {id && <HistorialNeu mediciones={mediciones} fijo={id} />}
      {!isLoading && filas.length > 0 && <RendimientoNeu key={id} filas={filas} fmt={fmt} pos={posDe(med?.equipo?.tipo)} modo="horas" />}
    </div>
  )
}

// Cuánto dura cada neumático desde que se puso nuevo (proyección hasta la cocada de retiro)
// modo 'dias': por fechas · modo 'horas': horómetro registrado en cada medición
function RendimientoNeu({ filas: todas, fmt, pos, modo }) {
  const n = v => v == null ? '—' : v.toLocaleString('es-PE')
  const H = modo === 'horas', u = H ? 'h' : 'días'
  // Por horas: elegir entre qué mediciones con horómetro comparar ('' = automático: desde el último cambio hasta la última)
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const conHoro = H ? todas.filter(r => r.horometro != null).sort((a, b) => (a.fecha < b.fecha ? -1 : 1)) : []
  const filas = todas.filter(r => (!desde || r.fecha >= desde) && (!hasta || r.fecha <= hasta))
  const opt = r => <option key={r.fecha} value={r.fecha}>{fmt(r.fecha)} · {n(r.horometro)} h</option>
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-end gap-3 px-3 pt-3 pb-2">
        <h3 className="mr-auto text-sm font-bold uppercase tracking-wide text-slate-800">Rendimiento por {H ? 'horas' : 'días'}</h3>
        {H && conHoro.length >= 2 && <>
          <div className="w-56"><Select label="Desde horómetro" value={desde} onChange={e => setDesde(e.target.value)}>
            <option value="">Automático (último cambio)</option>{conHoro.slice(0, -1).filter(r => !hasta || r.fecha < hasta).map(opt)}
          </Select></div>
          <div className="w-56"><Select label="Hasta horómetro" value={hasta} onChange={e => setHasta(e.target.value)}>
            <option value="">Última medición</option>{conHoro.slice(1).filter(r => !desde || r.fecha > desde).map(opt)}
          </Select></div>
        </>}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-y border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <th className="px-3 py-2 text-left font-semibold">Pos.</th>
            <th className="px-2 py-2 text-left font-semibold">{H ? 'Horómetro' : 'Desde'}</th>
            <th className="px-2 py-2 text-center font-semibold">Cocada (mm)</th>
            <th className="px-2 py-2 text-right font-semibold">{H ? 'Horas' : 'Días'}</th>
            <th className="px-2 py-2 text-right font-semibold" title={`${H ? 'Horas' : 'Días'} por cada mm de cocada`}>{u}/mm</th>
            <th className="px-2 py-2 text-right font-semibold" title={`De nuevo (del. ${NEU_PARAMS.nuevo} / post. ${NEU_PARAMS.nuevoPost} mm) a ${NEU_PARAMS.retiro} mm`}>Vida estimada</th>
            <th className="px-3 py-2 text-right font-semibold" title={`Hasta llegar a ${NEU_PARAMS.retiro} mm`}>Le queda</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {pos.map(p => {
            const r = rendimientoPos(filas, p.keyE, p.keyI, cocadaNueva(p.label), modo)
            if (!r) return <tr key={p.num}><td className="px-3 py-1.5 font-medium text-slate-800">{p.label}</td><td colSpan={6} className="px-2 py-1.5 text-slate-400">Sin mediciones</td></tr>
            const marca = <>
              {r.cambio && <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">nuevo</span>}
              {r.cambio && <div className={`text-[11px] ${r.mmRetiro <= NEU_PARAMS.retiro ? 'text-red-600' : 'text-slate-400'}`}>anterior retirado con {r.mmRetiro} mm</div>}
            </>
            if (r.faltan) return (
              <tr key={p.num}>
                <td className="px-3 py-1.5 font-medium text-slate-800" title={p.desc}>{p.label}</td>
                <td className="px-2 py-1.5 tabular-nums whitespace-nowrap text-slate-600">{r.desde ? fmt(r.desde) : '—'}{marca}</td>
                <td colSpan={5} className="px-2 py-1.5 text-xs text-amber-600">
                  {H ? `${r.faltan > 1 ? 'faltan 2 mediciones' : 'falta 1 medición'} con horómetro desde el último cambio (complétalo con el lápiz del historial)` : 'falta 1 medición'}
                </td>
              </tr>
            )
            return (
              <tr key={p.num}>
                <td className="px-3 py-1.5 font-medium text-slate-800" title={p.desc}>{p.label}</td>
                <td className="px-2 py-1.5 tabular-nums whitespace-nowrap text-slate-600">{H ? <>{n(r.hIni)} <span className="text-xs text-slate-400">({fmt(r.desde)})</span> → {n(r.hFin)} <span className="text-xs text-slate-400">({fmt(r.hasta)})</span></> : fmt(r.desde)}{marca}</td>
                <td className="px-2 py-1.5 text-center tabular-nums whitespace-nowrap">
                  <span className="text-slate-500">{r.mmIni} → {r.mmAct}</span>
                  <span className={`ml-2 font-bold ${r.usado > 0 ? 'text-red-600' : 'text-slate-400'}`}>{r.usado > 0 ? `−${r.usado}` : '0'}</span>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-slate-600">{n(r.uso)} {u}</td>
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{r.porMm ? `${n(Math.round(r.porMm * 10) / 10)} ${u}/mm` : '—'}</td>
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold text-slate-900">{r.vida ? `${n(r.vida)} ${u}` : '—'}</td>
                <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap font-bold ${r.queda == null ? 'text-slate-400' : { retiro: 'text-red-600', alerta: 'text-amber-600' }[cocadaStatus(r.mmAct)] ?? 'text-emerald-700'}`}>{r.queda != null ? `${n(r.queda)} ${u}` : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
        Por neumático (lado más gastado), desde el último cambio detectado (la cocada subió ≥5 mm) o la primera medición.
        {H ? ' Solo usa el horómetro anotado en cada medición de neumáticos (primera y última con horómetro).' : ' Usa las fechas de las mediciones.'}
        {' '}Vida estimada = de nuevo (delanteros {NEU_PARAMS.nuevo} mm, posteriores {NEU_PARAMS.nuevoPost} mm) a {NEU_PARAMS.retiro} mm al ritmo medido.
      </p>
    </div>
  )
}

// ── Página principal ───────────────────────────────────────────────────────
// Explica de dónde sale el simulado: ritmo por tipo de llanta y su error
const TITULO_TIPO = { delantero: 'Delanteras', posterior: 'Posteriores', motoniveladora: 'Motoniveladora', minicargador: 'Minicargador' }
// ¿Ya se pidió cada tipo de llanta? Sale de las SOLPED y de las guías de ingreso (solo lectura)
const ESTADO_PEDIDO = {
  pedido: { txt: 'Pedido hecho', Icon: Truck, caja: 'border-sky-300 bg-sky-50', icono: 'bg-sky-600', color: 'text-sky-800' },
  llego: { txt: 'Ya llegó', Icon: CheckCircle2, caja: 'border-emerald-300 bg-emerald-50', icono: 'bg-emerald-600', color: 'text-emerald-800' },
  sin: { txt: 'Aún sin pedido', Icon: ShoppingCart, caja: 'border-dashed border-amber-400 bg-amber-50', icono: 'bg-amber-600', color: 'text-amber-800' },
}
const ddmm = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`

// Cuántas pedir, hasta cuándo y a qué equipos alcanza lo que hay
function ProyeccionLlantas({ p, precio }) {
  const { pedir, luego, sueltas, mes } = p
  // Cada equipo sale una vez, en la línea de lo último que lo completa (almacén va primero: si es lo último, alcanza solo con eso)
  const cubiertos = Object.entries(Object.groupBy(p.equipos.filter(x => x.faltan === 0), x => x.de.at(-1)))
  return (
    <div className="mt-2 space-y-1.5 text-xs text-slate-700">
      <p className={`inline-block rounded-full px-3 py-1 text-base font-bold ${!pedir ? 'bg-emerald-100 text-emerald-900' : pedir.ya ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-900'}`}>
        {!pedir ? 'No hace falta pedir' : `Pedir ${pedir.cantidad} ${pedir.ya ? 'hoy' : `hasta el ${ddmm(pedir.antes)}`}`}
      </p>
      {pedir && precio !== undefined && <p>Costo estimado: <Costo precio={precio} n={pedir.cantidad} /></p>}
      {pedir && <p className="font-semibold">Para {pedir.codigos.join(', ')}: {pedir.codigos.length > 1 ? 'el primer cambio toca' : 'le toca cambio'} aprox. el {ddmm(pedir.cambio)}</p>}
      {cubiertos.map(([de, xs]) => (
        <p key={de}>{de === 'almacén' ? 'Lo que hay alcanza para' : `La SOLPED ${de} cubre`}: {xs.map(x => `${x.codigo} (${ddmm(x.fecha)})`).join(', ')}</p>
      ))}
      {luego && <p>El siguiente cambio sin llantas es el {ddmm(luego)}; ese pedido puede esperar.</p>}
      {sueltas.length > 0 && <p>Revisar una sola llanta: {sueltas.map(x => `${x.codigo} P${x.pos} (${x.mm} mm)`).join(', ')}. No se pide el juego entero.</p>}
      {mes > 0 && <p>Gasto normal: unas {mes} al mes{precio && <> · <Costo precio={precio} n={mes} /> al mes</>}</p>}
    </div>
  )
}

function PedidoLlantas() {
  const { data, error } = useSolpedsAsignadas()
  const { data: sim, error: errSim } = useNeuSimulado(true)
  const { data: stock, error: errStock } = useNeuStock()
  const llantas = Object.fromEntries(Object.keys(TITULO_TIPO).map(t => [t, { desc: TIPOS_LLANTA[t].pedido }]))
  const { precioDe, listo, error: errPrecio } = usePrecios(Object.values(llantas))
  if (error) return <p className="self-center text-sm text-red-700">No se pudo leer las SOLPED: {error.message}</p>
  if (!data) return <p className="self-center text-sm text-slate-500">Buscando pedidos de llantas...</p>
  const hoy = new Date().toLocaleDateString('sv-SE')
  const hDia = (e) => sim.uso[e.id] ?? horasDia(e.linea).prom
  const fallo = errSim || errStock
  const conCosto = listo && !errPrecio
  const conPedido = [] // tipos con algo que costear: ahí hace falta su precio
  return (
    <div className="min-w-0 basis-full">
    {fallo && <p className="mb-2 text-sm text-red-700">No se pudo calcular cuándo pedir llantas: {fallo.message}</p>}
    <ul className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 xl:grid-cols-4" aria-label="Pedido de llantas">
      {Object.entries(TITULO_TIPO).map(([tipo, titulo]) => {
        const { estado, solpeds } = pedidoLlanta(data, tipo, hoy)
        const { txt, Icon, caja, icono, color } = ESTADO_PEDIDO[estado]
        const quedan = stock?.[tipo]?.cantidad
        const cuenta = cuentaLlantas(solpeds, quedan)
        let proy = null
        if (sim && stock) {
          const { mmh, n } = gastoLlanta({ ts: sim.ts, solpeds: data, stock: quedan, horas: sim.horasAnio, tipo, desde: sim.anio })
          proy = proyectarLlantas({ sim, hDia, mmh, n, stock: quedan, pedido: { estado, solpeds }, tipo, hoy })
        }
        const precio = conCosto ? precioDe(undefined, llantas[tipo].desc) : undefined
        if (solpeds.length || proy?.pedir || proy?.mes > 0) conPedido.push(llantas[tipo])
        return (
          <li key={tipo} className={`rounded-lg border px-3 py-2 ${caja}`}>
            <div className="flex items-center gap-2.5">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${icono}`}><Icon size={18} aria-hidden /></span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-600">{titulo}</p>
                <p className={`text-base font-bold leading-tight ${color}`}>{txt}</p>
              </div>
            </div>
            {solpeds.map(s => (
              <div key={s.numero} className="mt-2 text-xs text-slate-700">
                <p className="flex flex-wrap justify-between gap-x-2"><b>SOLPED {s.numero}</b><span>{s.fecha.slice(8, 10)}/{s.fecha.slice(5, 7)} · {s.dias === 0 ? 'hoy' : `hace ${s.dias} d`}</span></p>
                <div className="my-1 h-2 overflow-hidden rounded-full bg-white ring-1 ring-slate-300" aria-hidden><div className="h-full bg-emerald-600" style={{ width: `${s.llego / s.pedido * 100}%` }} /></div>
                <p>Llegaron <b>{s.llego} de {s.pedido}</b>{s.guias.length > 0 && ` · guía ${s.guias.join(', ')}`}</p>
                {conCosto && <p>Costo estimado de las {s.pedido}: <Costo precio={precio} n={s.pedido} /></p>}
                {s.equipos.length > 0 && <p className="text-slate-600">Para ARC {s.equipos.map(n => String(n).padStart(3, '0')).join(', ')}</p>}
              </div>
            ))}
            {cuenta && (
              <dl className="mt-2 grid grid-cols-3 gap-1 text-center">
                {[['Llegaron', cuenta.llego], ['Quedan', cuenta.quedan], ['Instaladas', cuenta.instaladas]].map(([t, v]) => (
                  <div key={t} className="flex flex-col rounded-md bg-white py-1 ring-1 ring-slate-200">
                    <dt className="text-[11px] text-slate-700">{t}</dt>
                    <dd className="text-base font-bold tabular-nums text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            {proy ? <ProyeccionLlantas p={proy} precio={precio} />
              : sim && stock && <p className="mt-2 text-xs text-slate-700">Faltan mediciones para dar fecha.</p>}
          </li>
        )
      })}
    </ul>
    {sim && stock && <p className="mt-1.5 text-xs text-slate-700">Las fechas son aproximadas: salen de las horas de cada equipo y del desgaste medido o comprado en el año (el mayor), con retiro a {NEU_PARAMS.retiro} mm y {ENTREGA} días de entrega.</p>}
    {errPrecio ? <p className="mt-1.5 text-xs text-red-700">No se pudieron leer los precios; no se muestra el costo de las llantas.</p>
      : !listo ? <p className="mt-1.5 text-xs text-slate-500">Calculando costos...</p>
      : conPedido.length > 0 && <>
        <p className="mt-1 mb-2 text-xs text-slate-700">Costos estimados: precio de catálogo o escrito a mano, no de factura; no incluyen mano de obra.</p>
        <PreciosFaltantes costo={costear(conPedido, precioDe)} />
      </>}
    </div>
  )
}

function NotaSimulado({ sim, error }) {
  if (error) return <p className="mb-4 text-sm text-red-700">No se pudo calcular el simulado: {error.message}. Se muestra lo medido.</p>
  if (!sim) return <p className="mb-4 text-sm text-slate-500">Calculando simulado...</p>
  return (
    <div className="mb-5 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-700">
      <p><b className="text-sky-800">Simulado a hoy.</b> Es una estimación, no una medición: última cocada menos el desgaste por las horas trabajadas. No guarda nada y se afina con cada medición nueva.</p>
      <ul className="mt-1.5 space-y-0.5 text-xs">
        {Object.entries(TITULO_TIPO).map(([t, titulo]) => {
          const x = sim.tasas[t]
          return <li key={t}><b>{titulo}:</b> {!x ? 'falta una segunda medición para estimar'
            : x.mmh > 0 ? `${(x.mmh * 100).toFixed(1)} mm cada 100 h · error típico ±${x.error.toFixed(1)} mm · ${x.n} comparaciones`
            : `las mediciones aún no muestran un desgaste claro, por eso casi no bajan · ${x.n} comparaciones`}</li>
        })}
      </ul>
    </div>
  )
}

export default function Neumaticos() {
  const { data: medidas = [], isLoading } = useNeuCocada()
  const [simulado, setSimulado] = useState(false)
  const { data: sim, error: errSim } = useNeuSimulado(simulado)
  const mediciones = simulado && sim ? medidas.map(m => { const s = sim.filas[m.equipo_id]; return s ? { ...m, ...s.mm, sim: s } : m }) : medidas
  const [showForm, setShowForm] = useState(false)
  const [filtro, setFiltro] = useState('todos')
  const [detalle, setDetalle] = useState(null)
  const [vista, setVista] = useState('2d') // '3d' | '2d' | 'desgaste'
  // ?equipo=ARC-001 (enlace desde el Centro de Control): abre la ficha de ese equipo
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const cod = params.get('equipo')
    if (!cod || isLoading) return
    const m = mediciones.find(x => x.equipo?.codigo === cod)
    if (m) setDetalle(m)
    setParams({}, { replace: true })
  }, [params, mediciones, isLoading, setParams])

  const posMin = (m) => POSICIONES.map(p => minCocada(m[p.keyE], m[p.keyI]))

  const lista = mediciones.filter(m => {
    if (filtro === 'todos') return true
    const mins = posMin(m)
    if (filtro === 'retiro') return mins.some(v => v != null && v <= NEU_PARAMS.retiro)
    if (filtro === 'alerta') return mins.some(v => v != null && v <= NEU_PARAMS.alerta)
    return true
  })

  const retiroCnt = mediciones.filter(m => posMin(m).some(v => v != null && v <= NEU_PARAMS.retiro)).length
  const alertaCnt = mediciones.filter(m => posMin(m).some(v => v != null && v <= NEU_PARAMS.alerta)).length

  return (
    <div className="p-4 md:p-5">
      <PageHeader
        title="Neumáticos"
        subtitle="Estado de cocada por equipo · alerta &lt;14mm · retiro &lt;8mm"
      />

      <StockNeu />

      <div className="mb-4 flex flex-wrap items-start gap-3">
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="group" aria-label="Cocada a mostrar">
        {[[false, 'Medido', Gauge], [true, 'Simulado a hoy', TrendingDown]].map(([v, t, Icon]) => (
          <button key={t} type="button" aria-pressed={simulado === v} onClick={() => setSimulado(v)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-md px-4 text-sm font-semibold cursor-pointer ${simulado === v ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
            <Icon size={16} />{t}
          </button>
        ))}
      </div>
      <PedidoLlantas />
      </div>
      {simulado && <NotaSimulado sim={sim} error={errSim} />}

      {/* Alertas resumen */}
      {(retiroCnt > 0 || alertaCnt > 0) && (
        <div className="flex flex-wrap gap-3 mb-5">
          {retiroCnt > 0 && (
            <div className="flex items-center gap-2 px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 font-medium">
              <XCircle size={15} /> {retiroCnt} equipo{retiroCnt>1?'s':''} con neumáticos en zona de retiro
            </div>
          )}
          {alertaCnt > 0 && (
            <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700 font-medium">
              <AlertTriangle size={15} /> {alertaCnt} equipo{alertaCnt>1?'s':''} con neumáticos en alerta
            </div>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 mb-5 border-b border-slate-200">
        {[
          { val: 'todos', label: 'Todos', count: mediciones.length },
          { val: 'retiro', label: 'En Retiro', count: retiroCnt },
          { val: 'alerta', label: 'En Alerta', count: alertaCnt },
          { val: 'pedidos', label: 'Pedidos', count: null },
          { val: 'historial', label: 'Historial', count: null },
          { val: 'rendimiento', label: 'Rendimiento', count: null },
        ].map(t => (
          <button key={t.val} onClick={() => setFiltro(t.val)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px cursor-pointer ${
              filtro === t.val ? 'border-sky-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            {t.val === 'pedidos' && <ShoppingCart size={13} />}
            {t.label}
            {t.count != null && <span className={`px-1.5 py-0.5 rounded-full text-xs ${filtro===t.val?'bg-sky-100 text-sky-700':'bg-slate-100 text-slate-500'}`}>{t.count}</span>}
          </button>
        ))}
        <div className="flex-1" />
        <div className="flex items-center pb-1">
          <Button onClick={() => setShowForm(true)}><Plus size={14} /> Nueva medición</Button>
        </div>
      </div>

      {isLoading && <p className="text-slate-500 text-sm text-center py-10">Cargando...</p>}

      {filtro === 'pedidos' && !isLoading && <PedidosNeu mediciones={mediciones} />}
      {filtro === 'historial' && !isLoading && <HistorialNeu mediciones={mediciones} />}
      {filtro === 'rendimiento' && !isLoading && <RendimientoTab mediciones={mediciones} />}

      {!['pedidos', 'historial', 'rendimiento'].includes(filtro) && !isLoading && lista.length === 0 && (
        <div className={SURFACE}>
          <EmptyState icon={Gauge} title="No hay mediciones registradas"
            text="Ejecuta el SQL de seed en Supabase o agrega la primera medición"
            action={<Button onClick={() => setShowForm(true)}><Plus size={14} /> Nueva medición</Button>} />
        </div>
      )}

      {!['pedidos', 'historial', 'rendimiento'].includes(filtro) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {lista.map(m => <EquipoNeu key={m.id} row={m} simulado={simulado && !!sim} onSelect={() => setDetalle(m)} />)}
        </div>
      )}

      {/* Modal detalle */}
      <Modal
        open={!!detalle}
        onClose={() => setDetalle(null)}
        title={detalle ? `${detalle.equipo?.codigo} — ${detalle.sim ? `Cocada simulada al ${fechaLima(detalle.sim.hasta)}` : 'Detalle de cocadas'}` : ''}
        size="xl"
      >
        {detalle && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden">
                {[['3d', '🧊 Vista 3D'], ['2d', '📋 Vista 2D'], ['desgaste', '📉 Desgaste']].filter(([v]) => v !== '3d' || posDe(detalle.equipo?.tipo).length === 10).map(([v, t], i) => (
                  <button key={v} onClick={() => setVista(v)}
                    className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${i ? 'border-l border-slate-200' : ''} ${vista === v ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            {vista === '3d' && posDe(detalle.equipo?.tipo).length === 10
              ? <Suspense fallback={<div className="flex h-[480px] items-center justify-center text-slate-400 text-sm">Cargando visor 3D…</div>}>
                  <Visor3D row={detalle} onRegistrar={() => { setShowForm(detalle.equipo_id ?? detalle.equipo?.id ?? true); setDetalle(null) }} />
                </Suspense>
              : vista === 'desgaste'
                ? <DesgasteNeu equipoId={detalle.equipo_id ?? detalle.equipo?.id} tipo={detalle.equipo?.tipo} />
                : <TruckLayout row={detalle} />
            }
          </div>
        )}
      </Modal>

      {/* Modal nueva medición */}
      <Modal open={!!showForm} onClose={() => setShowForm(false)} title="Registrar Medición de Cocadas" size="lg">
        {/* showForm: true (nuevo) o el id del equipo a precargar; key remonta el form con ese equipo */}
        <MedicionForm key={String(showForm)} equipoId={showForm === true ? '' : String(showForm || '')} onClose={() => setShowForm(false)} />
      </Modal>
    </div>
  )
}
