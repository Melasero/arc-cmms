import { useCallback, useMemo, useState } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import PedidosAlmacen, { usePedidos, esUrgente } from '../components/control/PedidosAlmacen'
import MecanicaBacklogs from '../components/control/MecanicaBacklogs'
import NeumaticosCobertura from '../components/control/NeumaticosCobertura'
import Soldadura from '../components/control/Soldadura'
import { usePlanPM } from '../hooks/useMantenimiento'

const DISPONIBLE = ['operativo', 'stand_by']
const TALLER = ['en_mantenimiento', 'inoperativo']
const ESTADOS = [['operativos', 'Solo operativos'], ['todos', 'Todos'], ['fuera', 'Fuera de servicio']]
const irA = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

// Contador de la barra de guardia: al tocarlo baja a su bloque
function Contador({ titulo, destino, partes }) {
  const Tag = destino ? 'button' : 'div'
  return (
    <Tag type={destino ? 'button' : undefined} onClick={destino ? () => irA(destino) : undefined}
      className={`text-left rounded-xl border border-slate-200 bg-white px-3 py-2.5 ${destino ? 'cursor-pointer hover:border-slate-400 hover:shadow-sm transition' : ''}`}>
      <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{titulo}</span>
      <span className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        {partes.map(([n, txt, tono]) => (
          <span key={txt} className="whitespace-nowrap">
            <b className={`text-xl tabular-nums ${n == null ? 'text-slate-300' : n > 0 ? tono : 'text-slate-400'}`}>{n ?? '…'}</b>
            <span className="ml-1 text-xs text-slate-600">{txt}</span>
          </span>
        ))}
      </span>
    </Tag>
  )
}

// Todo contra todo en una sola pantalla: almacén, SOLPED, backlogs, PM, neumáticos y soldadura. Solo lee.
export default function Control() {
  const [filtro, setFiltro] = useState({ estado: 'operativos', equipo: '' })
  const [resu, setResu] = useState({})
  const onResumen = useCallback((k, v) => setResu((r) => (JSON.stringify(r[k]) === JSON.stringify(v) ? r : { ...r, [k]: v })), [])
  const { equipos } = usePlanPM()
  const pedidos = usePedidos().res

  // pasa: filtro de estado + equipo (backlogs, OTs, fisuras); pasaEq: solo equipo (PM y neumáticos ya excluyen fuera de servicio)
  const { pasa, pasaEq } = useMemo(() => {
    const est = new Map(equipos.map((e) => [e.codigo, e.estado]))
    const { estado, equipo } = filtro
    return {
      pasa: (cod) => (equipo ? cod === equipo : estado === 'todos' ? true : estado === 'fuera' ? est.get(cod) === 'fuera_servicio' : est.get(cod) !== 'fuera_servicio'),
      pasaEq: (cod) => !equipo || cod === equipo,
    }
  }, [equipos, filtro])

  const flota = (linea) => {
    const es = equipos.filter((e) => e.linea === linea)
    return `${es.filter((e) => DISPONIBLE.includes(e.estado)).length}/${es.length}`
  }
  const nTaller = equipos.filter((e) => TALLER.includes(e.estado)).length
  const nFuera = equipos.filter((e) => e.estado === 'fuera_servicio').length
  const sinSolped = pedidos ? pedidos.lista.filter((r) => esUrgente(r) && !r.solped).length : null
  const { mec, neu } = resu

  return (
    <div className="space-y-6">
      <PageHeader title="Centro de Control" subtitle="Qué falta, qué pedir y qué ya se puede ejecutar · todo cruzado" />

      <div className="lg:sticky lg:top-0 z-10 -mx-1 px-1 py-2 bg-slate-50/95 backdrop-blur space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Flota disponible</span>
            <span className="mt-1 block text-sm text-slate-800"><b className="text-xl tabular-nums">{flota('blanca')}</b> Blanca · <b className="text-xl tabular-nums">{flota('amarilla')}</b> Amarilla</span>
            <span className="block text-xs text-slate-500">{nTaller} en taller/inoperativo · {nFuera} fuera de servicio</span>
          </div>
          <Contador titulo="Pedir ya" destino="sec-pedir" partes={[[sinSolped, 'sin SOLPED', 'text-red-600']]} />
          <Contador titulo="Backlogs" destino="sec-backlogs" partes={[[mec?.ejecutar, 'listos para ejecutar', 'text-emerald-600'], [mec?.falta7, 'falta pedir > 7 d', 'text-red-600']]} />
          <Contador titulo="PM" destino="sec-pm" partes={[[mec?.pmVenc, 'vencidos', 'text-red-600'], [mec?.pm50, '≤ 50 h', 'text-amber-600'], [mec?.kitsInc, 'kits incompletos', 'text-red-600']]} />
          <Contador titulo="Neumáticos" destino="sec-neu" partes={[[neu?.retiro, 'en retiro', 'text-red-600'], ...(neu?.urgente ? neu.urgente.split(',').map((t) => [1, `PEDIR URGENTE ${t === 'delantero' ? 'delanteros' : 'posteriores'}`, 'text-red-600']) : [])]} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Estado de equipos">
            {ESTADOS.map(([k, txt]) => (
              <button key={k} type="button" aria-pressed={!filtro.equipo && filtro.estado === k} onClick={() => setFiltro({ estado: k, equipo: '' })}
                className={`px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer ${!filtro.equipo && filtro.estado === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{txt}</button>
            ))}
          </div>
          <select aria-label="Equipo" value={filtro.equipo} onChange={(e) => setFiltro((f) => ({ ...f, equipo: e.target.value }))}
            className={`rounded-lg border px-3 py-1.5 text-sm cursor-pointer ${filtro.equipo ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-800' : 'border-slate-200 bg-white text-slate-700'}`}>
            <option value="">Todos los equipos</option>
            {equipos.map((e) => <option key={e.id} value={e.codigo}>{e.codigo}{e.estado === 'fuera_servicio' ? ' (fuera de servicio)' : ''}</option>)}
          </select>
          <span className="text-xs text-slate-500">El estado filtra backlogs, OTs y fisuras. PM y neumáticos nunca incluyen fuera de servicio. Pedir ya y el stock son de toda la flota.</span>
        </div>
      </div>

      <div id="sec-pedir" className="scroll-mt-40"><PedidosAlmacen /></div>
      <MecanicaBacklogs pasa={pasa} pasaEq={pasaEq} onResumen={onResumen} />
      <div id="sec-neu" className="scroll-mt-40"><NeumaticosCobertura pasaEq={pasaEq} filtrado={!!filtro.equipo} onResumen={onResumen} /></div>
      <Soldadura pasa={pasa} />
    </div>
  )
}
