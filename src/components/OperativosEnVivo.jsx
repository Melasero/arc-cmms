import { useEffect, useRef, useState } from 'react'
import { SISTEMAS } from './ordenes/OTForm'
import { useEquipos, useMarcarOperativo } from '../hooks/useEquipos'
import { useRelevos, useMarcarRelevo, useCrearRelevo } from '../hooks/useRelevos'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { uploadFotoObs } from '../hooks/useObservaciones'
import { Pencil, Check, X, Plus, Camera } from 'lucide-react'

const local = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) }
const hm = (d) => new Date(d).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
const dur = (ms) => {
  const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24
  return d ? `${d} d ${h} h` : `${h} h ${m % 60} min`
}

// Tablero en vivo: operativo (verde) / en taller (amarillo) / no operativo (rojo). Cambia el estado real del equipo (cuenta en la DM).
const EST = {
  operativo:        { txt: 'OPERATIVO',    card: 'border-emerald-500 bg-emerald-50', badge: 'bg-emerald-600', btn: 'border-emerald-300 text-emerald-700 active:bg-emerald-50', ok: 'bg-emerald-600' },
  en_mantenimiento: { txt: 'EN TALLER',    card: 'border-amber-400 bg-amber-50',     badge: 'bg-amber-500',   btn: 'border-amber-300 text-amber-700 active:bg-amber-50',     ok: 'bg-amber-500' },
  inoperativo:      { txt: 'NO OPERATIVO', card: 'border-red-500 bg-red-50',         badge: 'bg-red-600',     btn: 'border-red-300 text-red-700 active:bg-red-50',           ok: 'bg-red-600' },
  stand_by:         { txt: 'STAND BY',     card: 'border-slate-300 bg-slate-50',     badge: 'bg-slate-500' },
}
const ORDEN = { inoperativo: 0, en_mantenimiento: 1, stand_by: 2, operativo: 3 }
export default function OperativosEnVivo({ puedeMarcar = false }) {
  const { data = [], isLoading } = useEquipos({ refetchInterval: 30_000 })
  const { data: relevos = [] } = useRelevos()
  const [ahora, setAhora] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(t) }, [])

  const lista = data.filter(e => e.estado !== 'fuera_servicio')
    .sort((a, b) => (ORDEN[a.estado] ?? 0) - (ORDEN[b.estado] ?? 0) || (a.codigo || '').localeCompare(b.codigo || ''))
  const n = (est) => lista.filter(e => e.estado === est).length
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
        <div className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
          <span className="rounded-lg bg-emerald-600 px-3 py-1.5 tabular-nums">{n('operativo')} operativos</span>
          <span className="rounded-lg bg-amber-500 px-3 py-1.5 tabular-nums">{n('en_mantenimiento')} en taller</span>
          <span className="rounded-lg bg-red-600 px-3 py-1.5 tabular-nums">{n('inoperativo')} no operativos</span>
        </div>
      </div>
      {isLoading && <p className="text-center text-slate-500">Cargando…</p>}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {lista.map(e => <Tarjeta key={e.id} e={e} ahora={ahora} puedeMarcar={puedeMarcar} relevos={relevos.filter(x => x.equipo_codigo === e.codigo)} />)}
      </ul>
    </section>
  )
}

function Tarjeta({ e, ahora, puedeMarcar, relevos }) {
  const marcarRelevo = useMarcarRelevo()
  const crearRelevo = useCrearRelevo()
  const marcar = useMarcarOperativo()
  const [nuevaFalla, setNuevaFalla] = useState('')
  const [agregando, setAgregando] = useState(false)
  const [fotosFalla, setFotosFalla] = useState([])
  const [subiendoFoto, setSubiendoFoto] = useState(false)
  const camFallaRef = useRef()
  const subirFotoFalla = async (files) => {
    if (!files?.length) return
    setSubiendoFoto(true)
    try { const urls = await Promise.all([...files].map(uploadFotoObs)); setFotosFalla(f => [...f, ...urls]) }
    catch (x) { alert('No se subió la foto: ' + x.message) } finally { setSubiendoFoto(false) }
  }
  const confirmarFalla = () => {
    if (!nuevaFalla.trim() && !fotosFalla.length) return
    crearRelevo.mutate({ equipoCodigo: e.codigo, nota: nuevaFalla.trim(), fotos: fotosFalla }, {
      onSuccess: () => { setAgregando(false); setNuevaFalla(''); setFotosFalla([]) },
    })
  }
  const qc = useQueryClient()
  const [destino, setDestino] = useState(null)
  const [hora, setHora] = useState('')
  const [motivo, setMotivo] = useState('')
  const [tecnico, setTecnico] = useState('')
  const [sistema, setSistema] = useState('')
  const [err, setErr] = useState('')
  // edición inline de motivo cuando ya está parado
  const [editando, setEditando] = useState(false)
  const [motivoEdit, setMotivoEdit] = useState('')
  const [tecnicoEdit, setTecnicoEdit] = useState('')
  const [guardando, setGuardando] = useState(false)
  const inpRef = useRef(null)
  const est = EST[e.estado] || EST.inoperativo
  const parado = e.estado !== 'operativo' && e.estado !== 'stand_by'
  const sigueParada = destino && destino !== 'operativo' && parado && !!e.inoperativo_desde // taller <-> no operativo: no pide hora
  const abrir = (d) => { setDestino(d); setHora(local(new Date())); setMotivo(''); setTecnico(''); setSistema(''); setErr('') }
  const confirmar = () => marcar.mutate({ equipo: e, estado: destino, hora, motivo, tecnico, sistema }, {
    onSuccess: () => setDestino(null), onError: x => setErr(x.message),
  })
  const opciones = ['operativo', 'en_mantenimiento', 'inoperativo'].filter(x => x !== e.estado)

  const camEditRef = useRef()
  const [fotosEdit, setFotosEdit] = useState([])
  const [subiendoEdit, setSubiendoEdit] = useState(false)
  const subirFotoEdit = async (files) => {
    if (!files?.length) return
    setSubiendoEdit(true)
    try { const urls = await Promise.all([...files].map(uploadFotoObs)); setFotosEdit(f => [...f, ...urls]) }
    catch (x) { alert('No se subió la foto: ' + x.message) } finally { setSubiendoEdit(false) }
  }
  const abrirEdit = () => { setMotivoEdit(e.motivo_inop || ''); setTecnicoEdit(e.tecnico_inop || ''); setFotosEdit([]); setEditando(true); setTimeout(() => inpRef.current?.focus(), 50) }
  const cancelarEdit = () => { setEditando(false); setFotosEdit([]) }
  const guardarEdit = async () => {
    setGuardando(true)
    const { error } = await supabase.from('equipos').update({ motivo_inop: motivoEdit.trim() || null, tecnico_inop: tecnicoEdit.trim() || null }).eq('id', e.id)
    if (error) { setGuardando(false); alert('No se guardó: ' + error.message); return }
    // si tomó fotos, las guarda como relevo adjunto
    if (fotosEdit.length) crearRelevo.mutate({ equipoCodigo: e.codigo, nota: motivoEdit.trim() || 'Foto adjunta', fotos: fotosEdit })
    qc.invalidateQueries({ queryKey: ['equipos'] })
    setGuardando(false); setEditando(false); setFotosEdit([])
  }

  return (
    <li className={`rounded-2xl border-2 px-4 py-3 shadow-sm ${est.card}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-2xl font-black text-slate-900">{e.codigo}</p>
          <p className="truncate text-xs text-slate-500">{e.tipo || e.nombre}</p>
        </div>
        <span className={`shrink-0 rounded-lg px-2.5 py-1 text-sm font-black text-white ${est.badge}`}>{est.txt}</span>
      </div>
      {parado && e.inoperativo_desde && (
        <p className="mt-1 text-sm text-slate-800">
          Parado desde <b className="tabular-nums">{hm(e.inoperativo_desde)}</b> · <b className="tabular-nums">{dur(ahora - new Date(e.inoperativo_desde))}</b>
        </p>
      )}
      {/* motivo + técnico con edición inline */}
      {parado && !editando && (
        <div className="mt-1 flex items-start justify-between gap-2">
          <div className="min-w-0">
            {e.motivo_inop && <p className="text-sm text-slate-700">📋 {e.motivo_inop}</p>}
            {e.tecnico_inop && <p className="text-xs text-slate-500">👤 {e.tecnico_inop}</p>}
            {!e.motivo_inop && !e.tecnico_inop && <p className="text-xs text-slate-400 italic">Sin descripción ni técnico</p>}
          </div>
          {puedeMarcar && (
            <div className="flex shrink-0 flex-col gap-1">
              <button type="button" onClick={abrirEdit} aria-label="Editar descripción" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 active:bg-slate-300"><Pencil size={15} /></button>
              <button type="button" onClick={() => { setAgregando(true); setNuevaFalla('') }} aria-label="Agregar falla" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 active:bg-slate-300"><Plus size={15} /></button>
            </div>
          )}
        </div>
      )}
      {parado && editando && (
        <div className="mt-1 flex flex-col gap-2 rounded-xl bg-white p-3">
          <input ref={camEditRef} type="file" accept="image/*" capture="environment" className="hidden"
            onChange={ev => subirFotoEdit(ev.target.files)} />
          <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
            Descripción / motivo
            <div className="flex gap-2">
              <input ref={inpRef} value={motivoEdit} onChange={ev => setMotivoEdit(ev.target.value)} placeholder="Ej. falla en dirección"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-base font-normal" />
              <button type="button" disabled={subiendoEdit} onClick={() => camEditRef.current?.click()}
                className="shrink-0 rounded-lg border border-slate-300 p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                {subiendoEdit ? <span className="text-xs">…</span> : <Camera size={18} />}
              </button>
            </div>
          </label>
          {fotosEdit.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {fotosEdit.map((u, i) => (
                <div key={u} className="relative">
                  <img src={u} alt="" className="h-16 w-16 rounded-lg object-cover border border-slate-200" />
                  <button type="button" onClick={() => setFotosEdit(f => f.filter((_, j) => j !== i))}
                    className="absolute -right-1 -top-1 rounded-full bg-red-500 p-0.5 text-white"><X size={10} /></button>
                </div>
              ))}
            </div>
          )}
          <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
            Técnico responsable
            <input value={tecnicoEdit} onChange={ev => setTecnicoEdit(ev.target.value)} placeholder="Nombre del técnico"
              className="rounded-lg border border-slate-300 px-3 py-2 text-base font-normal" />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={cancelarEdit} className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"><X size={14} />Cancelar</button>
            <button type="button" onClick={guardarEdit} disabled={guardando} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-60"><Check size={14} />{guardando ? 'Guardando…' : 'Guardar'}</button>
          </div>
        </div>
      )}

      {/* agregar nueva falla/relevo desde el tablero */}
      {puedeMarcar && agregando && (
        <div className="mt-2 flex flex-col gap-2 rounded-xl bg-white p-3">
          <input ref={camFallaRef} type="file" accept="image/*" capture="environment" className="hidden"
            onChange={ev => subirFotoFalla(ev.target.files)} />
          <div className="flex gap-2">
            <input autoFocus value={nuevaFalla} onChange={ev => setNuevaFalla(ev.target.value)}
              placeholder="Describe la falla…"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              onKeyDown={ev => { if (ev.key === 'Enter') confirmarFalla(); if (ev.key === 'Escape') setAgregando(false) }} />
            <button type="button" disabled={subiendoFoto} onClick={() => camFallaRef.current?.click()}
              className="shrink-0 rounded-lg border border-slate-300 p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
              {subiendoFoto ? <span className="text-xs">…</span> : <Camera size={18} />}
            </button>
          </div>
          {fotosFalla.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              {fotosFalla.map((u, i) => (
                <div key={u} className="relative">
                  <img src={u} alt="" className="h-16 w-16 rounded-lg object-cover border border-slate-200" />
                  <button type="button" onClick={() => setFotosFalla(f => f.filter((_, j) => j !== i))}
                    className="absolute -right-1 -top-1 rounded-full bg-red-500 p-0.5 text-white"><X size={10} /></button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => { setAgregando(false); setFotosFalla([]) }}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">Cancelar</button>
            <button type="button" disabled={(!nuevaFalla.trim() && !fotosFalla.length) || crearRelevo.isPending}
              onClick={confirmarFalla}
              className="flex-1 rounded-lg bg-slate-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
              {crearRelevo.isPending ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      )}

      {/* contraste con relevos: avisa cuando el estado y lo anotado no cuadran */}
      {e.estado === 'operativo' && relevos.some(x => !x.realizado) && (
        <p className="mt-2 rounded-lg bg-amber-200 px-2 py-1 text-xs font-bold text-amber-900">⚠ Operativo con relevo pendiente</p>
      )}
      {parado && !relevos.length && (
        <p className="mt-2 rounded-lg bg-slate-200 px-2 py-1 text-xs font-bold text-slate-700">⚠ Sin relevo anotado</p>
      )}
      {relevos.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 border-t border-black/10 pt-2">
          {relevos.map(x => (
            <li key={x.id} className="flex items-start gap-2">
              <span className={`flex-1 text-sm ${x.realizado ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                <span className="mr-1 text-xs font-semibold tabular-nums text-slate-500">Relevo {hm(x.creado).slice(-5)}</span>{x.nota}
              </span>
              {!x.realizado && puedeMarcar && (
                <button type="button" aria-label="Marcar realizado"
                  onClick={() => marcarRelevo.mutate({ id: x.id, realizado: true })}
                  className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-200 active:bg-slate-300">
                  <Check size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {puedeMarcar && !destino && (
        <div className="mt-2 flex gap-2">
          {opciones.map(d => (
            <button key={d} type="button" onClick={() => abrir(d)}
              className={`flex-1 rounded-lg border bg-white px-2 py-2 text-xs font-bold ${EST[d].btn}`}>
              {EST[d].txt}
            </button>
          ))}
        </div>
      )}
      {destino && (
        <div className="mt-2 flex flex-col gap-2 rounded-xl bg-white p-3">
          <p className="text-sm font-bold text-slate-800">Pasar a <span className={`rounded px-1.5 py-0.5 text-white ${EST[destino].badge}`}>{EST[destino].txt}</span></p>
          {!sigueParada && (
            <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
              Desde
              <input type="datetime-local" value={hora} max={local(new Date())} onChange={ev => setHora(ev.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-base" />
            </label>
          )}
          {sigueParada && <p className="text-xs text-slate-500">La parada sigue contando desde {hm(e.inoperativo_desde)}.</p>}
          {(destino !== 'operativo' || parado) && (
            <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
              {destino === 'operativo' ? 'Trabajo realizado (opcional)' : 'Descripción / motivo (opcional)'}
              <input value={motivo} onChange={ev => setMotivo(ev.target.value)} placeholder={destino === 'operativo' ? (e.motivo_inop || 'Ej. se cambió servo') : (e.motivo_inop || 'Ej. falla dirección')}
                className="rounded-lg border border-slate-300 px-3 py-2 text-base font-normal" />
            </label>
          )}
          {destino !== 'operativo' && (
            <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
              Sistema que se interviene
              <select value={sistema} onChange={ev => setSistema(ev.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal">
                <option value="">{sigueParada ? 'Sin cambio' : 'Seleccionar sistema…'}</option>
                {SISTEMAS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
            Técnico responsable (opcional)
            <input value={tecnico} onChange={ev => setTecnico(ev.target.value)} placeholder={e.tecnico_inop || 'Nombre del técnico'}
              className="rounded-lg border border-slate-300 px-3 py-2 text-base font-normal" />
          </label>
          {err && <p className="text-sm text-red-700">{err}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setDestino(null)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">Cancelar</button>
            <button type="button" onClick={confirmar} disabled={(!sigueParada && !hora) || marcar.isPending}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold text-white disabled:opacity-60 ${EST[destino].ok}`}>
              {marcar.isPending ? 'Guardando…' : 'Confirmar'}
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
