// Centro de Control · sección Soldadura (solo lectura)
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Flame, AlertTriangle, Package, Wrench, ClipboardCheck } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSalidas } from '../../hooks/useRepuestos'
import { useBacklogs } from '../../hooks/useBacklogs'
import { useObservaciones } from '../../hooks/useObservaciones'
import { Card, CardHeader, KpiCard, StatusDot } from '../ui/Card'
import { Badge } from '../ui/Badge'

const TERMINOS = ['soldadura', 'electrodo', 'cellocord', 'supercito', 'soldexa', 'disco de corte', 'disco de desbaste', 'esmeril', 'oxigeno', 'acetileno', 'penetrante', 'revelador']
const FILTRO_OR = TERMINOS.map(t => `descripcion.ilike.%${t}%`).join(',')
const RE_TEXTO = /SOLD|FISUR|RAJAD|GRIET|TOLVA|CHASIS|BASTIDOR|PLANCHA|REFUERZO/i
const RE_EXCLUIR = /VALVULA|VÁLVULA|PASTILLA|EMBRAGUE|FRENO|MANGUERA|TERMINAL|PORTA\s?ELECTRODO|HISPERO|BOQUILLA|ESTA[ÑN]O|FR[IÍ]O|ESCOBILLA/i

const GRUPOS = [
  { id: '6011', label: 'Raíz · Cellocord 6011', re: /6011|CELLO/i },
  { id: '7018', label: 'Relleno · Supercito 7018', re: /7018|SUPERCITO|70\/18/i },
  { id: 'discos', label: 'Discos de corte / desbaste', re: /DISCO|ESMERIL/i },
  { id: 'gases', label: 'Gases (oxígeno / acetileno)', re: /OXIGENO|ACETILENO/i },
  { id: 'tintes', label: 'Líquidos penetrantes', re: /PENETRANTE|REVELADOR/i },
  { id: 'otros', label: 'Otros', re: /./ },
]
const grupoDe = (d) => GRUPOS.find(g => g.re.test(d ?? '')) ?? GRUPOS[GRUPOS.length - 1]
// Los tipos cuya ausencia se avisa; el resto (gases, otros) es informativo
const BASICOS = ['6011', '7018', 'discos', 'tintes']

const hoyISO = () => new Date().toISOString().slice(0, 10)
const diasDesde = (f) => Math.max(0, Math.floor((Date.now() - new Date(f).getTime()) / 86400000))
const num = (n) => (Math.round(n * 10) / 10).toLocaleString('es-PE')

function useConsumibles() {
  return useQuery({
    queryKey: ['control', 'soldadura-consumibles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('repuestos_gds')
        .select('codigo,codigo_norm,descripcion,stock_gds,ubicacion,en_almacen').or(FILTRO_OR)
      if (error) throw error
      return data ?? []
    },
    staleTime: 5 * 60 * 1000,
  })
}

export default function Soldadura({ pasa = () => true }) {
  const { data: filas = [], isLoading } = useConsumibles()
  const { data: salidas = [] } = useSalidas()
  const { data: backlogs = [] } = useBacklogs()
  const { data: obs = [] } = useObservaciones(null)

  const consumibles = useMemo(() => {
    const desde = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
    const neto = new Map()
    for (const s of salidas) {
      const f = s.fecha ?? s.created_at?.slice(0, 10)
      if (s.anulado || !f || f < desde) continue
      for (const i of s.items ?? []) {
        const k = i.codigo_norm
        if (!k) continue
        neto.set(k, (neto.get(k) ?? 0) + (Number(i.despachado) || 0) - (Number(i.devuelto) || 0))
      }
    }
    const items = filas
      .filter(r => r.en_almacen && !RE_EXCLUIR.test(r.descripcion ?? '') && TERMINOS.some(t => (r.descripcion ?? '').toLowerCase().includes(t)))
      .map(r => {
        const consumo = Math.max(0, neto.get(r.codigo_norm) ?? 0)
        const stock = Number(r.stock_gds) || 0
        return { ...r, stock, consumo, cobertura: consumo > 0 ? stock / (consumo / 30) : null, grupo: grupoDe(r.descripcion).id }
      })
    const grupos = GRUPOS.map(g => {
      const its = items.filter(i => i.grupo === g.id).sort((a, b) => b.stock - a.stock)
      const stock = its.reduce((s, i) => s + i.stock, 0)
      const consumo = its.reduce((s, i) => s + i.consumo, 0)
      return { ...g, items: its, stock, consumo, cobertura: consumo > 0 ? stock / (consumo / 30) : null, sugerido: Math.ceil(consumo * 1.5) }
    }).filter(g => g.items.length > 0 || BASICOS.includes(g.id))
    const faltan = BASICOS.map(id => grupos.find(g => g.id === id)).filter(g => g && !g.items.some(i => i.stock > 0)).map(g => g.label)
    const sinConsumo = grupos.every(g => g.consumo === 0)
    return { grupos, faltan, sinConsumo }
  }, [filas, salidas])

  const abiertos = useMemo(() => {
    const porEquipo = new Map()
    const add = (eq, it) => {
      const k = eq?.codigo ?? '—'
      const x = porEquipo.get(k) ?? { codigo: k, items: [] }
      x.items.push(it)
      porEquipo.set(k, x)
    }
    for (const b of backlogs) {
      if (b.estado === 'resuelto' || b.estado === 'cancelado' || !RE_TEXTO.test(b.descripcion ?? '')) continue
      add(b.equipo, { tipo: 'backlog', id: b.id, texto: b.descripcion, dias: diasDesde(b.fecha ?? b.created_at), estado: b.estado })
    }
    for (const o of obs) {
      if (o.levantada || !(o.area === 'soldadura' || (!o.area && RE_TEXTO.test(o.descripcion ?? '')))) continue
      add(o.equipo, { tipo: 'obs', id: o.id, texto: o.descripcion, dias: diasDesde(o.fecha ?? o.created_at) })
    }
    const lista = [...porEquipo.values()].filter(e => pasa(e.codigo === '—' ? null : e.codigo)).sort((a, b) => b.items.length - a.items.length || a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))
    return { lista, total: lista.reduce((s, e) => s + e.items.length, 0), repetitivos: lista.filter(e => e.items.length >= 2).length }
  }, [backlogs, obs, pasa])

  const g6011 = consumibles.grupos.find(g => g.id === '6011')
  const g7018 = consumibles.grupos.find(g => g.id === '7018')
  const kgElectrodos = (g6011?.stock ?? 0) + (g7018?.stock ?? 0)

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard icon={Flame} label="Electrodos en almacén" value={`${num(kgElectrodos)} kg`} sub="6011 + 7018" tone={kgElectrodos < 40 ? 'amber' : 'emerald'} />
        <KpiCard icon={AlertTriangle} label="Fisuras / trabajos abiertos" value={abiertos.total} sub={`${abiertos.lista.length} equipos`} tone={abiertos.total ? 'red' : 'emerald'} />
        <KpiCard icon={Wrench} label="Equipos con fisura repetitiva" value={abiertos.repetitivos} sub="2 o más abiertas" tone={abiertos.repetitivos ? 'red' : 'emerald'} alert={abiertos.repetitivos > 0} />
      </div>

      <Card>
        <CardHeader title="Consumibles de soldadura en almacén" subtitle="Stock actual, consumo de los últimos 30 días (despachado − devuelto, vales no anulados) y cobertura" />
        {consumibles.faltan.length > 0 && !isLoading && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
            NO HAY EN ALMACÉN: {consumibles.faltan.join(', ')}
          </div>
        )}
        {isLoading ? <p className="text-sm text-slate-500">Cargando…</p> : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {consumibles.grupos.map(g => (
              <div key={g.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><Package size={14} className="text-slate-500" />{g.label}</p>
                  {g.stock === 0 ? <StatusDot tone="red">Sin stock</StatusDot>
                    : g.cobertura == null ? <StatusDot tone="slate">Sin consumo</StatusDot>
                    : <StatusDot tone={g.cobertura < 15 ? 'red' : g.cobertura < 30 ? 'amber' : 'emerald'}>{Math.round(g.cobertura)} días</StatusDot>}
                </div>
                {g.items.length === 0 ? <p className="text-xs text-slate-500">Sin ítems en almacén.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead><tr className="text-slate-500 text-left"><th className="font-medium pb-1">Descripción</th><th className="font-medium pb-1 text-right">Stock</th><th className="font-medium pb-1 text-right">Cons. 30d</th><th className="font-medium pb-1 text-right">Cobertura</th></tr></thead>
                      <tbody>
                        {g.items.map(i => (
                          <tr key={i.codigo} className="border-t border-slate-100">
                            <td className="py-1 pr-2 text-slate-700">{i.descripcion}{i.ubicacion && <span className="text-slate-400"> · {i.ubicacion}</span>}</td>
                            <td className={`py-1 text-right tabular-nums font-semibold ${i.stock === 0 ? 'text-red-600' : 'text-slate-800'}`}>{num(i.stock)}</td>
                            <td className="py-1 text-right tabular-nums text-slate-600">{num(i.consumo)}</td>
                            <td className="py-1 text-right tabular-nums text-slate-600">{i.cobertura == null ? '—' : `${Math.round(i.cobertura)} d`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Fisuras y trabajos de soldadura abiertos" subtitle="Backlogs y observaciones abiertas por equipo (texto: soldadura, fisura, rajadura, tolva, chasis…)"
          action={<div className="flex gap-3 text-xs font-medium text-sky-600"><Link to="/backlogs">Backlogs</Link><Link to="/observaciones">Observaciones</Link></div>} />
        {abiertos.lista.length === 0 ? <p className="text-sm text-slate-500">Sin fisuras ni trabajos de soldadura abiertos.</p> : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {abiertos.lista.map(e => (
              <div key={e.codigo} className={`rounded-lg border p-3 ${e.items.length >= 2 ? 'border-red-200 bg-red-50' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-semibold text-slate-800">{e.codigo}</p>
                  {e.items.length >= 2 ? <StatusDot tone="red">{e.items.length} abiertas · fisura repetitiva</StatusDot> : <StatusDot tone="amber">1 abierta</StatusDot>}
                </div>
                <ul className="space-y-1.5">
                  {e.items.map(i => (
                    <li key={`${i.tipo}${i.id}`} className="text-xs text-slate-700 flex gap-2">
                      <Badge value={i.tipo === 'backlog' ? (i.estado ?? 'backlog') : 'observación'} label={i.tipo === 'backlog' ? 'Backlog' : 'Obs.'} />
                      <span className="min-w-0 flex-1 break-words line-clamp-2">{i.texto}</span>
                      <span className="shrink-0 tabular-nums text-slate-500">{i.dias} d</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Plan de soldadura" subtitle="Guía para el supervisor" />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-sm">
          {[
            ['Inspección semanal', 'Tolva, chasis, soportes de tolva y pines de volteo con tintes penetrantes (limpiador, penetrante, revelador).'],
            ['Detener la fisura', 'Hacer agujero de parada en la punta de la fisura antes de soldar.'],
            ['Procedimiento', 'Biselar, precalentar, raíz con 6011 y relleno con 7018.'],
            ['Registro', 'Cada fisura se registra como backlog con foto y ubicación.'],
          ].map(([t, d]) => (
            <div key={t} className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <p className="font-semibold text-slate-800 flex items-center gap-1.5 mb-1"><ClipboardCheck size={14} className="text-sky-600" />{t}</p>
              <p className="text-xs text-slate-600">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-semibold text-slate-800 mb-1">Stock mínimo sugerido de electrodos</p>
          {consumibles.sinConsumo ? (
            <p className="text-xs text-amber-700">Sin salidas registradas en 30 días — registrar los vales de soldadura.</p>
          ) : (
            <ul className="text-xs text-slate-700 space-y-0.5">
              {[g6011, g7018].filter(Boolean).map(g => (
                <li key={g.id}>{g.label}: mínimo <b>{num(g.sugerido)} kg</b> (45 días de consumo) · stock actual {num(g.stock)} kg{g.stock < g.sugerido && <span className="text-red-600 font-semibold"> · reponer {num(g.sugerido - g.stock)} kg</span>}</li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  )
}
