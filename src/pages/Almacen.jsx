import { useMemo, useRef, useState } from 'react'
import { Boxes, Search, PackagePlus, PackageMinus, ClipboardList, Upload, CheckCircle2, XCircle, MapPin, ImageOff, ImagePlus, ShieldAlert } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { SURFACE, KpiCard, StatusDot } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { CargaStock } from '../components/almacen/CargaStock'
import { HistorialIngresos } from '../components/almacen/HistorialIngresos'
import { useCriticos, useGdsDe, useImagenesRepuestos, useAlmacen, useSubirImagenCritico } from '../hooks/useRepuestos'
import { cruzarCriticos, normCodigo } from '../lib/repuestos'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const PAGINA = 60

export default function Almacen() {
  const crit = useCriticos()
  const criticos = crit.data ?? []
  const gds = useGdsDe(criticos.map(c => c.part_number))
  const alm = useAlmacen()
  const subir = useSubirImagenCritico()
  const fileRef = useRef(null)
  const [subiendo, setSubiendo] = useState(null)
  const [filtro, setFiltro] = useState('todos')
  const [q, setQ] = useState('')
  const [ver, setVer] = useState(PAGINA)
  const [ampliada, setAmpliada] = useState(null)
  const [carga, setCarga] = useState(null)

  // Todo lo del almacén + los críticos que aún no tienen stock (para ver qué falta)
  const items = useMemo(() => {
    const porNorm = new Map()
    for (const g of alm.data ?? []) {
      const prev = porNorm.get(g.codigo_norm)
      if (!prev || g.stock_gds > prev.stock) porNorm.set(g.codigo_norm, { key: `${g.franquicia}|${g.codigo}`, codigo: g.codigo, descripcion: g.descripcion, stock: g.stock_gds ?? 0, ubicacion: g.ubicacion, imagen: g.imagen, gds: { franquicia: g.franquicia, codigo: g.codigo } })
    }
    for (const c of cruzarCriticos(criticos, gds.data ?? [])) {
      const it = porNorm.get(c.part_number)
      if (it) Object.assign(it, { critico: c.part_number, imagen: c.imagen ?? it.imagen, gds: c.imagen ? null : it.gds })
      else porNorm.set(c.part_number, { key: c.part_number, codigo: c.part_number, descripcion: c.descripcion, stock: c.stock, ubicacion: c.ubicacion, imagen: c.imagen, critico: c.part_number, gds: null })
    }
    return [...porNorm.values()].sort((a, b) => (b.stock > 0) - (a.stock > 0) || a.descripcion.localeCompare(b.descripcion))
  }, [alm.data, criticos, gds.data])

  const conStock = items.filter(f => f.stock > 0).length
  const nCrit = items.filter(f => f.critico).length
  const t = q.trim().toLowerCase()
  const cod = normCodigo(t).toLowerCase()
  const vista = items
    .filter(f => filtro === 'faltan' ? f.stock <= 0 : filtro === 'cubiertos' ? f.stock > 0 : filtro === 'criticos' ? f.critico : true)
    .filter(f => !t || normCodigo(f.codigo).toLowerCase().includes(cod) || f.descripcion?.toLowerCase().includes(t))
  const visibles = vista.slice(0, ver)
  const urls = useImagenesRepuestos(visibles.map(f => f.imagen).filter(Boolean)).data ?? {}

  const elegirFoto = (f) => { setSubiendo(f); fileRef.current?.click() }
  const alElegir = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !subiendo) return
    try { await subir.mutateAsync({ part_number: subiendo.critico, gds: subiendo.critico ? null : subiendo.gds, file }) }
    catch (err) { alert('No se pudo subir la imagen: ' + err.message) }
    finally { setSubiendo(null) }
  }
  const cargando = crit.isLoading || gds.isLoading || alm.isLoading
  const error = crit.error || gds.error || alm.error

  return (
    <div>
      <PageHeader title="Almacén" subtitle="Todo el stock del almacén: imagen, stock y ubicación" />
      <div className="flex flex-wrap gap-2 mb-4">
        <Button variant="outline" onClick={() => setCarga('reemplazo')}><Upload size={16} />Stock de Almacén</Button>
        <Button variant="outline" onClick={() => setCarga('ingreso')}><PackagePlus size={16} />Ingresos</Button>
        <Button variant="outline" disabled title="Pendiente de definir"><PackageMinus size={16} />Salidas</Button>
        <Button variant="outline" disabled title="Pendiente de definir"><ClipboardList size={16} />Por definir</Button>
      </div>
      <HistorialIngresos />
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={alElegir} />
      {cargando ? <p className="text-sm text-slate-500 py-10 text-center">Cargando almacén…</p>
        : error ? <p className="text-sm text-red-600 py-10 text-center">Error: {error.message}</p>
        : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            <KpiCard icon={Boxes} label="Repuestos" value={nf(items.length)} sub={`${nf(nCrit)} críticos`} />
            <KpiCard icon={CheckCircle2} label="Con stock" value={nf(conStock)} tone="emerald" sub={`${nf(items.filter(f => f.critico && f.stock > 0).length)} críticos`} />
            <KpiCard icon={XCircle} label="Sin stock" value={nf(items.length - conStock)} tone="red" sub={`${nf(items.filter(f => f.critico && f.stock <= 0).length)} críticos`} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[['todos', 'Todos', items.length], ['cubiertos', 'Con stock', conStock], ['faltan', 'Sin stock', items.length - conStock], ['criticos', 'Críticos', nCrit]].map(([k, txt, n]) => (
              <button key={k} type="button" aria-pressed={filtro === k} onClick={() => { setFiltro(k); setVer(PAGINA) }}
                className={`px-3 py-1.5 rounded-full text-sm border tabular-nums ${filtro === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'}`}>
                {txt} · {nf(n)}
              </button>
            ))}
          </div>
          <div className="relative max-w-md">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label="Buscar en almacén" value={q} onChange={e => { setQ(e.target.value); setVer(PAGINA) }} placeholder="Código o descripción" className="pl-9 w-full" />
          </div>
          {!vista.length && <p className="text-sm text-slate-500 py-8 text-center">Sin resultados</p>}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
            {visibles.map(f => (
              <div key={f.key} className={`${SURFACE} overflow-hidden flex flex-col`}>
                <div className="relative">
                  <button type="button" onClick={() => urls[f.imagen] && setAmpliada(f)} disabled={!urls[f.imagen]}
                    className="w-full aspect-[4/3] bg-white border-b border-slate-100 flex items-center justify-center cursor-zoom-in disabled:cursor-default">
                    {urls[f.imagen]
                      ? <img src={urls[f.imagen]} alt={f.descripcion} loading="lazy" className="w-full h-full object-contain" />
                      : <ImageOff size={28} className="text-slate-300" aria-label="Sin imagen" />}
                  </button>
                  <button type="button" onClick={() => elegirFoto(f)} disabled={!!subiendo} title={f.imagen ? 'Cambiar foto' : 'Subir foto'} aria-label={`Foto de ${f.codigo}`}
                    className="absolute top-2 right-2 w-9 h-9 rounded-full bg-white/90 border border-slate-200 shadow-sm flex items-center justify-center text-slate-600 hover:text-emerald-700 disabled:opacity-50">
                    {subiendo?.key === f.key ? <span className="text-[10px]">…</span> : <ImagePlus size={16} />}
                  </button>
                  {f.critico && <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-medium px-2 py-0.5"><ShieldAlert size={12} aria-hidden />Crítico</span>}
                </div>
                <div className="p-3 flex flex-col gap-1.5 flex-1">
                  <p className="font-mono text-sm font-semibold text-slate-900 break-all">{f.codigo}</p>
                  <p className="text-xs text-slate-600 line-clamp-2 flex-1">{f.descripcion}</p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {f.stock > 0 ? <StatusDot tone="emerald">Stock {nf(f.stock)}</StatusDot> : <StatusDot tone="red">Sin stock</StatusDot>}
                    {f.ubicacion && <span className="flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} />{f.ubicacion}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {vista.length > ver && (
            <Button variant="outline" className="self-center" onClick={() => setVer(v => v + PAGINA)}>Mostrar más ({nf(vista.length - ver)} restantes)</Button>
          )}
        </div>
      )}
      {carga && <CargaStock modo={carga} onClose={() => setCarga(null)} />}
      <Modal open={!!ampliada} onClose={() => setAmpliada(null)} title={ampliada ? `${ampliada.codigo} · ${ampliada.descripcion}` : ''} size="lg">
        {ampliada && <img src={urls[ampliada.imagen]} alt={ampliada.descripcion} className="w-full max-h-[70vh] object-contain bg-white" />}
      </Modal>
    </div>
  )
}
