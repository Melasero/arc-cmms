import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ClipboardList, Printer, Target, TrendingUp, Wrench } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, KpiCard, StatusDot } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { OTForm } from '../components/ordenes/OTForm'
import { useEquipos } from '../hooks/useEquipos'
import { useOrdenes } from '../hooks/useOrdenes'
import { useGdsDe, useItemsAlmacen, useSolpedHistorico } from '../hooks/useRepuestos'
import { useKpis, DM_META } from '../hooks/useKpis'
import { horasDia, planMes, proxEngrase, usePlanPM } from '../hooks/useMantenimiento'
import { useRelevos } from '../hooks/useRelevos'
import { useObservaciones } from '../hooks/useObservaciones'
import { useBacklogs } from '../hooks/useBacklogs'
import { NEU_PARAMS, useNeuStock } from '../hooks/useNeumaticos'
import { calcular, mensaje, resumen, useCoberturaData } from '../components/control/NeumaticosCobertura'
import { TIPOS_LLANTA } from '../lib/pedidos'
import { COMPONENTES, HORIZONTE, SEGURIDAD, TOPE_GUARDIA, TOPE_PARADA, agenda, dia, hechoDe, nivel, registrados, reportes, riesgos, sumar, tituloPlan } from '../lib/predictivo'
import { CALIBRA, cambioCadenas, calibraciones, cambiosPorHoras, programar, usoDiario } from '../lib/programaPM'
import { ahorro, gasto, parte, preciosDe, yaHayStock } from '../lib/costos'
import { eventosFalla, reincidencias } from '../lib/fallasRecurrentes'
import { INICIO, BASE, FAMILIAS, OTRAS, RUTINA } from '../lib/planAccion'

const hoyIso = () => new Date().toLocaleDateString('sv')
const haceDias = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv') }
const difDias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
const fmt = (iso) => iso.split('-').reverse().slice(0, 2).join('/')
const diaSemana = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'long' })
const PRINCIPALES = Object.keys(FAMILIAS)
const nombreDe = (f) => FAMILIAS[f]?.corto ?? OTRAS[f]
const VENTANA_RIESGO = 90 // días de reportes que mira el motor de riesgo
const num = (n) => Math.round(n).toLocaleString('es-PE')
const mesMas = (ym, k) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7) }
const TONO_RIESGO = { alto: ['red', 'Riesgo alto'], medio: ['amber', 'Riesgo medio'], bajo: ['slate', 'Riesgo bajo'] }
const soloAlfa = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

const TH = 'px-3 py-2 text-left text-xs font-semibold text-slate-500'
const TD = 'px-3 py-2 align-top'

function Lista({ items, casillas }) {
  return (
    <ul className="space-y-1.5 text-sm text-slate-700">
      {items.map((t) => (
        <li key={t} className="flex gap-2">
          {casillas
            ? <span aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 rounded border border-slate-400 hidden print:block" />
            : <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />}
          <span>{t}</span>
        </li>
      ))}
    </ul>
  )
}

function Familia({ id, eventos, stockDe }) {
  const f = FAMILIAS[id]
  const porEquipo = useMemo(() => {
    const m = {}
    for (const e of eventos) m[e.equipo] = (m[e.equipo] ?? 0) + 1
    return Object.entries(m).sort((a, b) => b[1] - a[1])
  }, [eventos])
  const max = porEquipo[0]?.[1] ?? 1
  return (
    <Card className="break-inside-avoid">
      <CardHeader title={f.nombre} subtitle={`Responsable: ${f.responsable}`} action={<b className="text-2xl tabular-nums text-slate-900">{eventos.length}</b>} />
      <div className="space-y-1.5">
        {porEquipo.map(([eq, n]) => (
          <div key={eq} className="flex items-center gap-2 text-sm">
            <span className="w-16 shrink-0 whitespace-nowrap text-slate-600">{eq}</span>
            <span className="h-2.5 rounded-r bg-sky-600" style={{ width: `${(n / max) * 60}%` }} />
            <span className="tabular-nums text-slate-700">{n}</span>
          </div>
        ))}
        {!porEquipo.length && <p className="text-sm text-slate-500">Sin fallas registradas en el periodo.</p>}
      </div>
      <h4 className="mt-5 mb-1 text-sm font-semibold text-slate-800">Por qué vuelve</h4>
      <p className="text-sm text-slate-700">{f.causa}</p>
      <h4 className="mt-4 mb-2 text-sm font-semibold text-slate-800">Reparación definitiva</h4>
      <Lista items={f.definitiva} casillas />
      <p className="mt-4 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900"><b>Regla:</b> {f.regla}</p>
      {f.aviso && <p className="mt-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-900"><b>Seguridad:</b> {f.aviso}</p>}
      <h4 className="mt-4 mb-1 text-sm font-semibold text-slate-800">Repuestos que no deben faltar</h4>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-slate-200"><th className={`${TH} pl-0`}>Repuesto</th><th className={`${TH} text-right`}>Stock</th><th className={`${TH} pr-0 text-right`}>Mínimo sugerido</th></tr></thead>
        <tbody>
          {f.repuestos.map(([nombre, cods, min]) => {
            const s = stockDe(cods)
            return (
              <tr key={nombre} className="border-b border-slate-100 last:border-0">
                <td className={`${TD} pl-0`}>{nombre}<span className="block text-xs text-slate-500">{cods.join(' · ')}</span></td>
                <td className={`${TD} text-right tabular-nums font-semibold ${s != null && s < min ? 'text-red-600' : 'text-slate-800'}`}>{s ?? '…'}{s != null && s < min && <span className="block text-xs font-medium">Pedir</span>}</td>
                <td className={`${TD} pr-0 text-right tabular-nums text-slate-600`}>{min}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Card>
  )
}

// Un trabajo del plan se registra como OT predictiva prellenada; no se guarda nada hasta que la persona confirma
function Registrar({ hecho, titulo, onClick }) {
  if (hecho) return <span className="shrink-0"><StatusDot tone={hecho.abierta ? 'amber' : 'emerald'}>{hecho.abierta ? 'En proceso' : `Hecho ${fmt(hecho.fecha)}`}</StatusDot></span>
  return <Button variant="secondary" size="sm" className="min-h-11 shrink-0 self-start print:hidden" title={titulo} onClick={onClick}>Registrar</Button>
}

function Trabajo({ r, abrir }) {
  const C = COMPONENTES[r.comp]
  return (
    <li className="flex gap-2 text-sm">
      <span aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 rounded border border-slate-400 hidden print:block" />
      <span className="min-w-0 flex-1"><b className="text-slate-900">{C.nombre}</b><span className="text-slate-500"> · {C.quien}</span><span className="block text-slate-700">{C.accion}</span></span>
      <Registrar titulo={`Registrar ${C.nombre} de ${r.equipo}`} onClick={() => abrir(r.equipo, tituloPlan(r.comp), C.accion)} />
    </li>
  )
}

function Plegable({ titulo, sub, children }) {
  return (
    <details className="rounded-xl border border-slate-200 bg-white">
      <summary className="min-h-11 cursor-pointer px-5 py-3 text-sm font-semibold text-slate-800">{titulo}<span className="ml-2 text-xs font-normal text-slate-500">{sub}</span></summary>
      <div className="px-5 pb-5">{children}</div>
    </details>
  )
}

// Todo sale de lo reportado y se recalcula solo: riesgo por componente → trabajos dentro de paradas que ya existen.
function usePredictivo(hoy) {
  const eq = useEquipos(), ot = useOrdenes(), plan = usePlanPM(), rel = useRelevos(), obs = useObservaciones(null), bl = useBacklogs(), sol = useSolpedHistorico()
  const partes = [eq, ot, plan, rel, obs, bl, sol]
  const cargando = partes.some((q) => q.isLoading), error = partes.find((q) => q.error)?.error
  const datos = useMemo(() => {
    if (cargando || error) return null
    const equipos = eq.data, codigo = new Map(equipos.map((e) => [e.id, e.codigo]))
    const flota = equipos.filter((e) => e.estado !== 'fuera_servicio')
    const desde = sumar(hoy, -VENTANA_RIESGO)
    const avisos = [
      ...rel.data.filter((x) => !x.realizado).map((x) => ({ equipo: x.equipo_codigo, fecha: x.creado, texto: x.nota })),
      ...obs.data.filter((x) => !x.levantada).map((x) => ({ equipo: x.equipo?.codigo, fecha: x.fecha, texto: x.descripcion })),
      ...bl.data.filter((x) => ['aprobado', 'en_gestion'].includes(x.estado)).map((x) => ({ equipo: x.equipo?.codigo, fecha: x.fecha, texto: x.descripcion })),
    ]
    const { eventos, sueltos } = reportes(ot.data, avisos, flota, desde)
    const rs = riesgos(eventos, flota, desde, hoy)
    const uso = usoDiario(plan.pmHechos), hDia = (e) => uso[e.id] ?? horasDia(e.linea).prom
    const pms = [0, 1, 2, 3].flatMap((k) => planMes(flota, [], plan.pmCounts, plan.pmBase, mesMas(hoy.slice(0, 7), k), hoy))
    const maquinas = flota.map((e) => ({ codigo: e.codigo, horas: e.horas_uso, hDia: hDia(e), enTaller: e.estado === 'en_mantenimiento' || e.estado === 'inoperativo', engrase: proxEngrase(e, equipos),
      pms: pms.filter((p) => p.equipo.id === e.id).map((p) => ({ fecha: p.fecha, tipo: p.tipo })) }))
    // Último día trabajado de los que están fuera de servicio: su última OT cerrada
    const ultimaOT = {}
    for (const o of ot.data) if (o.fecha_cierre) { const c = codigo.get(o.equipo_id), f = dia(o.fecha_cierre); if (!(ultimaOT[c] > f)) ultimaOT[c] = f }
    const cals = calibraciones(ot.data, maquinas, hoy)
    const cambios = cambiosPorHoras(sol.data, ot.data, equipos.filter((e) => e.linea === 'blanca').map((e) => ({ codigo: e.codigo, activo: e.estado !== 'fuera_servicio', hDia: hDia(e), hasta: ultimaOT[e.codigo] })), hoy)
    const programa = programar(maquinas, cals, cambios, hoy)
    // Lo ya registrado sale de la agenda; un aviso abierto de seguridad se queda hasta que lo levanten
    const reg = registrados(ot.data, hoy)
    const ag = agenda(rs.filter((r) => !hechoDe(reg, r) || (r.abierto && SEGURIDAD.includes(r.comp))), maquinas, hoy, programa)
    const cuando = new Map(ag.salida.map((r) => [r.key, 'Antes de salir']))
    for (const d of ag.dias) {
      for (const r of d.guardia) cuando.set(r.key, `${fmt(d.fecha)} · cambio de guardia`)
      for (const p of d.paradas) for (const r of p.trabajos) cuando.set(r.key, `${fmt(d.fecha)} · ${p.motivo}`)
    }
    for (const r of rs) { const h = hechoDe(reg, r); if (h && !cuando.has(r.key)) cuando.set(r.key, h.abierta ? 'En proceso' : `Hecho el ${fmt(h.fecha)}`) }
    const tractor = maquinas.find((m) => equipos.some((e) => e.codigo === m.codigo && e.tipo === 'tractor'))
    return { rs, sueltos: sueltos.sort((a, b) => b.fecha.localeCompare(a.fecha)), avisos: avisos.length, cals, cambios, programa, ag, reg, cuando, maquinas, cadenas: tractor && { codigo: tractor.codigo, pm: tractor.pms[0]?.fecha, ...cambioCadenas(ot.data, tractor, hoy) } }
    // los hooks devuelven data estable; plan se rearma en cada render
  }, [cargando, error, hoy, eq.data, ot.data, rel.data, obs.data, bl.data, sol.data, plan.pmHechos, plan.pmCounts, plan.pmBase])
  return { datos, cargando, error }
}

function Agenda({ ag, reg, abrir, cerrar }) {
  const hechos = [...reg.values()].sort((a, b) => b.abierta - a.abierta || b.fecha.localeCompare(a.fecha))
  return (
    <Card>
      <CardHeader title="Agenda de los próximos 7 días" subtitle={`Nada para un volquete aparte: todo entra en el engrase, el PM o el cambio de guardia. Tope: ${TOPE_PARADA} trabajos por parada y ${TOPE_GUARDIA} por cambio de guardia`} />
      {hechos.length > 0 && (
        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <h4 className="mb-2 text-sm font-semibold text-slate-900">Ya registrado</h4>
          <ul className="space-y-2 text-sm text-slate-700">
            {hechos.map((h) => (
              <li key={h.ot.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <StatusDot tone={h.abierta ? 'amber' : 'emerald'}>{h.abierta ? 'En proceso' : `Hecho ${fmt(h.fecha)}`}</StatusDot>
                <span className="min-w-0 flex-1"><b className="text-slate-900">{h.ot.equipo?.codigo}</b> {h.ot.titulo.slice(6)}</span>
                {h.abierta && <Button variant="secondary" size="sm" className="min-h-11 print:hidden" onClick={() => cerrar(h.ot)}>Cerrar OT</Button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="divide-y divide-slate-200">
        {ag.dias.map((d) => (
          <section key={d.fecha} className="grid gap-x-6 gap-y-3 py-4 first:pt-0 md:grid-cols-[8rem_1fr]">
            <h4 className="text-sm font-semibold text-slate-900 first-letter:uppercase">{diaSemana(d.fecha)} {fmt(d.fecha)}</h4>
            <div className="grid min-w-0 gap-x-6 gap-y-4 lg:grid-cols-2">
              {d.paradas.map((p) => (
                <div key={p.equipo} className="min-w-0 break-inside-avoid">
                  <p className="mb-1.5 text-sm"><b className="text-slate-900">{p.equipo}</b> <span className="text-slate-600">{p.motivo}</span></p>
                  <ul className="space-y-1.5">
                    {p.mayor && (
                      <li className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
                        <span className="min-w-0 flex-1"><b>{p.mayor.texto}</b>{p.mayor.detalle && ` · ${p.mayor.detalle}`}</span>
                        <Registrar hecho={reg.get(`${p.equipo}|Plan: ${p.mayor.texto}`)} titulo={`Registrar ${p.mayor.texto} de ${p.equipo}`}
                          onClick={() => abrir(p.equipo, `Plan: ${p.mayor.texto}`, p.mayor.cal ? 'Con motor frío y empaque de tapa de válvulas a la mano' : `${p.mayor.detalle}. Si se cambia, escribir "se cambió" y el repuesto en trabajos realizados`)} />
                      </li>
                    )}
                    {p.trabajos.map((r) => <Trabajo key={r.key} r={r} abrir={abrir} />)}
                    {!p.mayor && !p.trabajos.length && <li className="text-sm text-slate-500">Solo lo que ya toca: sin riesgos que agregar</li>}
                  </ul>
                </div>
              ))}
              {d.guardia.length > 0 && (
                <div className="min-w-0 break-inside-avoid">
                  <p className="mb-1.5 text-sm font-medium text-slate-600">Cambio de guardia, sin entrar a taller</p>
                  <ul className="space-y-1 text-sm text-slate-700">
                    {d.guardia.map((r) => (
                      <li key={r.key} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1"><b className="text-slate-900">{r.equipo}</b> {COMPONENTES[r.comp].nombre} <span className="text-slate-500">· {COMPONENTES[r.comp].quien}</span></span>
                        <Registrar titulo={`Registrar ${COMPONENTES[r.comp].nombre} de ${r.equipo}`} onClick={() => abrir(r.equipo, tituloPlan(r.comp), COMPONENTES[r.comp].accion, false)} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
      {ag.espera.length > 0 && <p className="mt-3 text-xs text-slate-500">{ag.espera.length} trabajos de menor riesgo quedan en espera para no saturar al personal; suben solos si se vuelven a reportar.</p>}
    </Card>
  )
}

function Riesgos({ rs, cuando }) {
  const [todos, setTodos] = useState(false)
  const lista = rs.filter((r) => r.abierto || nivel(r.riesgo) !== 'bajo')
  return (
    <Card>
      <CardHeader title="Qué puede fallar en los próximos 7 días" subtitle={`${Object.keys(COMPONENTES).length} componentes por equipo, según OT, relevos, observaciones y backlogs de ${VENTANA_RIESGO} días. Los reportes recientes pesan más`} />
      <ul className="divide-y divide-slate-100">
        {(todos ? lista : lista.slice(0, 15)).map((r) => {
          const [tono, txt] = TONO_RIESGO[nivel(r.riesgo)]
          return (
            <li key={r.key} className="grid gap-x-4 gap-y-1 py-3 text-sm md:grid-cols-[15rem_1fr_11rem]">
              <div>
                <p><b className="text-slate-900">{r.equipo}</b> {COMPONENTES[r.comp].nombre}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <StatusDot tone={tono}>{txt}</StatusDot>
                  {r.abierto && <StatusDot tone="violet">Aviso abierto</StatusDot>}
                  {r.sube && <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700"><TrendingUp size={14} aria-hidden="true" />En aumento</span>}
                </div>
              </div>
              <div className="min-w-0 text-slate-700">
                <p className="text-slate-500">{r.veces ? `${r.veces} ${r.veces === 1 ? 'reporte' : 'reportes'}, el último el ${fmt(r.ultima)}` : 'Sin reportes propios: es el ritmo del resto de la flota'}</p>
                {r.texto && <p className="line-clamp-2 break-words">{r.texto}</p>}
              </div>
              <p className="text-slate-600">{cuando.get(r.key) ?? 'En espera'}</p>
            </li>
          )
        })}
      </ul>
      {lista.length > 15 && <Button variant="secondary" className="mt-3 min-h-11 print:hidden" onClick={() => setTodos(!todos)}>{todos ? 'Ver solo los 15 primeros' : `Ver los ${lista.length}`}</Button>}
    </Card>
  )
}

function Llantas({ cadenas, maquinas, hoy }) {
  const cob = useCoberturaData(), st = useNeuStock()
  const calc = useMemo(() => (cob.data ? calcular(cob.data.historial, cob.data.equipos, hoy) : null), [cob.data, hoy])
  if (cob.error || st.error) return <Card><p role="alert" className="text-sm text-red-700">No se pudieron leer las llantas: {(cob.error || st.error).message}</p></Card>
  if (!calc || !st.data) return <Card><p className="text-sm text-slate-500">Leyendo medidas de llantas…</p></Card>
  const parada = (cod) => { const m = maquinas.find((x) => x.codigo === cod); return !m || m.enTaller ? 'ahora, ya está en taller' : m.engrase ? `en su engrase del ${fmt(m.engrase)}` : 'en su próxima parada' }
  const tipos = Object.keys(TIPOS_LLANTA).map((t) => { const stock = st.data[t]?.cantidad ?? 0; return { t, stock, i: resumen(calc.llantas, t, stock) } })
  const pronto = (l) => l.dias != null && l.dias <= 30
  const agrupar = (f) => Object.entries(Object.groupBy(calc.llantas.filter(f), (l) => l.codigo))
  const porEquipo = agrupar((l) => l.mm <= NEU_PARAMS.retiro || (l.mm <= NEU_PARAMS.alerta && pronto(l)))
  // Con mucha cocada y ritmo muy rápido lo probable es una medida mal tomada: primero se vuelve a medir
  const medir = agrupar((l) => l.mm > NEU_PARAMS.alerta && pronto(l))
  return (
    <Card>
      <CardHeader title="Llantas y cadenas" subtitle={`Retiro a ${NEU_PARAMS.retiro} mm o menos, alerta a ${NEU_PARAMS.alerta} mm. El ritmo sale de tus mediciones`} />
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {tipos.map(({ t, stock, i }) => (
          <div key={t} className="break-inside-avoid border-t border-slate-200 pt-3">
            <h4 className="text-sm font-semibold text-slate-900">{t === 'delantero' ? 'Volquetes, delanteras' : t === 'posterior' ? 'Volquetes, posteriores' : t === 'motoniveladora' ? 'Motoniveladora' : 'Minicargador'}</h4>
            <p className="mt-1 text-sm tabular-nums text-slate-700">{i.montadas} medidas · {i.retiro} en retiro · {i.alerta} en alerta{i.sinRitmo ? '' : ` · ${i.p30} llegan a retiro en 30 días, ${i.p60} en 60`} · stock {stock}</p>
            <p className={`mt-1 text-sm font-medium ${i.tono === 'red' ? 'text-red-700' : i.tono === 'amber' ? 'text-amber-700' : 'text-slate-600'}`}>{mensaje(TIPOS_LLANTA[t].titulo, i)}</p>
          </div>
        ))}
      </div>
      {porEquipo.length > 0 && (
        <>
          <h4 className="mt-5 mb-2 text-sm font-semibold text-slate-900">Cambiar o rotar en los próximos 30 días</h4>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {porEquipo.map(([c, ls]) => <li key={c}><b className="text-slate-900">{c}</b> {ls.map((l) => `${l.label} (${l.mm} mm)`).join(', ')}: {parada(c)}</li>)}
          </ul>
        </>
      )}
      {medir.length > 0 && <p className="mt-4 text-sm text-slate-700"><b className="text-slate-900">Volver a medir:</b> {medir.map(([c, ls]) => `${c} ${ls.map((l) => `${l.label} (${l.mm} mm)`).join(', ')}`).join(' · ')}. Tienen buena cocada pero bajaron muy rápido entre mediciones: o la medida salió mal o hay desalineamiento o baja presión.</p>}
      {calc.sinPos.length > 0 && <p className="mt-4 flex items-center gap-2 text-sm text-amber-800"><AlertTriangle size={16} className="shrink-0" />Faltó medir: {calc.sinPos.map((x) => `${x.codigo} ${x.faltan.join(', ')}`).join(' · ')}</p>}
      {cadenas && (
        <div className="mt-5 border-t border-slate-200 pt-3 text-sm text-slate-700">
          <h4 className="font-semibold text-slate-900">Cadenas del tractor {cadenas.codigo}</h4>
          <p className="mt-1">{cadenas.fecha ? `Último cambio registrado: ${fmt(cadenas.fecha)}/${cadenas.fecha.slice(0, 4)}, unas ${num(cadenas.h)} h de trabajo desde entonces.` : 'Sin cambio registrado.'} No hay ninguna medida de desgaste, así que todavía no se puede proyectar cuándo tocan.</p>
          <p className="mt-1">En {cadenas.pm ? `el PM del ${fmt(cadenas.pm)}` : 'el próximo PM'}: medir altura de garra, paso de cadena, diámetro de bocina, sprocket y tensión, y anotarlo en la OT.</p>
        </div>
      )}
    </Card>
  )
}

function PorHoras({ cals, cambios, programa }) {
  const vencidas = cals.filter((c) => c.faltan == null || c.faltan <= 0)
  const fechaCal = (cod) => programa.find((p) => p.equipo === cod && p.trabajo.cal)
  const otros = programa.filter((p) => !p.trabajo.cal)
  const conVida = cambios.filter((c) => c.vida), sinVida = cambios.filter((c) => !c.vida)
  return (
    <>
      <Card>
        <CardHeader title={`Calibración de motor cada ${num(CALIBRA)} h`} subtitle="Dentro del PM que ya toca, máximo 3 por semana y nunca dos el mismo día. Primero los de más horas"
          action={vencidas.length > 0 && <StatusDot tone="red">{vencidas.length} vencidas</StatusDot>} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-200"><th className={`${TH} pl-0`}>Equipo</th><th className={`${TH} text-right`}>Horómetro</th><th className={TH}>Última</th><th className={TH}>Programada</th></tr></thead>
            <tbody>
              {cals.map((c) => {
                const p = fechaCal(c.codigo)
                return (
                  <tr key={c.codigo} className="border-b border-slate-100 last:border-0">
                    <td className={`${TD} pl-0 whitespace-nowrap font-semibold text-slate-900`}>{c.codigo}</td>
                    <td className={`${TD} text-right tabular-nums`}>{num(c.horas)}</td>
                    <td className={TD}>{c.ultima ? `${fmt(c.ultima)} · ${c.faltan > 0 ? `faltan ${num(c.faltan)} h` : `pasada ${num(-c.faltan)} h`}` : 'Nunca'}</td>
                    <td className={TD}>{p ? `${fmt(p.fecha)} · ${p.tipo}` : c.faltan > 300 ? '—' : 'Sin PM libre en 90 días'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-slate-600">Se hace con motor frío, con empaque de tapa de válvulas a la mano. Si un equipo queda parado en taller por otra causa, adelanta la suya. Al terminar escribe "calibración de motor" en la OT y el contador arranca solo.</p>
      </Card>

      <Card>
        <CardHeader title="Cambio de componentes por horas" subtitle="Volquetes. Vida aproximada de tu propia flota: horas trabajadas desde enero entre cambios registrados. No es dato de fábrica" />
        <ul className="divide-y divide-slate-100">
          {conVida.map((c) => (
            <li key={c.id} className="grid gap-x-4 gap-y-1 py-3 text-sm md:grid-cols-[15rem_1fr]">
              <div><b className="text-slate-900">{c.nombre}</b><p className="text-slate-500">Dura unas {num(c.vida)} h · {c.n} cambios</p></div>
              <div className="flex flex-wrap items-start gap-1.5">
                {c.equipos.filter((e) => e.uso >= 0.8).map((e) => <StatusDot key={e.codigo} tone={e.uso >= 1 ? 'red' : 'amber'}>{e.codigo} · {e.ultimo ? '' : 'más de '}{num(e.h)} h de uso, {e.uso >= 1 ? 'ya pasó' : 'por cumplir'}</StatusDot>)}
                {!c.equipos.some((e) => e.uso >= 0.8) && <span className="text-slate-500">Ninguno cerca de su límite</span>}
              </div>
            </li>
          ))}
        </ul>
        {otros.length > 0 && (
          <>
            <h4 className="mt-4 mb-2 text-sm font-semibold text-slate-900">Programado en los PM</h4>
            <ul className="space-y-1.5 text-sm text-slate-700">
              {otros.map((p) => <li key={p.equipo + p.fecha}><span className="tabular-nums text-slate-500">{fmt(p.fecha)}</span> <b className="text-slate-900">{p.equipo}</b> {p.trabajo.texto}. Prueba: {p.trabajo.detalle.toLowerCase()}</li>)}
            </ul>
          </>
        )}
        <p className="mt-3 text-sm text-slate-600">Primero se prueba y se cambia solo si falla la prueba.{sinVida.length ? ` ${sinVida.map((c) => c.nombre).join(' y ')}: aún sin cambios suficientes para calcular su vida.` : ''}</p>
      </Card>
    </>
  )
}

// Costos: horas paradas del mes + repuestos recibidos por SOLPED a precio de catálogo. No hay facturas ni mano de obra en el sistema.
function Costos({ activos, items, kpi, hoy }) {
  const sol = useSolpedHistorico(), desde = sumar(hoy, -365)
  const [tarifa, setTarifa] = useState(() => localStorage.getItem('arc_costo_hora') ?? '')
  const numeros = useMemo(() => [...new Set((sol.data ?? []).filter((x) => x.fecha >= desde).map((x) => parte(x.descripcion)).filter(Boolean))], [sol.data, desde])
  const gds = useGdsDe(numeros)
  const c = useMemo(() => {
    if (!sol.data || !gds.data) return null
    const precios = preciosDe(gds.data)
    return { ...gasto(sol.data, precios, activos, desde), frenar: yaHayStock(sol.data, items, precios, hoy) }
  }, [sol.data, gds.data, activos, items, desde, hoy])
  const error = sol.error || gds.error
  const paradas = kpi.equipos.filter((e) => activos.has(e.equipo) && e.horas_inop > 0).sort((a, b) => b.horas_inop - a.horas_inop)
  const horas = paradas.reduce((s, e) => s + e.horas_inop, 0), costo = Number(tarifa) || 0
  const max = c?.equipos[0]?.[1] ?? 1, usd = (n) => `$${num(n)}`
  if (error) return <Card><p role="alert" className="text-sm text-red-700">No se pudieron leer los costos: {error.message}</p></Card>
  return (
    <Card>
      <CardHeader title="Optimización de costos" subtitle="Dónde se va el dinero y qué hacer para gastar menos" />
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
        <section className="break-inside-avoid">
          <h4 className="text-sm font-semibold text-slate-900">Horas paradas este mes: {num(horas)} h{costo > 0 && ` · ${usd(horas * costo)}`}</h4>
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            {paradas.slice(0, 6).map((e) => <li key={e.equipo} className="flex gap-3 tabular-nums"><b className="w-16 shrink-0 whitespace-nowrap text-slate-900">{e.equipo}</b><span className="w-16 shrink-0 text-right">{num(e.horas_inop)} h</span>{costo > 0 && <span className="w-24 text-right">{usd(e.horas_inop * costo)}</span>}</li>)}
          </ul>
          <label className="mt-3 block text-sm text-slate-700 print:hidden">Costo de una hora parada (US$)
            <input type="number" inputMode="decimal" min="0" step="any" value={tarifa} placeholder="Escribe tu tarifa"
              onChange={(e) => { setTarifa(e.target.value); localStorage.setItem('arc_costo_hora', e.target.value) }}
              className="mt-1 block h-11 w-44 rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums" />
          </label>
          <p className="mt-1 text-xs text-slate-500 print:hidden">Se guarda solo en este equipo.</p>
        </section>
        <section className="break-inside-avoid">
          <h4 className="text-sm font-semibold text-slate-900">Repuestos por equipo, últimos 12 meses{c && `: ${usd(c.monto)}`}</h4>
          {!c ? <p className="mt-2 text-sm text-slate-500">Leyendo precios…</p> : (
            <>
              <div className="mt-2 space-y-1.5">
                {c.equipos.map(([eq, v]) => (
                  <div key={eq} className="flex items-center gap-2 text-sm">
                    <span className="w-16 shrink-0 whitespace-nowrap text-slate-600">{eq}</span>
                    <span className="h-2.5 rounded-r bg-sky-600" style={{ width: `${(v / max) * 60}%` }} />
                    <span className="tabular-nums text-slate-700">{usd(v)}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">Monto parcial: solo {c.conPrecio} de {c.lineas} líneas recibidas tienen precio. Es precio de catálogo Volvo, no factura; no incluye mano de obra, llantas ni repuestos CAT.</p>
            </>
          )}
        </section>
      </div>
      {c && c.repuestos.length > 0 && (
        <>
          <h4 className="mt-6 mb-1 text-sm font-semibold text-slate-900">Lo que más cuesta y cómo bajarlo</h4>
          <ul className="divide-y divide-slate-100">
            {c.repuestos.slice(0, 8).map((r) => (
              <li key={r.n} className="grid gap-x-4 gap-y-1 py-3 text-sm md:grid-cols-[15rem_1fr]">
                <div><b className="text-slate-900">{r.desc}</b><p className="tabular-nums text-slate-600">{usd(r.monto)} · {num(r.cant)} × {usd(r.precio)}</p></div>
                <div className="min-w-0 text-slate-700"><p>{ahorro(r.desc)}</p><p className="text-slate-500">{r.equipos.slice(0, 5).map(([e, n]) => `${e} (${num(n)})`).join(', ')}</p></div>
              </li>
            ))}
          </ul>
        </>
      )}
      {c && c.frenar.length > 0 && (
        <>
          <h4 className="mt-5 mb-1 text-sm font-semibold text-slate-900">Pedidos pendientes que el almacén ya cubre</h4>
          <p className="mb-2 text-sm text-slate-600">Confirmar si ya llegaron y falta cerrarlos, o si se puede frenar la compra.</p>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {c.frenar.slice(0, 10).map((p) => <li key={p.n}><b className="text-slate-900">{p.desc}</b> · pedido {num(p.falta)}, stock {num(p.stock)} · SOLPED {p.solpeds.join(', ')}{p.monto > 0 && ` · ${usd(p.monto)}`}</li>)}
          </ul>
        </>
      )}
    </Card>
  )
}

// Plan contra las paradas. Cruza OT, avisos, estado de equipos, engrase, PM, llantas, costos y stock; solo escribe la OT que se confirma en "Registrar".
export default function PlanAccion() {
  const [dias, setDias] = useState(60)
  const hoja = useRef(null)
  const [form, setForm] = useState(null) // OT abierta o borrador (sin id) del trabajo que se registra
  const eq = useEquipos()
  const ot = useOrdenes()
  const alm = useItemsAlmacen()
  const kpi = useKpis()
  const hoy = hoyIso()
  const pre = usePredictivo(hoy)

  const flota = useMemo(() => (eq.data ?? []).filter((e) => e.estado !== 'fuera_servicio').sort((a, b) => a.codigo.localeCompare(b.codigo)), [eq.data])
  const activos = useMemo(() => new Set(flota.map((e) => e.codigo)), [flota])
  const eventos = useMemo(() => eventosFalla(ot.data ?? [], haceDias(dias), activos), [ot.data, dias, activos])
  // Repeticiones por semana antes y después de arrancar el plan
  const avance = useMemo(() => {
    const todos = eventosFalla(ot.data ?? [], BASE[0], activos)
    const porSemana = (desde, hasta) => {
      const d = difDias(desde, hasta) + 1
      const c = reincidencias(todos.filter((e) => e.fecha >= desde && e.fecha <= hasta))
      return (f) => (d < 7 ? null : c.filter((x) => x.familia === f).reduce((s, x) => s + x.repite, 0) / d * 7)
    }
    const antes = porSemana(...BASE), ahora = porSemana(INICIO, hoy)
    return PRINCIPALES.map((f) => [f, antes(f), ahora(f)])
  }, [ot.data, activos, hoy])

  const stock = useMemo(() => alm.items.map((i) => [soloAlfa(i.codigo_norm), Number(i.stock) || 0]), [alm.items])
  // Un mismo repuesto entra con prefijos distintos (DT23389996, DFG23389994): se suman todos
  const stockDe = (cods) => (alm.isLoading || alm.error ? null : stock.reduce((s, [c, n]) => s + (cods.some((x) => c.endsWith(soloAlfa(x))) ? n : 0), 0))

  const parados = flota.filter((e) => e.estado === 'en_mantenimiento' || e.estado === 'inoperativo')
  const abrir = (equipo, titulo, descripcion, aplica_dm = true) => setForm({ equipo_id: flota.find((e) => e.codigo === equipo)?.id, tipo: 'predictivo', titulo, descripcion, aplica_dm })
  const cargando = pre.cargando, d = pre.datos
  const error = pre.error || alm.error

  const imprimir = () => {
    const w = window.open('', '_blank', 'width=1000,height=750')
    if (!w) return alert('El navegador bloqueó la ventana. Permite las ventanas emergentes e intenta de nuevo.')
    const css = [...document.querySelectorAll('link[rel=stylesheet],style')].map((n) => (n.href ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML)).join('')
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Plan de acción ${hoy}</title>${css}
      <style>@page{size:A4;margin:10mm}body{background:#fff;zoom:.72;-webkit-print-color-adjust:exact;print-color-adjust:exact}tr{break-inside:avoid}</style></head>
      <body><h1 style="font-size:20px;font-weight:700;margin-bottom:2px">Plan de acción contra paradas</h1><p style="font-size:12px;margin-bottom:12px">ANDAYCHAGUA · ${fmt(hoy)}/${hoy.slice(0, 4)}</p>
      <div class="space-y-6">${hoja.current.innerHTML}</div><div style="display:flex;gap:40px;margin-top:60px;font-size:12px">${['Jefe de taller', 'Planner', 'Almacén'].map((x) => `<div style="flex:1;border-top:1px solid #334155;padding-top:4px;text-align:center">${x}</div>`).join('')}</div>
      <script>window.onload = () => window.print()</script></body></html>`)
    w.document.close()
  }

  return (
    <div className="p-4 md:p-5">
      <PageHeader title="Plan de acción" subtitle="Se arma solo con cada reporte: qué puede fallar y en qué parada ya programada se atiende"
        action={<Button onClick={imprimir} disabled={cargando || !!error}><Printer size={16} />Imprimir plan</Button>} />

      {error && <p role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">No se pudieron leer los datos: {error.message}</p>}
      {!d ? cargando && <p className="text-sm text-slate-500">Leyendo reportes, PM y almacén…</p> : (
        <div ref={hoja} className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard icon={Wrench} label="En taller ahora" value={`${parados.length} de ${flota.length}`} sub="sin contar fuera de servicio" tone={parados.length ? 'red' : 'emerald'} />
            <KpiCard icon={Target} label="Disponibilidad del mes" value={kpi.isLoading || kpi.error ? '…' : `${kpi.globales.dm_global ?? '—'}%`} sub={`Meta ${DM_META}%`} tone={kpi.globales?.dm_global >= DM_META ? 'emerald' : 'amber'} />
            <KpiCard icon={AlertTriangle} label="En riesgo alto" value={d.rs.filter((r) => nivel(r.riesgo) === 'alto').length} sub={`próximos ${HORIZONTE} días`} tone="amber" />
            <KpiCard icon={ClipboardList} label="Avisos sin cerrar" value={d.avisos} sub="relevos, obs. y backlogs" tone="amber" />
          </div>

          <Card>
            <CardHeader title="Equipos parados ahora" subtitle="Ninguno pasa la guardia sin responsable, repuesto confirmado y hora de salida" />
            {parados.length ? (
              <ul className="divide-y divide-slate-100">
                {parados.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                    <b className="w-16 whitespace-nowrap text-slate-900">{e.codigo}</b>
                    <StatusDot tone={e.estado === 'inoperativo' ? 'red' : 'amber'}>{e.estado === 'inoperativo' ? 'Inoperativo' : 'En taller'}</StatusDot>
                    <span className="min-w-0 flex-1 basis-48 text-slate-700">{e.motivo_inop || 'Sin motivo anotado'}</span>
                    {e.inoperativo_desde && <span className="tabular-nums text-slate-500">{Math.max(0, Math.round((Date.now() - new Date(e.inoperativo_desde)) / 36e5))} h parado</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} />Toda la flota activa está operativa.</p>}
          </Card>

          {d.ag.salida.length > 0 && (
            <Card className="!border-red-200">
              <CardHeader title="No bajan a mina hasta resolver esto" subtitle="Avisos abiertos de frenos, dirección o ruedas" />
              <ul className="divide-y divide-slate-100">
                {d.ag.salida.map((r) => (
                  <li key={r.key} className="grid gap-x-4 gap-y-2 py-3 text-sm md:grid-cols-[15rem_1fr_auto]">
                    <p className="flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0 text-red-600" aria-hidden="true" /><span><b className="text-slate-900">{r.equipo}</b> {COMPONENTES[r.comp].nombre}</span></p>
                    <div className="min-w-0 text-slate-700"><p className="break-words"><span className="tabular-nums text-slate-500">{fmt(r.ultima)}</span> {r.texto}</p><p className="mt-1 text-slate-600">{COMPONENTES[r.comp].quien}: {COMPONENTES[r.comp].accion}</p></div>
                    <Registrar hecho={hechoDe(d.reg, r)} titulo={`Registrar ${COMPONENTES[r.comp].nombre} de ${r.equipo}`} onClick={() => abrir(r.equipo, tituloPlan(r.comp), COMPONENTES[r.comp].accion)} />
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-slate-600">Sale de aquí cuando se levanta el aviso donde se reportó: {[['/en-vivo', 'Relevos'], ['/observaciones', 'Observaciones'], ['/backlogs', 'Backlogs']].map(([a, t]) => <Link key={a} to={a} className="mr-3 inline-flex min-h-11 items-center font-medium text-sky-700 underline">{t}</Link>)}</p>
            </Card>
          )}

          <Agenda ag={d.ag} reg={d.reg} abrir={abrir} cerrar={setForm} />
          <Riesgos rs={d.rs} cuando={d.cuando} />
          <Llantas cadenas={d.cadenas} maquinas={d.maquinas} hoy={hoy} />
          <PorHoras cals={d.cals} cambios={d.cambios} programa={d.programa} />
          <Costos activos={activos} items={alm.items} kpi={kpi} hoy={hoy} />

          <Plegable titulo="Reparación definitiva: faros, cámara, ABS y potencia" sub="pasos, regla y repuestos">
            <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Periodo de análisis">
              <span className="text-sm text-slate-600">Fallas de los últimos</span>
              {[30, 60, 90].map((n) => (
                <button key={n} type="button" aria-pressed={dias === n} onClick={() => setDias(n)}
                  className={`min-h-11 cursor-pointer rounded-lg border px-4 text-sm font-medium transition-colors ${dias === n ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{n} días</button>
              ))}
            </div>
            <div className="grid items-start gap-6 xl:grid-cols-2">
              {PRINCIPALES.map((f) => <Familia key={f} id={f} eventos={eventos.filter((e) => e.familia === f)} stockDe={stockDe} />)}
            </div>
          </Plegable>

          <Plegable titulo="Rutina para que no vuelva a pasar" sub="cada guardia, semana, PM y lunes">
            <div className="grid gap-6 md:grid-cols-2">
              {RUTINA.map(([cuando, quien, items]) => (
                <div key={cuando} className="break-inside-avoid">
                  <h4 className="text-sm font-semibold text-slate-800">{cuando}</h4>
                  <p className="mb-2 text-xs text-slate-500">{quien}</p>
                  <Lista items={items} casillas />
                </div>
              ))}
            </div>
          </Plegable>

          {d.sueltos.length > 0 && (
            <Plegable titulo={`${d.sueltos.length} reportes sin componente reconocido`} sub="no suman riesgo; aquí se ven para que nada se pierda">
              <ul className="space-y-1.5 text-sm text-slate-700">
                {d.sueltos.slice(0, 40).map((x, i) => <li key={i} className="break-words"><span className="tabular-nums text-slate-500">{fmt(x.fecha)}</span> <b className="text-slate-900">{x.equipo}</b> {x.texto.slice(0, 160)}</li>)}
              </ul>
              {d.sueltos.length > 40 && <p className="mt-2 text-xs text-slate-500">Se muestran los 40 más recientes.</p>}
            </Plegable>
          )}

          <Card>
            <CardHeader title="¿Está funcionando?" subtitle="Repeticiones por semana en toda la flota activa" />
            <table className="w-full max-w-xl text-sm">
              <thead><tr className="border-b border-slate-200"><th className={TH}>Falla</th><th className={`${TH} text-right`}>Antes ({fmt(BASE[0])} al {fmt(BASE[1])})</th><th className={`${TH} text-right`}>Desde el {fmt(INICIO)}</th></tr></thead>
              <tbody>
                {avance.map(([f, a, b]) => (
                  <tr key={f} className="border-b border-slate-100 last:border-0">
                    <td className={TD}>{nombreDe(f)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{a.toFixed(1)}</td>
                    <td className={`${TD} text-right tabular-nums font-semibold ${b == null ? 'font-normal text-slate-500' : b <= a / 2 ? 'text-emerald-700' : 'text-slate-900'}`}>{b == null ? 'Falta completar 7 días' : b.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-xs text-slate-500">
              Se cuentan las OT correctivas por lo escrito en el síntoma y el trabajo; si una falla no se registra, aquí parece mejora. En faros no siempre se anota cuál falló, así que la repetición es por equipo.
              Las causas y pasos son criterio técnico: valores, torques y límites, según el manual Volvo o CAT.
            </p>
          </Card>
        </div>
      )}
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Cerrar OT' : 'Registrar trabajo'} safeClose>
        {!form?.id && <p className="mb-4 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">Regístralo cuando empiece el trabajo o al terminarlo. Si marca Aplica DM, cuenta como parada desde la hora de inicio hasta que cierres la OT.</p>}
        <OTForm ot={form} onClose={() => setForm(null)} />
      </Modal>
    </div>
  )
}
