import { useState, useRef } from 'react'
import { Camera, Plus, Truck, Image, Trash2, ChevronRight, AlertTriangle, CheckCheck } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { SURFACE, EmptyState } from '../components/ui/Card'
import { useEquipos } from '../hooks/useEquipos'
import { useObservaciones, useCrearObservacion, useEliminarObservacion, useLevantarObservacion, uploadFotoObs } from '../hooks/useObservaciones'

function FotoThumb({ url }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <img
        src={url} alt="obs"
        onClick={() => setOpen(true)}
        className="w-24 h-24 object-cover rounded-lg border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity"
      />
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setOpen(false)}>
          <img src={url} alt="obs" className="max-h-[85vh] max-w-full rounded-xl shadow-2xl" />
        </div>
      )}
    </>
  )
}

function ObsCard({ obs }) {
  const levantar = useLevantarObservacion()
  const eliminar = useEliminarObservacion()
  const levantada = !!obs.levantada
  const fecha = new Date(obs.fecha).toLocaleDateString('es-PE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
  const fotos = Array.isArray(obs.fotos) ? obs.fotos : []
  return (
    <div className={`rounded-xl border p-4 space-y-3 ${levantada ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-300 bg-amber-50'}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          {levantada
            ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-100 rounded-full px-2 py-0.5"><CheckCheck size={12} /> Levantada{obs.levantada_en ? ` ${new Date(obs.levantada_en).toLocaleDateString('es-PE', {day:'2-digit',month:'2-digit',year:'2-digit'})}` : ''}</span>
            : <span className="flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-100 rounded-full px-2 py-0.5"><AlertTriangle size={12} /> Pendiente</span>}
          {obs.area && (
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${obs.area === 'soldadura' ? 'bg-amber-200 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
              {obs.area === 'soldadura' ? 'SOLDADURA' : 'MECÁNICA'}
            </span>
          )}
        </div>
        <span className="text-xs text-slate-500 tabular-nums">{fecha}{obs.creado_por ? ` · ${obs.creado_por}` : ''}</span>
      </div>
      {obs.descripcion && (
        <p className={`text-sm leading-relaxed whitespace-pre-wrap ${levantada ? 'text-slate-500' : 'text-slate-700'}`}>{obs.descripcion}</p>
      )}
      {fotos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {fotos.map((url, i) => <FotoThumb key={i} url={url} />)}
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
      <button onClick={() => levantar.mutate({ id: obs.id, levantada: !levantada })}
        disabled={levantar.isPending}
        className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
          levantada
            ? 'border-amber-300 bg-white text-amber-700 hover:bg-amber-50'
            : 'border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50'
        }`}>
        {levantada ? <><AlertTriangle size={12} /> Marcar pendiente</> : <><CheckCheck size={12} /> Marcar levantada</>}
      </button>
      <button onClick={() => confirm('¿Borrar esta observación? Úsalo solo si fue un error.') && eliminar.mutate(obs.id)}
        disabled={eliminar.isPending} title="Borrar observación errada" aria-label="Borrar observación"
        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-40 cursor-pointer">
        <Trash2 size={15} />
      </button>
      </div>
    </div>
  )
}

function NuevaObsForm({ equipoId, onDone }) {
  const [desc, setDesc] = useState('')
  const [fotos, setFotos] = useState([])
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef()
  const crear = useCrearObservacion()

  const handleFiles = async (files) => {
    setUploading(true)
    try {
      const urls = await Promise.all([...files].map(uploadFotoObs))
      setFotos(f => [...f, ...urls])
    } catch (e) {
      alert('Error al subir foto: ' + e.message)
    } finally {
      setUploading(false)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!desc.trim() && fotos.length === 0) return
    await crear.mutateAsync({ equipoId, descripcion: desc.trim(), fotos })
    setDesc('')
    setFotos([])
    onDone?.()
  }

  return (
    <form onSubmit={submit} className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-3">
      <div className="text-xs font-semibold text-sky-700 uppercase tracking-wide">Nueva observación</div>
      <textarea
        value={desc}
        onChange={e => setDesc(e.target.value)}
        rows={3}
        placeholder="Describe la observación, falla o novedad del equipo..."
        className="w-full px-3 py-2 border border-sky-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 resize-none bg-white"
      />

      {/* Fotos seleccionadas */}
      {fotos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {fotos.map((url, i) => (
            <div key={i} className="relative group">
              <img src={url} alt="" className="w-20 h-20 object-cover rounded-lg border border-slate-200" />
              <button type="button" onClick={() => setFotos(f => f.filter((_, j) => j !== i))}
                className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                <Trash2 size={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden"
          onChange={e => handleFiles(e.target.files)} />
        <button type="button" onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-1.5 px-3 py-2 text-xs text-sky-700 bg-white border border-sky-200 rounded-lg hover:bg-sky-50 cursor-pointer transition-colors disabled:opacity-50">
          <Camera size={13} /> {uploading ? 'Subiendo...' : 'Agregar fotos'}
        </button>
        <div className="flex-1" />
        <button type="submit" disabled={crear.isPending || (!desc.trim() && fotos.length === 0)}
          className="px-4 py-2 text-xs text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer transition-colors disabled:opacity-50">
          {crear.isPending ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}

function EquipoPanel({ equipo, onBack }) {
  const { data: obs = [], isLoading } = useObservaciones(equipo.id)
  const [showForm, setShowForm] = useState(false)

  return (
    <div className="flex flex-col h-full">
      {/* Subheader */}
      <div className="flex items-center gap-3 px-5 py-3 border-b border-slate-200 bg-slate-50 shrink-0">
        <button onClick={onBack} className="text-xs text-sky-600 hover:text-sky-800 cursor-pointer transition-colors flex items-center gap-1">
          ← Equipos
        </button>
        <ChevronRight size={12} className="text-slate-500" />
        <Truck size={14} className="text-slate-500" />
        <span className="font-mono font-bold text-slate-900 text-sm">{equipo.codigo}</span>
        <span className="text-sm text-slate-500">{equipo.nombre}</span>
        <div className="flex-1" />
        <button onClick={() => setShowForm(s => !s)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer transition-colors">
          <Plus size={12} /> Nueva observación
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {showForm && (
          <NuevaObsForm equipoId={equipo.id} onDone={() => setShowForm(false)} />
        )}

        {isLoading && <p className="text-center py-16 text-slate-500 text-sm">Cargando…</p>}

        {!isLoading && obs.length === 0 && !showForm && (
          <EmptyState icon={Image} title="Sin observaciones registradas"
            text={'Presiona "Nueva observación" para agregar la primera'}
            action={<button onClick={() => setShowForm(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer transition-colors">
              <Plus size={12} /> Nueva observación
            </button>} />
        )}

        {[...obs].sort((a, b) => !!a.levantada - !!b.levantada).map(o => <ObsCard key={o.id} obs={o} />)}
      </div>
    </div>
  )
}

export default function Observaciones({ embebido = false }) {
  const { data: equipos = [], isLoading } = useEquipos()
  const [selected, setSelected] = useState(null)
  const [search, setSearch] = useState('')

  const equipo = equipos.find(e => e.id === selected)

  const lista = equipos.filter(e =>
    !search || e.codigo?.toLowerCase().includes(search.toLowerCase()) ||
    e.nombre?.toLowerCase().includes(search.toLowerCase())
  ).sort((a, b) => {
    if (a.estado === 'operativo' && b.estado !== 'operativo') return -1
    if (b.estado === 'operativo' && a.estado !== 'operativo') return 1
    return (a.codigo ?? '').localeCompare(b.codigo ?? '')
  })

  if (selected && equipo) {
    return (
      <div className={embebido ? `${SURFACE} flex flex-col h-[75vh] overflow-hidden` : 'flex flex-col h-full'}>
        <EquipoPanel equipo={equipo} onBack={() => setSelected(null)} />
      </div>
    )
  }

  return (
    <div className={embebido ? '' : 'p-4 md:p-5'}>
      {!embebido && <PageHeader
        title="Observaciones"
        subtitle="Novedades y fotos por equipo"
      />}

      <div className="mb-4">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Buscar equipo..."
          className="w-full max-w-xs px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
        />
      </div>

      {isLoading && <p className="text-slate-500 text-sm">Cargando equipos…</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {lista.map(e => {
          const inop = e.estado !== 'operativo'
          return (
            <button key={e.id} onClick={() => setSelected(e.id)}
              className={`text-left ${SURFACE} border-l-4 ${inop ? 'border-l-amber-400 opacity-70' : 'border-l-emerald-400'} p-4 hover:shadow-md transition-shadow cursor-pointer`}>
              <div className="flex items-center gap-2 mb-1">
                <Truck size={13} className="text-slate-500" />
                <span className="font-mono font-bold text-slate-900 text-sm">{e.codigo}</span>
              </div>
              <p className="text-xs text-slate-500 truncate">{e.nombre}</p>
              {inop && <p className="text-[11px] text-amber-600 font-semibold uppercase mt-1">{e.estado?.replace(/_/g,' ')}</p>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
