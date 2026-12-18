import { useEffect, useState } from 'react'
import { useEquipos, useMarcarOperativo } from '../hooks/useEquipos'

const local = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) }
const hm = (d) => new Date(d).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
const dur = (ms) => {
  const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24
  return d ? `${d} d ${h} h` : `${h} h ${m % 60} min`
}

// Tablero en vivo: operativo / no operativo. Marcar cambia el estado real del equipo (cuenta en la DM).
export default function OperativosEnVivo({ puedeMarcar = false }) {
  const { data = [], isLoading } = useEquipos({ refetchInterval: 30_000 })
  const [ahora, setAhora] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(t) }, [])

  const lista = data.filter(e => e.estado !== 'fuera_servicio')
    .sort((a, b) => (a.estado === 'operativo') - (b.estado === 'operativo') || (a.codigo || '').localeCompare(b.codigo || ''))
  const ok = lista.filter(e => e.estado === 'operativo').length
  const reloj = new Date(ahora)

  return (
    <section className="flex flex-col gap-4">
      <div className="rounded-2xl bg-slate-950 px-4 py-4 text-white shadow">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-400">
          <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" /></span>
          En vivo
        </div>
        <div className="mt-1 text-5xl font-black tabular-nums tracking-tight">{reloj.toLocaleTimeString('es-PE', { hour12: false })}</div>
        <div className="text-sm capitalize text-slate-400">{reloj.toLocaleDateString('es-PE', { weekday: 'long', day: '2-digit', month: 'long' })}</div>
        <div className="mt-3 flex gap-2 text-sm font-bold">
          <span className="rounded-lg bg-emerald-600 px-3 py-1.5 tabular-nums">{ok} operativos</span>
          <span className="rounded-lg bg-red-600 px-3 py-1.5 tabular-nums">{lista.length - ok} no operativos</span>
        </div>
      </div>
      {isLoading && <p className="text-center text-slate-500">Cargando…</p>}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {lista.map(e => <Tarjeta key={e.id} e={e} ahora={ahora} puedeMarcar={puedeMarcar} />)}
      </ul>
    </section>
  )
}

function Tarjeta({ e, ahora, puedeMarcar }) {
  const marcar = useMarcarOperativo()
  const [abierto, setAbierto] = useState(false)
  const [hora, setHora] = useState('')
  const [motivo, setMotivo] = useState('')
  const [err, setErr] = useState('')
  const op = e.estado === 'operativo'
  const sb = e.estado === 'stand_by'
  const abrir = () => { setHora(local(new Date())); setMotivo(''); setErr(''); setAbierto(true) }
  const confirmar = () => marcar.mutate({ equipo: e, operativo: !op, hora, motivo }, {
    onSuccess: () => setAbierto(false), onError: x => setErr(x.message),
  })

  return (
    <li className={`rounded-2xl border-2 px-4 py-3 shadow-sm ${op ? 'border-emerald-500 bg-emerald-50' : sb ? 'border-amber-400 bg-amber-50' : 'border-red-500 bg-red-50'}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-2xl font-black text-slate-900">{e.codigo}</p>
          <p className="truncate text-xs text-slate-500">{e.tipo || e.nombre}</p>
        </div>
        <span className={`shrink-0 rounded-lg px-2.5 py-1 text-sm font-black text-white ${op ? 'bg-emerald-600' : sb ? 'bg-amber-500' : 'bg-red-600'}`}>
          {op ? 'OPERATIVO' : sb ? 'STAND BY' : 'NO OPERATIVO'}
        </span>
      </div>
      {!op && !sb && e.inoperativo_desde && (
        <p className="mt-1 text-sm text-red-800">
          Desde <b className="tabular-nums">{hm(e.inoperativo_desde)}</b> · <b className="tabular-nums">{dur(ahora - new Date(e.inoperativo_desde))}</b>
        </p>
      )}
      {!op && e.motivo_inop && <p className="mt-0.5 text-sm text-slate-700">Motivo: {e.motivo_inop}</p>}

      {puedeMarcar && !abierto && (
        <button type="button" onClick={abrir}
          className={`mt-2 w-full rounded-lg border px-3 py-2 text-sm font-bold ${op ? 'border-red-300 bg-white text-red-700 active:bg-red-50' : 'border-emerald-300 bg-white text-emerald-700 active:bg-emerald-50'}`}>
          {op ? 'Marcar NO operativo' : 'Marcar OPERATIVO'}
        </button>
      )}
      {abierto && (
        <div className="mt-2 flex flex-col gap-2 rounded-xl bg-white p-3">
          <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
            {op ? 'No operativo desde' : 'Operativo desde'}
            <input type="datetime-local" value={hora} max={local(new Date())} onChange={ev => setHora(ev.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-base" />
          </label>
          {op && (
            <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
              Motivo (opcional)
              <input value={motivo} onChange={ev => setMotivo(ev.target.value)} placeholder="Ej. falla dirección"
                className="rounded-lg border border-slate-300 px-3 py-2 text-base font-normal" />
            </label>
          )}
          {err && <p className="text-sm text-red-700">{err}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setAbierto(false)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">Cancelar</button>
            <button type="button" onClick={confirmar} disabled={!hora || marcar.isPending}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold text-white disabled:opacity-60 ${op ? 'bg-red-600' : 'bg-emerald-600'}`}>
              {marcar.isPending ? 'Guardando…' : 'Confirmar'}
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
