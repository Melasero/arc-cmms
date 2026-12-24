// Centro de Control · cobertura de neumáticos: stock nuevo vs llantas en retiro / por llegar a retiro (solo lectura)
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, CircleDot, FileSpreadsheet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Card, CardHeader, KpiCard, TONOS } from '../ui/Card'
import { NEU_PARAMS, cocadaNueva, minCocada, rendimientoPos, useNeuStock } from '../../hooks/useNeumaticos'
import { bajarExcel, sello } from '../../lib/excelControl'
import { TIPOS_LLANTA } from '../../lib/pedidos'

const POS = Array.from({ length: 10 }, (_, i) => ({ label: `P${i + 1}`, keyE: `p${i + 1}e`, keyI: `p${i + 1}i` }))
const N_NEU = { motoniveladora: 6, minicargador: 4, tractor: 0 } // el tractor va sobre cadenas
const claseDe = (tipo) => tipo?.toLowerCase().replace(/\s/g, '')
const tipoLlanta = (clase, label) => (TIPOS_LLANTA[clase] ? clase : label === 'P1' || label === 'P2' ? 'delantero' : 'posterior')
const COLS = 'equipo_id,fecha,horometro,' + POS.map(p => `${p.keyE},${p.keyI}`).join(',')
const DIAS_VIEJO = 30
const HOY = () => new Date().toISOString().slice(0, 10)
const diasEntre = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5)

export function useCoberturaData() {
  return useQuery({
    queryKey: ['neu_cobertura'],
    queryFn: async () => {
      const [h, e] = await Promise.all([
        supabase.from('neu_cocada').select(COLS).order('fecha', { ascending: true }),
        supabase.from('equipos').select('id,codigo,tipo,estado'),
      ])
      if (h.error) throw h.error
      if (e.error) throw e.error
      return { historial: h.data ?? [], equipos: e.data ?? [] }
    },
  })
}

const mediana = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }

// Calcula todas las llantas montadas de equipos con medición y no fuera de servicio
export function calcular(historial, equipos, hoy = HOY()) {
  const porEq = {}
  for (const r of historial) (porEq[r.equipo_id] ??= []).push(r)
  const llantas = []
  const viejas = []
  const sinMedicion = []
  const sinPos = [] // posiciones que faltaron en la última medición
  for (const eq of equipos) {
    const filas = porEq[eq.id]
    const clase = claseDe(eq.tipo), pos = POS.slice(0, N_NEU[clase] ?? 10)
    if (eq.estado === 'fuera_servicio' || !pos.length) continue
    if (!filas?.length) { sinMedicion.push(eq.codigo); continue }
    const ult = filas[filas.length - 1]
    const edad = diasEntre(ult.fecha, hoy)
    if (edad > DIAS_VIEJO) viejas.push({ codigo: eq.codigo, fecha: ult.fecha, edad })
    const faltan = pos.filter(p => minCocada(ult[p.keyE], ult[p.keyI]) == null).map(p => p.label)
    if (faltan.length) sinPos.push({ codigo: eq.codigo, faltan })
    for (const p of pos) {
      const mm = minCocada(ult[p.keyE], ult[p.keyI])
      if (mm == null) continue
      const r = rendimientoPos(filas, p.keyE, p.keyI, cocadaNueva(p.label))
      llantas.push({ codigo: eq.codigo, label: p.label, tipo: tipoLlanta(clase, p.label), mm, edad, fecha: ult.fecha, porMm: r?.porMm ?? null })
    }
  }
  // tasa de flota (días por mm) por tipo: mediana de las llantas con historial propio
  const tasa = {}
  for (const t of Object.keys(TIPOS_LLANTA)) tasa[t] = mediana(llantas.filter(l => l.tipo === t && l.porMm).map(l => l.porMm))
  for (const l of llantas) {
    l.propia = !!l.porMm
    const ritmo = l.porMm ?? tasa[l.tipo]
    l.dias = l.mm <= NEU_PARAMS.retiro ? 0 : ritmo ? Math.max(0, Math.round((l.mm - NEU_PARAMS.retiro) * ritmo - l.edad)) : null
  }
  return { llantas, viejas, tasa, sinMedicion, sinPos }
}

export function resumen(llantas, tipo, stock, pasaEq = () => true) {
  const ls = llantas.filter(l => l.tipo === tipo)
  const retiro = ls.filter(l => l.mm <= NEU_PARAMS.retiro).length
  const alerta = ls.filter(l => l.mm > NEU_PARAMS.retiro && l.mm <= NEU_PARAMS.alerta).length
  const p30 = ls.filter(l => l.mm > NEU_PARAMS.retiro && l.dias != null && l.dias <= 30).length
  const p60 = ls.filter(l => l.mm > NEU_PARAMS.retiro && l.dias != null && l.dias <= 60).length
  const pedir = Math.max(0, retiro + p60 - stock)
  const tono = retiro + p30 > stock ? 'red' : retiro + p60 > stock ? 'amber' : 'emerald'
  const todas = ls.filter(l => pasaEq(l.codigo) && (l.mm <= NEU_PARAMS.alerta || (l.dias != null && l.dias <= 60)))
    .sort((a, b) => (a.dias ?? 999) - (b.dias ?? 999) || a.mm - b.mm)
  return { montadas: ls.length, sinRitmo: ls.every(l => l.dias == null), retiro, alerta, p30, p60, pedir, tono, todas, criticas: todas.slice(0, 12), retiroEq: ls.filter(l => pasaEq(l.codigo) && l.mm <= NEU_PARAMS.retiro).length }
}

export const mensaje = (titulo, info) => info.sinRitmo ? `${info.montadas ? 'Sin llantas en retiro. Falta otra medición para proyectar' : 'Sin medición de'} ${titulo.toLowerCase()}` : info.tono === 'emerald' ? `Stock cubre ${titulo.toLowerCase()}` : info.pedir > 0 ? `PEDIR ${info.tono === 'red' ? 'URGENTE' : 'PRONTO'}: ${info.pedir} ${titulo.toLowerCase()}` : `Stock justo para ${titulo.toLowerCase()}`
const tituloDe = (t) => TIPOS_LLANTA[t].titulo

// Hoja del reporte de guardia: todas las llantas en alerta o retiro (sin el tope de 12) y el stock
export const filasNeu = (bloques, stock, vencidas = [], sinMed = []) => [
  ['Equipo', 'Posición', 'Tipo', 'mm', 'Días a retiro', 'Semáforo'],
  ...bloques.flatMap(({ t, info }) => info.todas.map(l => [l.codigo, l.label, t, l.mm,
    l.mm <= NEU_PARAMS.retiro ? 0 : l.dias ?? 's/d',
    l.mm <= NEU_PARAMS.retiro ? 'RETIRO' : l.mm <= NEU_PARAMS.alerta ? 'ALERTA' : 'Llega a retiro ≤ 60 d'])),
  [],
  ['Stock', 'Stock nuevo', 'En retiro', 'Llegan a retiro 30 d', 'Llegan a retiro 60 d', 'Necesidad 60 d', 'Sugerido a pedir', 'Mensaje'],
  ...bloques.map(({ t, info }) => [tituloDe(t), stock?.[t]?.cantidad ?? 0, info.retiro, info.p30, info.p60, info.retiro + info.p60, info.pedir, mensaje(tituloDe(t), info)]),
  ...(vencidas.length ? [[], [`Mediciones con más de ${DIAS_VIEJO} días`], ['Equipo', 'Última medición', 'Días', 'Llantas en alerta o retiro'], ...vencidas.map(v => [v.codigo, v.fecha, v.edad, v.criticas])] : []),
  ...(sinMed.length ? [[], ['Equipos sin medición'], ...sinMed.map(c => [c])] : []),
]
const enlace = (cod) => `/neumaticos?equipo=${encodeURIComponent(cod)}`

function Bloque({ titulo, tipo, stock, info, tasa, filtrado }) {
  const [verTodas, setVerTodas] = useState(false)
  const filas = verTodas ? info.todas : info.criticas
  const t = TONOS[info.tono]
  const Icon = info.tono === 'emerald' ? CheckCircle2 : AlertTriangle
  const msg = mensaje(titulo, info)
  return (
    <Card>
      <CardHeader title={titulo} subtitle={`${info.montadas} llantas montadas en equipos con medición`} />
      <div className={`rounded-xl border ${t.border} ${t.bg} p-4 mb-4`}>
        <div className={`flex items-center gap-2 text-xl font-bold ${t.txt}`}><Icon size={22} />{msg}</div>
        <p className="text-xs text-slate-600 mt-1">
          Necesidad 60 días = {info.retiro} en retiro + {info.p60} que llegan a {NEU_PARAMS.retiro} mm en 60 d = {info.retiro + info.p60}; stock nuevo {stock ?? '—'}
          {' '}→ pedir {info.pedir}. {info.tono === 'red' ? `Con solo 30 días ya faltan (${info.retiro + info.p30} > ${stock ?? 0}).` : ''}
        </p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-3">
        <KpiCard icon={CircleDot} label="Stock nuevo" value={stock ?? '—'} tone="sky" />
        <KpiCard icon={AlertTriangle} label={`En retiro (≤${NEU_PARAMS.retiro} mm)`} value={info.retiro} tone="red" alert={info.retiro > 0} />
        <KpiCard icon={AlertTriangle} label={`En alerta (≤${NEU_PARAMS.alerta} mm)`} value={info.alerta} tone="amber" />
        <KpiCard label="Llegan a retiro en 30 d" value={info.p30} tone="amber" />
        <KpiCard label="Llegan a retiro en 60 d" value={info.p60} tone="amber" />
        <KpiCard label="Sugerido a pedir" value={info.pedir} tone={info.tono} alert={info.pedir > 0} />
      </div>
      <p className="text-[11px] text-slate-500 mb-3">
        Ritmo de desgaste: el propio de cada llanta si tiene historial; si no, promedio de flota {tasa ? `(${tasa.toFixed(1)} días/mm, mediana de ${titulo.toLowerCase()})` : '(sin datos suficientes: no se proyecta)'}.
      </p>
      {info.todas.length > 12 && (
        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 mb-2 w-fit" role="group" aria-label="Llantas a mostrar">
          {[[false, 'Top 12'], [true, `Ver todas (${info.todas.length})`]].map(([v, txt]) => (
            <button key={txt} type="button" aria-pressed={verTodas === v} onClick={() => setVerTodas(v)}
              className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${verTodas === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{txt}</button>
          ))}
        </div>
      )}
      {filas.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500 border-b border-slate-200"><th className="py-1 pr-2">Equipo</th><th className="pr-2">Pos.</th><th className="pr-2">mm</th><th className="pr-2">Días a retiro</th><th>Ritmo</th></tr></thead>
            <tbody>
              {filas.map(l => (
                <tr key={l.codigo + l.label} className="border-b border-slate-100">
                  <td className="py-1 pr-2 font-medium text-slate-800 whitespace-nowrap">
                    <Link to={enlace(l.codigo)} className="hover:underline">{l.codigo}</Link>
                    {l.edad > DIAS_VIEJO && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-700">dato de {l.edad} d</span>}
                  </td>
                  <td className="pr-2">{l.label}</td>
                  <td className={`pr-2 font-semibold tabular-nums ${l.mm <= NEU_PARAMS.retiro ? 'text-red-600' : 'text-amber-600'}`}>{l.mm}</td>
                  <td className="pr-2 tabular-nums">{l.mm <= NEU_PARAMS.retiro ? 'YA en retiro' : l.dias != null ? `~${l.dias} d` : 's/d'}</td>
                  <td className="text-slate-500">{l.propia ? 'propio' : 'flota'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="text-xs text-slate-500">Sin llantas críticas{filtrado ? ' en este equipo' : ''}.</p>}
    </Card>
  )
}

export default function NeumaticosCobertura({ pasaEq, filtrado = false, onResumen, onHoja, sufijo = '' }) {
  const { data, isLoading, error } = useCoberturaData()
  const { data: stock } = useNeuStock()
  const calc = useMemo(() => (data ? calcular(data.historial, data.equipos) : null), [data])
  const bloques = useMemo(() => calc && Object.keys(TIPOS_LLANTA).map(t => ({ t, info: resumen(calc.llantas, t, stock?.[t]?.cantidad ?? 0, pasaEq) })), [calc, stock, pasaEq])
  const retiro = bloques?.reduce((s, b) => s + b.info.retiroEq, 0), urgente = bloques?.filter(b => b.info.tono === 'red' && b.info.pedir > 0).map(b => b.t).join(',')
  // Mediciones vencidas (> 30 d) y equipos sin medición, con el filtro de equipo
  const vencidas = useMemo(() => calc ? calc.viejas.filter(v => pasaEq(v.codigo))
    .map(v => ({ ...v, criticas: calc.llantas.filter(l => l.codigo === v.codigo && l.mm <= NEU_PARAMS.alerta).length }))
    .sort((a, b) => b.edad - a.edad) : [], [calc, pasaEq])
  const sinMed = useMemo(() => (calc ? calc.sinMedicion.filter(c => pasaEq(c)).sort() : []), [calc, pasaEq])
  const sinPos = calc?.sinPos.filter(s => pasaEq(s.codigo)) ?? []
  const nVenc = calc ? vencidas.length : undefined, nSin = calc ? sinMed.length : undefined
  useEffect(() => { onResumen?.('neu', bloques ? { retiro, urgente, nVenc, nSin } : null) }, [onResumen, bloques, retiro, urgente, nVenc, nSin])
  const [verVencidas, setVerVencidas] = useState(false)
  const filas = useMemo(() => bloques && filasNeu(bloques, stock, vencidas, sinMed), [bloques, stock, vencidas, sinMed])
  useEffect(() => { if (filas) onHoja?.('neu', filas) }, [onHoja, filas])

  if (isLoading) return <Card><p className="text-sm text-slate-500">Calculando cobertura de neumáticos…</p></Card>
  if (error || !calc) return <Card><p className="text-sm text-red-600">No se pudo cargar la cobertura de neumáticos.</p></Card>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">{filtrado ? 'Semáforo y stock: toda la flota. La tabla de llantas críticas muestra solo el equipo elegido. ' : ''}No aplica a fuera de servicio.</p>
        <button type="button" onClick={() => bajarExcel([{ sheet: 'Neumáticos críticos', filas }], `Neumaticos_${sello()}${sufijo}.xlsx`)} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"><FileSpreadsheet size={14} />Excel neumáticos (todas)</button>
      </div>
      {sinPos.length > 0 && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"><AlertTriangle size={16} className="shrink-0" />Faltó medir: {sinPos.map(s => `${s.codigo} ${s.faltan.join(', ')}`).join(' · ')}</p>
      )}
      {(vencidas.length > 0 || sinMed.length > 0) && (
        <Card className="!border-amber-200 !bg-amber-50">
          <button type="button" onClick={() => setVerVencidas(v => !v)} aria-expanded={verVencidas}
            className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer">
            <span className="text-sm font-semibold text-amber-800 flex items-center gap-2"><AlertTriangle size={16} />
              Mediciones &gt; {DIAS_VIEJO} días: {vencidas.length} equipo{vencidas.length === 1 ? '' : 's'}{sinMed.length ? ` · ${sinMed.length} sin medición` : ''}</span>
            <span className="text-xs text-amber-700">{verVencidas ? 'Ocultar ▴' : 'Ver qué mandar a medir ▾'}</span>
          </button>
          {verVencidas && (
            <div className="mt-3 space-y-3">
              {vencidas.length > 0 && (
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-slate-500 border-b border-amber-200"><th className="py-1 pr-2">Equipo</th><th className="pr-2">Última medición</th><th className="pr-2">Días</th><th>Llantas en alerta o retiro</th></tr></thead>
                  <tbody>
                    {vencidas.map(v => (
                      <tr key={v.codigo} className="border-b border-amber-100">
                        <td className="py-1 pr-2 font-medium"><Link to={enlace(v.codigo)} className="hover:underline">{v.codigo}</Link></td>
                        <td className="pr-2">{v.fecha}</td>
                        <td className="pr-2 font-semibold tabular-nums text-amber-700">{v.edad} d</td>
                        <td className={`tabular-nums ${v.criticas ? 'font-semibold text-red-600' : 'text-slate-500'}`}>{v.criticas}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {sinMed.length > 0 && <p className="text-xs text-slate-700"><b>Sin ninguna medición:</b> {sinMed.join(' · ')}</p>}
              <p className="text-[11px] text-slate-500">Con dato viejo la proyección de días a retiro puede ser optimista.</p>
            </div>
          )}
        </Card>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {bloques.map(({ t, info }) => (
          <Bloque key={t} titulo={tituloDe(t)} tipo={t} stock={stock?.[t]?.cantidad} info={info} tasa={calc.tasa[t]} filtrado={filtrado} />
        ))}
      </div>
      <p className="text-[11px] text-slate-500">Última medición por equipo: {[...new Set(calc.llantas.map(l => `${l.codigo} ${l.fecha}`))].join(' · ')}</p>
    </div>
  )
}
