import { useMemo, useRef, useState } from 'react'
import { Boxes, ShieldAlert, Upload, Search, Package, DollarSign, CheckCircle2, XCircle, ChevronLeft, ChevronRight } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { SURFACE, KpiCard, EmptyState, StatusDot } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { useCatalogoGds, useCriticos, useImportarExcel, useImagenesRepuestos } from '../hooks/useRepuestos'
import { cruzarCriticos, normCodigo, usd } from '../lib/repuestos'

const POR_PAGINA = 50
const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const TH = 'px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500'
const TD = 'px-3 py-2 text-sm text-slate-700'

export default function Repuestos() {
  const [tab, setTab] = useState('gds')
  const gds = useCatalogoGds()
  const crit = useCriticos()
  const importar = useImportarExcel()
  const [progreso, setProgreso] = useState(null)
  const [msg, setMsg] = useState(null)
  const fileRef = useRef(null)

  const subir = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setMsg(null)
    try {
      const r = await importar.mutateAsync({ file, onProgreso: (t, n, total) => setProgreso(`${{ repuestos_gds: 'Almacén GDS', imagenes: 'Imágenes' }[t] ?? 'Críticos'}: ${nf(n)} / ${nf(total)}`) })
      setMsg({ ok: true, texto: `Importado: ${nf(r.gds)} ítems GDS y ${nf(r.criticos)} repuestos críticos.` })
    } catch (err) {
      setMsg({ ok: false, texto: `No se pudo importar: ${err.message}` })
    } finally { setProgreso(null) }
  }

  const accion = (
    <>
      <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={subir} />
      <Button onClick={() => fileRef.current?.click()} disabled={importar.isPending}>
        <Upload size={14} /> {importar.isPending ? (progreso ?? 'Leyendo Excel…') : 'Actualizar Excel (.xlsx)'}
      </Button>
    </>
  )

  return (
    <div className="p-4 md:p-5">
      <PageHeader title="Repuestos y Almacén" subtitle="Catálogo ALMACEN GDS y repuestos críticos para 1 volquete" action={accion} />
      {msg && (
        <p className={`mb-4 rounded-lg border px-3 py-2 text-sm ${msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>{msg.texto}</p>
      )}
      <div className="flex gap-1 border-b border-slate-200 mb-5">
        {[['gds', 'Catálogo Almacén GDS', Boxes], ['criticos', 'Repuestos Críticos (1 Volquete)', ShieldAlert]].map(([val, label, Icon]) => (
          <button key={val} onClick={() => setTab(val)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px
              ${tab === val ? 'border-emerald-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            <Icon size={16} aria-hidden /> {label}
          </button>
        ))}
      </div>
      {gds.isLoading || crit.isLoading
        ? <p className="text-sm text-slate-500 py-10 text-center">Cargando catálogo…</p>
        : gds.error || crit.error
          ? <p className="text-sm text-red-600 py-10 text-center">Error: {(gds.error || crit.error).message}. ¿Ejecutaste supabase/add_repuestos.sql?</p>
          : !gds.data?.length && !crit.data?.length
            ? <div className={SURFACE}><EmptyState icon={Package} title="Catálogo vacío" text="Sube el Excel con las hojas ALMACEN GDS y REPUESTOS CRITICOS PARA 1 VOL." action={accion} /></div>
            : tab === 'gds' ? <Catalogo items={gds.data} /> : <Criticos criticos={crit.data} gds={gds.data} />}
    </div>
  )
}

function Paginador({ pagina, total, setPagina }) {
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  return (
    <div className="flex items-center justify-between px-3 py-2.5 border-t border-slate-200/80 text-sm text-slate-500 tabular-nums">
      <span>{nf(total)} ítems</span>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" title="Página anterior" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}><ChevronLeft size={16} /></Button>
        <span>{pagina + 1} / {paginas}</span>
        <Button variant="ghost" size="sm" title="Página siguiente" disabled={pagina >= paginas - 1} onClick={() => setPagina(pagina + 1)}><ChevronRight size={16} /></Button>
      </div>
    </div>
  )
}

// ── Catálogo GDS ─────────────────────────────────────────────────────
function Catalogo({ items }) {
  const [q, setQ] = useState('')
  const [fr, setFr] = useState('')
  const [soloStock, setSoloStock] = useState(false)
  const [pagina, setPagina] = useState(0)

  const franquicias = useMemo(() => [...new Set(items.map(i => i.franquicia).filter(Boolean))].sort(), [items])
  const kpi = useMemo(() => ({ total: items.length, con: items.filter(i => i.stock_gds > 0).length }), [items])

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase()
    const cod = normCodigo(t)
    return items.filter(i =>
      (!fr || i.franquicia === fr) && (!soloStock || i.stock_gds > 0) &&
      (!t || i.codigo_norm.toLowerCase().includes(cod) || i.descripcion?.toLowerCase().includes(t)))
  }, [items, q, fr, soloStock])
  const pag = filtrados.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA)
  const filtro = (fn) => (e) => { fn(e.target.type === 'checkbox' ? e.target.checked : e.target.value); setPagina(0) }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard icon={Boxes} label="Ítems en catálogo" value={nf(kpi.total)} />
        <KpiCard icon={CheckCircle2} label="Con stock" value={nf(kpi.con)} tone="emerald" />
        <KpiCard icon={XCircle} label="Sin stock" value={nf(kpi.total - kpi.con)} tone="slate" />
      </div>
      <div className={SURFACE}>
        <div className="flex flex-wrap items-end gap-3 p-3 border-b border-slate-200/80">
          <div className="relative flex-1 min-w-56">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label="Buscar repuesto" value={q} onChange={filtro(setQ)} placeholder="Código (con o sin -) o descripción" className="pl-9 w-full" />
          </div>
          <Select aria-label="Franquicia" value={fr} onChange={filtro(setFr)}>
            <option value="">Todas las franquicias</option>
            {franquicias.map(f => <option key={f} value={f}>{f}</option>)}
          </Select>
          <label className="flex items-center gap-2 text-sm text-slate-700 py-2 cursor-pointer">
            <input type="checkbox" checked={soloStock} onChange={filtro(setSoloStock)} className="accent-emerald-600 size-4" /> Solo con stock
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="bg-slate-50"><tr>
              <th className={TH}>Código</th><th className={TH}>Franq.</th><th className={TH}>Descripción</th>
              <th className={`${TH} text-right`}>Stock GDS</th><th className={TH}>Ubicación</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {pag.map(i => (
                <tr key={`${i.franquicia}|${i.codigo}`} className="hover:bg-slate-50">
                  <td className={`${TD} font-mono text-slate-900`}>{i.codigo}</td>
                  <td className={TD}>{i.franquicia || '—'}</td>
                  <td className={TD}>{i.descripcion}</td>
                  <td className={`${TD} text-right tabular-nums ${i.stock_gds > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'}`}>{nf(i.stock_gds)}</td>
                  <td className={TD}>{i.ubicacion ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!pag.length && <p className="text-sm text-slate-500 py-8 text-center">Sin resultados</p>}
        </div>
        <Paginador pagina={pagina} total={filtrados.length} setPagina={setPagina} />
      </div>
    </div>
  )
}

// ── Críticos ─────────────────────────────────────────────────────────
function Criticos({ criticos, gds }) {
  const [filtro, setFiltro] = useState('todos')
  const [q, setQ] = useState('')
  const [ampliada, setAmpliada] = useState(null)
  const filas = useMemo(() => cruzarCriticos(criticos, gds), [criticos, gds])
  const urls = useImagenesRepuestos(criticos.map(c => c.imagen)).data ?? {}
  const faltan = filas.filter(f => f.stock <= 0)
  const inversion = faltan.reduce((s, f) => s + (f.precio ?? 0), 0)
  const sinPrecio = faltan.filter(f => f.precio == null).length
  const t = q.trim().toLowerCase()
  const cod = normCodigo(t)
  const vista = (filtro === 'faltan' ? faltan : filtro === 'cubiertos' ? filas.filter(f => f.stock > 0) : filas)
    .filter(f => !t || f.part_number.toLowerCase().includes(cod) || f.descripcion?.toLowerCase().includes(t))

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={ShieldAlert} label="Repuestos críticos" value={nf(filas.length)} onClick={() => setFiltro('todos')} active={filtro === 'todos'} />
        <KpiCard icon={CheckCircle2} label="Cubiertos (stock > 0)" value={nf(filas.length - faltan.length)} tone="emerald" onClick={() => setFiltro('cubiertos')} active={filtro === 'cubiertos'} />
        <KpiCard icon={XCircle} label="Faltantes (stock = 0)" value={nf(faltan.length)} tone="red" onClick={() => setFiltro('faltan')} active={filtro === 'faltan'} />
        <KpiCard icon={DollarSign} label="Inversión requerida" value={usd(inversion)} tone="amber" sub={sinPrecio ? `${sinPrecio} sin precio en GDS` : '1 unidad por faltante'} />
      </div>
      <div className={SURFACE}>
        <div className="flex flex-wrap items-center gap-3 p-3 border-b border-slate-200/80">
          <div className="relative flex-1 min-w-56">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label="Buscar repuesto crítico" value={q} onChange={e => setQ(e.target.value)} placeholder="Part number o descripción" className="pl-9 w-full" />
          </div>
          <div className="flex flex-wrap gap-1">
            {[['todos', 'Todos'], ['faltan', 'Faltantes en Almacén'], ['cubiertos', 'Disponibles']].map(([v, l]) => (
              <button key={v} onClick={() => setFiltro(v)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer transition-colors ${filtro === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="bg-slate-50"><tr>
              <th className={TH}>Part Number</th><th className={TH}>Descripción</th><th className={TH}>Imagen</th>
              <th className={`${TH} text-right`}>Precio GDS</th><th className={`${TH} text-right`}>Stock</th><th className={TH}>Estado</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {vista.map(f => (
                <tr key={f.part_number} className="hover:bg-slate-50">
                  <td className={`${TD} font-mono text-slate-900`}>{f.part_number}</td>
                  <td className={TD}>{f.descripcion}</td>
                  <td className="px-3 py-1.5">
                    {urls[f.imagen]
                      ? <button type="button" title="Ampliar imagen" onClick={() => setAmpliada(f)}
                          className="block w-28 h-20 rounded-md border border-slate-200/80 bg-white overflow-hidden cursor-zoom-in hover:ring-2 hover:ring-emerald-500">
                          <img src={urls[f.imagen]} alt={f.descripcion} loading="lazy" className="w-full h-full object-contain" />
                        </button>
                      : <span className="text-xs text-slate-400">{f.imagen ? 'Cargando…' : 'Sin imagen'}</span>}
                  </td>
                  <td className={`${TD} text-right tabular-nums`}>{f.gds ? usd(f.precio) : <span className="text-slate-400">No está en GDS</span>}</td>
                  <td className={`${TD} text-right tabular-nums`}>{nf(f.stock)}</td>
                  <td className={TD}>{f.stock > 0 ? <StatusDot tone="emerald">Cubierto</StatusDot> : <StatusDot tone="red">Sin Stock</StatusDot>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!vista.length && <p className="text-sm text-slate-500 py-8 text-center">Sin resultados</p>}
        </div>
      </div>
      <Modal open={!!ampliada} onClose={() => setAmpliada(null)} title={ampliada ? `${ampliada.part_number} · ${ampliada.descripcion}` : ''} size="lg">
        {ampliada && <img src={urls[ampliada.imagen]} alt={ampliada.descripcion} className="w-full max-h-[70vh] object-contain bg-white" />}
      </Modal>
    </div>
  )
}
