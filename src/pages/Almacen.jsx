import { useMemo, useState } from 'react'
import { Boxes, Search, PackagePlus, PackageMinus, ClipboardList, Upload, CheckCircle2, XCircle, MapPin, ImageOff } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { SURFACE, KpiCard, StatusDot } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { CargaStock } from '../components/almacen/CargaStock'
import { HistorialIngresos } from '../components/almacen/HistorialIngresos'
import { useCriticos, useGdsDe, useImagenesRepuestos, useConteoStock } from '../hooks/useRepuestos'
import { cruzarCriticos, normCodigo } from '../lib/repuestos'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

export default function Almacen() {
  const crit = useCriticos()
  const criticos = crit.data ?? []
  const gds = useGdsDe(criticos.map(c => c.part_number))
  const conteo = useConteoStock().data
  const urls = useImagenesRepuestos(criticos.map(c => c.imagen)).data ?? {}
  const [filtro, setFiltro] = useState('todos')
  const [q, setQ] = useState('')
  const [ampliada, setAmpliada] = useState(null)
  const [carga, setCarga] = useState(null)

  const filas = useMemo(() => cruzarCriticos(criticos, gds.data ?? []), [criticos, gds.data])
  const cubiertos = filas.filter(f => f.stock > 0)
  const t = q.trim().toLowerCase()
  const cod = normCodigo(t)
  const vista = (filtro === 'faltan' ? filas.filter(f => f.stock <= 0) : filtro === 'cubiertos' ? cubiertos : filas)
    .filter(f => !t || f.part_number.toLowerCase().includes(cod) || f.descripcion?.toLowerCase().includes(t))

  return (
    <div>
      <PageHeader title="Almacén" subtitle="Repuestos críticos de 1 volquete: imagen, stock y ubicación" />
      <div className="flex flex-wrap gap-2 mb-4">
        <Button variant="outline" onClick={() => setCarga('reemplazo')}><Upload size={16} />Stock de Almacén</Button>
        <Button variant="outline" onClick={() => setCarga('ingreso')}><PackagePlus size={16} />Ingresos</Button>
        <Button variant="outline" disabled title="Pendiente de definir"><PackageMinus size={16} />Salidas</Button>
        <Button variant="outline" disabled title="Pendiente de definir"><ClipboardList size={16} />Por definir</Button>
      </div>
      <HistorialIngresos />
      {crit.isLoading || gds.isLoading ? <p className="text-sm text-slate-500 py-10 text-center">Cargando almacén…</p>
        : crit.error || gds.error ? <p className="text-sm text-red-600 py-10 text-center">Error: {(crit.error || gds.error).message}</p>
        : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            <KpiCard icon={Boxes} label="Repuestos" value={conteo ? nf(conteo.total) : '…'} sub="Todo el almacén" />
            <KpiCard icon={CheckCircle2} label="Con stock" value={conteo ? nf(conteo.conStock) : '…'} tone="emerald" sub={`${nf(cubiertos.length)} críticos`} />
            <KpiCard icon={XCircle} label="Sin stock" value={conteo ? nf(conteo.total - conteo.conStock) : '…'} tone="red" sub={`${nf(filas.length - cubiertos.length)} críticos`} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-700 mr-1">Repuestos críticos</span>
            {[['todos', 'Todos', filas.length], ['cubiertos', 'Con stock', cubiertos.length], ['faltan', 'Sin stock', filas.length - cubiertos.length]].map(([k, txt, n]) => (
              <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
                className={`px-3 py-1.5 rounded-full text-sm border tabular-nums ${filtro === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'}`}>
                {txt} · {nf(n)}
              </button>
            ))}
          </div>
          <div className="relative max-w-md">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label="Buscar en almacén" value={q} onChange={e => setQ(e.target.value)} placeholder="Part number o descripción" className="pl-9 w-full" />
          </div>
          {!vista.length && <p className="text-sm text-slate-500 py-8 text-center">Sin resultados</p>}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
            {vista.map(f => (
              <div key={f.part_number} className={`${SURFACE} overflow-hidden flex flex-col`}>
                <button type="button" onClick={() => urls[f.imagen] && setAmpliada(f)} disabled={!urls[f.imagen]}
                  className="aspect-[4/3] bg-white border-b border-slate-100 flex items-center justify-center cursor-zoom-in disabled:cursor-default">
                  {urls[f.imagen]
                    ? <img src={urls[f.imagen]} alt={f.descripcion} loading="lazy" className="w-full h-full object-contain" />
                    : <ImageOff size={28} className="text-slate-300" aria-label="Sin imagen" />}
                </button>
                <div className="p-3 flex flex-col gap-1.5 flex-1">
                  <p className="font-mono text-sm font-semibold text-slate-900">{f.part_number}</p>
                  <p className="text-xs text-slate-600 line-clamp-2 flex-1">{f.descripcion}</p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {f.stock > 0 ? <StatusDot tone="emerald">Stock {nf(f.stock)}</StatusDot> : <StatusDot tone="red">Sin stock</StatusDot>}
                    {f.ubicacion && <span className="flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} />{f.ubicacion}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {carga && <CargaStock modo={carga} onClose={() => setCarga(null)} />}
      <Modal open={!!ampliada} onClose={() => setAmpliada(null)} title={ampliada ? `${ampliada.part_number} · ${ampliada.descripcion}` : ''} size="lg">
        {ampliada && <img src={urls[ampliada.imagen]} alt={ampliada.descripcion} className="w-full max-h-[70vh] object-contain bg-white" />}
      </Modal>
    </div>
  )
}
