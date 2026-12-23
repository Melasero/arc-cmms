import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Printer, Repeat, Target, Wrench } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, KpiCard, StatusDot } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { useEquipos } from '../hooks/useEquipos'
import { useOrdenes } from '../hooks/useOrdenes'
import { useItemsAlmacen } from '../hooks/useRepuestos'
import { useKpis, DM_META } from '../hooks/useKpis'
import { proxEngrase } from '../hooks/useMantenimiento'
import { eventosFalla, reincidencias, VENTANA } from '../lib/fallasRecurrentes'
import { INICIO, BASE, FAMILIAS, OTRAS, RUTINA, FASES, AMARILLA } from '../lib/planAccion'

const hoyIso = () => new Date().toLocaleDateString('sv')
const haceDias = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv') }
const difDias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
const fmt = (iso) => iso.split('-').reverse().slice(0, 2).join('/')
const diaSemana = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'long' })
const PRINCIPALES = Object.keys(FAMILIAS)
const nombreDe = (f) => FAMILIAS[f]?.corto ?? OTRAS[f]
const etiqueta = (x) => `${nombreDe(x.familia)}${x.pos ? ` P${x.pos}` : ''}`
const veces = (n) => (n === 1 ? '1 vez' : `${n} veces`)
const soloAlfa = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

const TH = 'px-3 py-2 text-left text-xs font-semibold text-slate-500'
const TD = 'px-3 py-2 align-top'

function Lista({ items, casillas }) {
  return (
    <ul className="space-y-1.5 text-sm text-slate-700">
      {items.map((t) => (
        <li key={t} className="flex gap-2">
          {casillas
            ? <span aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 rounded border border-slate-400" />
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

// Plan contra las paradas repetidas. Solo lee: cruza OT, estado de equipos, engrase y stock.
export default function PlanAccion() {
  const [dias, setDias] = useState(60)
  const hoja = useRef(null)
  const eq = useEquipos()
  const ot = useOrdenes()
  const alm = useItemsAlmacen()
  const kpi = useKpis()
  const hoy = hoyIso()

  const flota = useMemo(() => (eq.data ?? []).filter((e) => e.estado !== 'fuera_servicio').sort((a, b) => a.codigo.localeCompare(b.codigo)), [eq.data])
  const volquetes = flota.filter((e) => e.linea === 'blanca')
  const activos = useMemo(() => new Set(flota.map((e) => e.codigo)), [flota])
  const eventos = useMemo(() => eventosFalla(ot.data ?? [], haceDias(dias), activos), [ot.data, dias, activos])
  const casos = useMemo(() => reincidencias(eventos), [eventos])
  // Si no falla hace 14 días se toma como resuelta y sale de la lista
  const abiertos = casos.filter((c) => c.repite > 0 && c.ultima >= haceDias(VENTANA))
  const prioridades = abiertos.filter((c) => FAMILIAS[c.familia]).slice(0, 12)
  const principales = eventos.filter((e) => FAMILIAS[e.familia])
  const repetidas = casos.filter((c) => FAMILIAS[c.familia]).reduce((s, c) => s + c.repite, 0)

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
  const calendario = volquetes.map((e) => ({ e, fecha: proxEngrase(e, eq.data ?? []), casos: abiertos.filter((c) => c.equipo === e.codigo).slice(0, 4) }))
    .sort((a, b) => (a.fecha ?? '9').localeCompare(b.fecha ?? '9'))
  const faseActual = FASES.findIndex((f) => hoy <= f.hasta)
  const cargando = eq.isLoading || ot.isLoading
  const error = eq.error || ot.error || alm.error

  const imprimir = () => {
    const w = window.open('', '_blank', 'width=1000,height=750')
    if (!w) return alert('El navegador bloqueó la ventana. Permite las ventanas emergentes e intenta de nuevo.')
    const css = [...document.querySelectorAll('link[rel=stylesheet],style')].map((n) => (n.href ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML)).join('')
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Plan de acción ${hoy}</title>${css}
      <style>@page{size:A4;margin:10mm}body{background:#fff;zoom:.72;-webkit-print-color-adjust:exact;print-color-adjust:exact}tr{break-inside:avoid}</style></head>
      <body><h1 style="font-size:20px;font-weight:700;margin-bottom:2px">Plan de acción contra paradas</h1><p style="font-size:12px;margin-bottom:12px">ANDAYCHAGUA · ${fmt(hoy)}/${hoy.slice(0, 4)} · datos de los últimos ${dias} días</p>
      <div class="space-y-6">${hoja.current.innerHTML}</div><div style="display:flex;gap:40px;margin-top:60px;font-size:12px">${['Jefe de taller', 'Planner', 'Almacén'].map((x) => `<div style="flex:1;border-top:1px solid #334155;padding-top:4px;text-align:center">${x}</div>`).join('')}</div>
      <script>window.onload = () => window.print()</script></body></html>`)
    w.document.close()
  }

  return (
    <div className="p-4 md:p-5">
      <PageHeader title="Plan de acción" subtitle="Cerrar de una vez las fallas que se repiten, en paradas programadas y no en mina"
        action={<Button onClick={imprimir} disabled={cargando || !!error}><Printer size={16} />Imprimir plan</Button>} />

      <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Periodo de análisis">
        <span className="text-sm text-slate-600">Analizar los últimos</span>
        {[30, 60, 90].map((d) => (
          <button key={d} type="button" aria-pressed={dias === d} onClick={() => setDias(d)}
            className={`min-h-11 cursor-pointer rounded-lg border px-4 text-sm font-medium transition-colors ${dias === d ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{d} días</button>
        ))}
      </div>

      {error && <p role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">No se pudieron leer los datos: {error.message}</p>}
      {cargando ? <p className="text-sm text-slate-500">Leyendo órdenes de trabajo…</p> : (
        <div ref={hoja} className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard icon={Wrench} label="En taller ahora" value={`${parados.length} de ${flota.length}`} sub="sin contar fuera de servicio" tone={parados.length ? 'red' : 'emerald'} />
            <KpiCard icon={Target} label="Disponibilidad del mes" value={kpi.isLoading || kpi.error ? '…' : `${kpi.globales.dm_global ?? '—'}%`} sub={`Meta ${DM_META}%`} tone={kpi.globales?.dm_global >= DM_META ? 'emerald' : 'amber'} />
            <KpiCard icon={AlertTriangle} label={`Fallas en ${dias} días`} value={principales.length} sub="faros, cámara, ABS y potencia" tone="amber" />
            <KpiCard icon={Repeat} label="Volvieron a fallar" value={principales.length ? `${Math.round(repetidas / principales.length * 100)}%` : '—'} sub={`antes de ${VENTANA} días`} tone="red" />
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

          <Card>
            <CardHeader title="Qué atacar primero" subtitle={`Fallas repetidas que siguen activas en los últimos ${VENTANA} días, de la que más volvió a la que menos`} />
            {prioridades.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead><tr className="border-b border-slate-200"><th className={TH}>#</th><th className={TH}>Equipo</th><th className={TH}>Falla</th><th className={TH}>Se atendió</th><th className={TH}>Volvió</th><th className={TH}>Lo último que se hizo</th></tr></thead>
                  <tbody>
                    {prioridades.map((c, i) => (
                      <tr key={c.key} className="border-b border-slate-100 last:border-0">
                        <td className={`${TD} text-slate-500`}>{i + 1}</td>
                        <td className={`${TD} whitespace-nowrap font-semibold text-slate-900`}>{c.equipo}</td>
                        <td className={`${TD} whitespace-nowrap`}>{etiqueta(c)}</td>
                        <td className={`${TD} whitespace-nowrap tabular-nums`}>{veces(c.veces)}</td>
                        <td className={`${TD} whitespace-nowrap tabular-nums font-semibold text-red-600`}>{veces(c.repite)}</td>
                        <td className={`${TD} text-slate-600`}><span className="mr-1 tabular-nums text-slate-500">{fmt(c.ultima)}</span>{c.textos.at(-1).slice(0, 140) || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-sm text-slate-500">Ninguna falla repetida sigue activa.</p>}
          </Card>

          <Card className="break-inside-avoid">
            <CardHeader title="Una parada programada por volquete cada semana" subtitle="2 a 3 horas el mismo día del engrase, con los repuestos separados la tarde anterior" />
            <ul className="divide-y divide-slate-100">
              {calendario.map(({ e, fecha, casos: cs }) => (
                <li key={e.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5 text-sm">
                  <span className="w-36 shrink-0 font-medium text-slate-700">{fecha ? `${diaSemana(fecha)} ${fmt(fecha)}` : 'Antes de salir'}</span>
                  <b className="w-16 shrink-0 whitespace-nowrap text-slate-900">{e.codigo}</b>
                  <span className="min-w-0 flex-1 basis-56 text-slate-700">{cs.length ? `Cerrar: ${cs.map(etiqueta).join(', ')}` : 'Solo revisión semanal'}</span>
                </li>
              ))}
            </ul>
          </Card>

          <div className="grid items-start gap-6 xl:grid-cols-2">
            {PRINCIPALES.map((f) => <Familia key={f} id={f} eventos={eventos.filter((e) => e.familia === f)} stockDe={stockDe} />)}
          </div>

          <Card className="break-inside-avoid">
            <CardHeader title="Rutina para que no vuelva a pasar" />
            <div className="grid gap-6 md:grid-cols-2">
              {RUTINA.map(([cuando, quien, items]) => (
                <div key={cuando} className="break-inside-avoid">
                  <h4 className="text-sm font-semibold text-slate-800">{cuando}</h4>
                  <p className="mb-2 text-xs text-slate-500">{quien}</p>
                  <Lista items={items} casillas />
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Línea amarilla" subtitle="PM cada 250 h y engrase cada 3 días" />
            <div className="grid gap-6 lg:grid-cols-3">
              {AMARILLA.map(([cod, nombre, items]) => (
                <div key={cod} className="break-inside-avoid">
                  <h4 className="mb-2 text-sm font-semibold text-slate-800">{cod} · {nombre}</h4>
                  <Lista items={items} />
                </div>
              ))}
            </div>
          </Card>

          <Card className="break-inside-avoid">
            <CardHeader title="Cronograma" subtitle={`Inicio ${fmt(INICIO)}. Las metas son propuestas: ajústalas con tu equipo`} />
            <div className="space-y-5">
              {FASES.map((f, i) => (
                <div key={f.titulo} className="break-inside-avoid">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-slate-800">{f.titulo}</h4>
                    <span className="text-xs text-slate-500">hasta el {fmt(f.hasta)}</span>
                    {i === faseActual && <StatusDot tone="sky">En curso</StatusDot>}
                  </div>
                  <p className="mb-2 text-sm text-slate-600">Meta: {f.meta}</p>
                  <Lista items={f.tareas.map(([t, r]) => `${t} (${r})`)} casillas />
                </div>
              ))}
            </div>
          </Card>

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
    </div>
  )
}
