import { useMemo, useRef, useState } from 'react'
import { Boxes, Search, PackagePlus, PackageMinus, CheckCircle2, XCircle, MapPin, ImagePlus, ShieldAlert, Plus, ArrowUp, ArrowDown, ArrowUpDown, Pencil, BarChart3, FileText, AlertTriangle, Merge, History, Layers, PackageCheck, FileSpreadsheet, ClipboardCheck, SlidersHorizontal, Timer } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { SURFACE, KpiCard, StatusDot } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { CargaStock } from '../components/almacen/CargaStock'
import { NuevoRepuesto } from '../components/almacen/NuevoRepuesto'
import { HistorialIngresos } from '../components/almacen/HistorialIngresos'
import { HistorialSalidas } from '../components/almacen/HistorialSalidas'
import { ValeSalida } from '../components/almacen/ValeSalida'
import { ReporteSalidas } from '../components/almacen/ReporteSalidas'
import { Solped, HistorialSolped } from '../components/almacen/Solped'
import { Contraste } from '../components/almacen/Contraste'
import { PorEntregar, usePorEntregar } from '../components/almacen/SeguimientoBacklog'
import { PanelAlmacen } from '../components/almacen/PanelAlmacen'
import { BuscadorRapido } from '../components/almacen/BuscadorRapido'
import { UnirRepuesto } from '../components/almacen/UnirRepuesto'
import { MinimosCriticos } from '../components/almacen/MinimosCriticos'
import { VidaUtil } from '../components/almacen/VidaUtil'
import { usePedidos, prellenarSolped } from '../components/control/PedidosAlmacen'
import { ConteoFisico, Responsable, leerResponsable } from '../components/almacen/ConteoFisico'
import { useIngresosTodos, useSalidas, useItemsAlmacen, useImagenesRepuestos, useSubirImagenCritico, useGuardarUbicaciones, useEditarRepuesto, useMarcarCritico, useAjustarStock } from '../hooks/useRepuestos'
import { normCodigo } from '../lib/repuestos'
import { similares } from '../lib/stockAlmacen'
import { excelAlmacen } from '../lib/excelAlmacen'

const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')
const PAGINA = 60
const TH = 'px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500'
const TD = 'px-3 py-2 text-sm text-slate-700'
// Valor por el que ordena cada columna; los textos vacíos van al final
const ORDEN = {
  codigo: f => f.codigo, descripcion: f => f.descripcion, ubicacion: f => f.ubicacion,
  stock: f => f.stock, minimo: f => f.minimo ?? -1, estado: f => (f.stock > 0 ? 1 : 0),
}
const comparar = (col, dir) => (a, b) => {
  const x = ORDEN[col](a), y = ORDEN[col](b)
  if (typeof x === 'number') return (x - y) * dir
  if (!x || !y) return !x - !y
  return String(x).localeCompare(String(y), 'es', { numeric: true }) * dir
}

export default function Almacen() {
  const { items, isLoading: cargando, error } = useItemsAlmacen()
  const subir = useSubirImagenCritico()
  const fileRef = useRef(null)
  const [subiendo, setSubiendo] = useState(null)
  const [filtro, setFiltro] = useState('todos')
  const [q, setQ] = useState('')
  const [ver, setVer] = useState(PAGINA)
  const [ampliada, setAmpliada] = useState(null)
  const [carga, setCarga] = useState(null)
  const [valeInicial, setValeInicial] = useState(null)
  const porEntregar = usePorEntregar()
  const ingresos = useIngresosTodos()
  const salidas = useSalidas()
  const [solpedEdit, setSolpedEdit] = useState(null)
  const [prellenado, setPrellenado] = useState(null)
  const [sel, setSel] = useState(() => new Set())
  const pedidos = usePedidos().res
  const [nuevo, setNuevo] = useState(false)
  const [unirDe, setUnirDe] = useState(null)
  const [orden, setOrden] = useState(null) // { col, dir: 1 | -1 }
  const ordenarPor = (col) => { setOrden(o => o?.col === col ? (o.dir === 1 ? { col, dir: -1 } : null) : { col, dir: 1 }); setVer(PAGINA) }
  const Th = ({ col, children, className = '' }) => {
    const activo = orden?.col === col
    const Icono = !activo ? ArrowUpDown : orden.dir === 1 ? ArrowUp : ArrowDown
    return (
      <th className={`${TH} ${className}`} aria-sort={activo ? (orden.dir === 1 ? 'ascending' : 'descending') : 'none'}>
        <button type="button" onClick={() => ordenarPor(col)}
          className={`inline-flex items-center gap-1 uppercase tracking-wide cursor-pointer hover:text-slate-900 ${activo ? 'text-slate-900' : ''}`}>
          {children}<Icono size={13} className={activo ? '' : 'text-slate-300'} aria-hidden />
        </button>
      </th>
    )
  }


  const conStock = items.filter(f => f.stock > 0).length
  const nCrit = items.filter(f => f.critico).length
  const bajo = (f) => f.minimo > 0 && f.stock <= f.minimo
  const nBajo = items.filter(bajo).length
  const sim = useMemo(() => similares(items), [items])
  const t = q.trim().toLowerCase()
  const cod = normCodigo(t).toLowerCase()
  const vista = (filtro === 'similares' ? sim : items)
    .filter(f => filtro === 'bajo' ? bajo(f) : filtro === 'faltan' ? f.stock <= 0 : filtro === 'cubiertos' ? f.stock > 0 : filtro === 'criticos' ? f.critico : true)
    .filter(f => !t || normCodigo(f.codigo).toLowerCase().includes(cod) || f.descripcion?.toLowerCase().includes(t) || f.ubicacion?.toLowerCase().includes(t))
  if (orden) vista.sort(comparar(orden.col, orden.dir))
  const visibles = vista.slice(0, ver)
  // Generar SOLPED desde Bajo mínimo / Sin stock (no toca stock)
  const conSel = filtro === 'bajo' || filtro === 'faltan'
  const pendDe = (f) => pedidos?.pend.get(normCodigo(f.codigo_norm)) ?? []
  const marcar = (k) => setSel((s0) => { const n = new Set(s0); n.has(k) ? n.delete(k) : n.add(k); return n })
  const generarSolped = () => {
    const sug = new Map((pedidos?.lista ?? []).map((r) => [r.cod, r.sugerido]))
    const elegidos = items.filter((f) => sel.has(f.key)).map((f) => {
      const cod = normCodigo(f.codigo_norm)
      return { cod, codigo: f.codigo_norm, descripcion: f.descripcion, cantidad: sug.get(cod) || (f.minimo > 0 ? f.minimo - f.stock : 1) }
    })
    setPrellenado(prellenarSolped(elegidos, pedidos?.pend)); setCarga('solped')
  }
  const urls = useImagenesRepuestos(visibles.map(f => f.imagen).filter(Boolean)).data ?? {}

  const elegirFoto = (f) => { setSubiendo(f); fileRef.current?.click() }
  const alElegir = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !subiendo) return setSubiendo(null)
    try { await subir.mutateAsync({ part_number: subiendo.critico, gds: subiendo.critico ? null : subiendo.gds, file }) }
    catch (err) { alert('No se pudo subir la imagen: ' + err.message) }
    finally { setSubiendo(null) }
  }

  return (
    <div>
      <PageHeader title="Almacén" subtitle="Todo el stock del almacén: imagen, stock y ubicación" />
      <div className="flex flex-wrap gap-2 mb-4">
        <Button variant="outline" onClick={() => setCarga('ingreso')}><PackagePlus size={16} />Ingresar guía</Button>
        <Button variant="outline" onClick={() => setCarga('salida')} disabled={cargando}><PackageMinus size={16} />Salidas</Button>
        <Button variant="outline" onClick={() => setCarga('conteo')} disabled={cargando} className="border-amber-300 text-amber-800 hover:bg-amber-50"><ClipboardCheck size={16} />Conteo físico</Button>
        <Button variant="outline" onClick={() => setCarga('minimos')} disabled={cargando}><SlidersHorizontal size={16} />Mínimos y críticos</Button>
        <Button variant="outline" onClick={() => setCarga('vida')}><Timer size={16} />Vida útil</Button>
        <Button variant="outline" onClick={() => setCarga('reporte')}><BarChart3 size={16} />Reporte de salidas</Button>
        <Button variant="outline" onClick={() => setCarga('solped')}><FileText size={16} />SOLPED</Button>
        <Button variant="outline" onClick={() => setCarga('solpedHist')}><History size={16} />Historial de SOLPED</Button>
        <Button variant="outline" onClick={() => setCarga('contraste')} className="border-violet-300 text-violet-700 hover:bg-violet-50"><Layers size={16} />Contraste</Button>
        <Button variant="outline" onClick={() => setCarga('entregar')} className={porEntregar?.length ? 'border-emerald-400 text-emerald-700 hover:bg-emerald-50' : ''}>
          <PackageCheck size={16} />Por entregar a backlogs
          {porEntregar?.length > 0 && <span className="rounded-full bg-emerald-600 text-white text-[11px] font-bold px-1.5 tabular-nums">{porEntregar.length}</span>}
        </Button>
        <Button variant="outline" disabled={cargando || !ingresos.data || !salidas.data} title="Inventario, por revisar y movimientos (ingresos + salidas)"
          onClick={() => excelAlmacen(items, ingresos.data, salidas.data).catch((e) => alert('No se pudo generar el Excel: ' + e.message))}>
          <FileSpreadsheet size={16} />Descargar Excel
        </Button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={alElegir} />
      {cargando ? <p className="text-sm text-slate-500 py-10 text-center">Cargando almacén…</p>
        : error ? <p className="text-sm text-red-600 py-10 text-center">Error: {error.message}</p>
        : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <KpiCard icon={Boxes} label="Repuestos" value={nf(items.length)} sub={`${nf(nCrit)} críticos`} onClick={() => setFiltro('todos')} active={filtro === 'todos'} />
            <KpiCard icon={CheckCircle2} label="Con stock" value={nf(conStock)} tone="emerald" sub={`${nf(items.filter(f => f.critico && f.stock > 0).length)} críticos`} onClick={() => setFiltro('cubiertos')} active={filtro === 'cubiertos'} />
            <KpiCard icon={XCircle} label="Sin stock" value={nf(items.length - conStock)} tone="red" sub={`${nf(items.filter(f => f.critico && f.stock <= 0).length)} críticos`} onClick={() => setFiltro('faltan')} active={filtro === 'faltan'} />
            <KpiCard icon={AlertTriangle} label="Bajo mínimo" value={nf(nBajo)} tone="amber" alert={nBajo > 0} sub={nBajo ? 'Reponer pronto' : 'Todo sobre el mínimo'} onClick={() => setFiltro('bajo')} active={filtro === 'bajo'} />
            <BuscadorRapido items={items} />
          </div>
          <PanelAlmacen />
          <div>
            <HistorialIngresos />
            <HistorialSalidas />
          </div>
          <div className={SURFACE}>
            <div className="flex flex-wrap items-center gap-3 p-3 border-b border-slate-200/80">
              <div className="relative flex-1 min-w-56">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                <Input aria-label="Buscar en almacén" value={q} onChange={e => { setQ(e.target.value); setVer(PAGINA) }} placeholder="Código, descripción o ubicación" className="pl-9 w-full" />
              </div>
              <div className="flex flex-wrap gap-1">
                {[['similares', 'Similares', sim.length], ['todos', 'Todos', items.length], ['cubiertos', 'Con stock', conStock], ['faltan', 'Sin stock', items.length - conStock], ['bajo', 'Bajo mínimo', nBajo], ['criticos', 'Críticos', nCrit]].map(([k, txt, n]) => (
                  <button key={k} type="button" aria-pressed={filtro === k} onClick={() => { setFiltro(k); setVer(PAGINA) }}
                    title={k === 'similares' ? 'Posibles duplicados para unir: creados desde una guía sin código + los que se parecen' : undefined}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium tabular-nums cursor-pointer transition-colors ${filtro === k ? 'bg-slate-900 text-white' : k === 'similares' ? 'bg-amber-100 text-amber-800 hover:bg-amber-200' : 'text-slate-600 hover:bg-slate-100'}`}>
                    {txt} · {nf(n)}
                  </button>
                ))}
              </div>
              <Button onClick={() => setNuevo(true)}><Plus size={14} /> Agregar repuesto</Button>
            </div>
            {conSel && (
              <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200/80 bg-slate-50/60">
                <Button variant="outline" onClick={() => setSel(new Set(visibles.filter((f) => !pendDe(f).length).map((f) => f.key)))} disabled={!pedidos}>Marcar los SIN PEDIR</Button>
                {sel.size > 0 && <button type="button" onClick={() => setSel(new Set())} className="text-xs text-slate-500 hover:underline cursor-pointer">Quitar marcas</button>}
                <span className="text-xs text-slate-500">Marca solo los que se ven en pantalla.</span>
                <Button className="ml-auto" onClick={generarSolped} disabled={!sel.size}><FileText size={14} />Generar SOLPED con seleccionados ({sel.size})</Button>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[940px]">
                <thead className="bg-slate-50"><tr>
                  {conSel && <th className={`${TH} w-8`}><span className="sr-only">Seleccionar</span></th>}
                  <Th col="codigo">Código</Th><Th col="descripcion">Descripción</Th><th className={TH}>Imagen</th>
                  <Th col="ubicacion">Ubicación</Th><Th col="stock" className="text-right">Stock</Th><Th col="minimo" className="text-right">Mínimo</Th><Th col="estado">Estado</Th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {visibles.map(f => (
                    <tr key={f.key} className={sel.has(f.key) && conSel ? 'bg-emerald-50/60' : 'hover:bg-slate-50'}>
                      {conSel && <td className={TD}><input type="checkbox" checked={sel.has(f.key)} onChange={() => marcar(f.key)} aria-label={`Seleccionar ${f.codigo}`} className="w-4 h-4 accent-emerald-600 cursor-pointer" /></td>}
                      <td className={`${TD} font-mono text-slate-900 whitespace-nowrap`}>
                        <Editable item={f} campo="codigo" valor={f.codigo} />
                        {/* los críticos no se unen: su lista se enlaza por este código */}
                        {f.fila && !f.critico && (
                          <button type="button" onClick={() => setUnirDe(f)} title="Unir con otro repuesto (duplicado)" aria-label={`Unir ${f.codigo} con otro repuesto`}
                            className={`ml-1 inline-flex items-center gap-1 rounded-full font-sans text-[11px] px-2 py-0.5 align-middle cursor-pointer transition-colors ${filtro === 'similares' ? 'border border-amber-300 bg-amber-100 text-amber-800 font-semibold hover:bg-amber-200 hover:border-amber-400' : 'border border-dashed border-slate-300 text-slate-500 font-medium hover:border-emerald-500 hover:text-emerald-700'}`}>
                            <Merge size={12} aria-hidden />Unir con…
                          </button>
                        )}
                      </td>
                      <td className={TD}>
                        <Editable item={f} campo="descripcion" valor={f.descripcion} />
                        <MarcaCritico item={f} />
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-2">
                          {urls[f.imagen]
                            ? <button type="button" title="Ampliar imagen" onClick={() => setAmpliada(f)}
                                className="block w-28 h-20 rounded-md border border-slate-200/80 bg-white overflow-hidden cursor-zoom-in hover:ring-2 hover:ring-emerald-500">
                                <img src={urls[f.imagen]} alt={f.descripcion} loading="lazy" className="w-full h-full object-contain" />
                              </button>
                            : <span className="text-xs text-slate-400 w-28">{f.imagen ? 'Cargando…' : 'Sin imagen'}</span>}
                          <button type="button" onClick={() => elegirFoto(f)} disabled={!!subiendo}
                            title={f.imagen ? 'Cambiar imagen' : 'Subir imagen'} aria-label={`${f.imagen ? 'Cambiar' : 'Subir'} imagen de ${f.codigo}`}
                            className="p-2 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer disabled:opacity-40 disabled:cursor-wait">
                            {subiendo?.key === f.key ? <span className="text-xs">Subiendo…</span> : <ImagePlus size={16} />}
                          </button>
                        </div>
                      </td>
                      <td className={TD}><Ubicacion item={f} /></td>
                      <td className={`${TD} text-right tabular-nums`}><Editable item={f} campo="stock" valor={f.stock} texto={nf(f.stock)} /></td>
                      <td className={`${TD} text-right tabular-nums`}><Editable item={f} campo="stock_minimo" valor={f.minimo} texto={f.minimo > 0 ? nf(f.minimo) : <span className="text-slate-400">—</span>} /></td>
                      <td className={TD}>{f.stock <= 0 ? <StatusDot tone="red">Sin stock</StatusDot> : bajo(f) ? <StatusDot tone="amber">Bajo mínimo</StatusDot> : <StatusDot tone="emerald">Con stock</StatusDot>}
                        {conSel && pendDe(f).map((p) => <span key={p.numero} className="block text-[11px] font-medium text-amber-700">Ya en SOLPED N° {p.numero} (faltan {nf(p.falta)})</span>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!vista.length && <p className="text-sm text-slate-500 py-8 text-center">Sin resultados</p>}
            </div>
          </div>
          {vista.length > ver && (
            <Button variant="outline" className="self-center" onClick={() => setVer(v => v + PAGINA)}>Mostrar más ({nf(vista.length - ver)} restantes)</Button>
          )}
        </div>
      )}
      {carga === 'ingreso' && <CargaStock modo={carga} onClose={() => setCarga(null)} />}
      <ValeSalida open={carga === 'salida'} onClose={() => { setCarga(null); setValeInicial(null) }} items={items} inicial={valeInicial} />
      {carga === 'entregar' && <PorEntregar lista={porEntregar} onClose={() => setCarga(null)} onEntregar={(filas) => { setValeInicial(filas); setCarga('salida') }} />}
      {carga === 'minimos' && <MinimosCriticos items={items} onClose={() => setCarga(null)} />}
      {carga === 'vida' && <VidaUtil onClose={() => setCarga(null)} />}
      {carga === 'conteo' && <ConteoFisico items={items} onClose={() => setCarga(null)} />}
      {carga === 'reporte' && <ReporteSalidas open onClose={() => setCarga(null)} />}
      {carga === 'solped' && <Solped onClose={() => { setCarga(solpedEdit ? 'solpedHist' : null); setSolpedEdit(null); if (prellenado) { setPrellenado(null); setSel(new Set()) } }} items={items} inicial={solpedEdit} prellenado={prellenado} />}
      {carga === 'contraste' && <Contraste onClose={() => setCarga(null)} items={items} />}
      {carga === 'solpedHist' && <HistorialSolped onClose={() => setCarga(null)} onEditar={(x) => { setSolpedEdit(x); setCarga('solped') }} />}
      <Modal open={!!ampliada} onClose={() => setAmpliada(null)} title={ampliada ? `${ampliada.codigo} · ${ampliada.descripcion}` : ''} size="lg">
        {ampliada && <img src={urls[ampliada.imagen]} alt={ampliada.descripcion} className="w-full max-h-[70vh] object-contain bg-white" />}
      </Modal>
      <Modal open={nuevo} onClose={() => setNuevo(false)} title="Agregar repuesto" size="md">
        {nuevo && <NuevoRepuesto items={items} onClose={() => setNuevo(false)} onExiste={(c) => { setQ(c); setVer(PAGINA); setFiltro('todos'); setNuevo(false) }} />}
      </Modal>
      <Modal open={!!unirDe} onClose={() => setUnirDe(null)} title={unirDe ? `Unir ${unirDe.codigo} con…` : ''} size="xl">
        {unirDe && <UnirRepuesto dup={unirDe} items={items} onClose={() => setUnirDe(null)} />}
      </Modal>
    </div>
  )
}

// Valor con lápiz: al tocarlo se vuelve un cuadrito editable (Enter guarda, Esc cancela)
function Editable({ item, campo, valor, texto = valor }) {
  const editar = useEditarRepuesto()
  const ajustar = useAjustarStock()
  const [editando, setEditando] = useState(false)
  const [corregir, setCorregir] = useState(null) // stock nuevo: pide responsable antes de guardar
  const [resp, setResp] = useState(leerResponsable)
  const numero = campo === 'stock' || campo === 'stock_minimo'
  if (editar.isPending || ajustar.isPending) return <span className="text-xs text-slate-400">Guardando…</span>
  if (corregir != null) return (
    <Modal open onClose={() => setCorregir(null)} title={`Corrección manual · ${item.codigo}`} size="sm">
      <div className="flex flex-col gap-3 text-left">
        <p className="text-sm text-slate-700">{item.descripcion}</p>
        <p className="text-lg font-bold tabular-nums">Stock {nf(valor)} → {nf(corregir)}</p>
        <Responsable value={resp} onChange={setResp} />
        <p className="text-xs text-slate-500">Queda registrado en el historial de ajustes (motivo: Corrección manual).</p>
        <Button disabled={!resp.trim()} onClick={() => {
          ajustar.mutate({ filas: [{ item, fisico: corregir }], motivo: 'Corrección manual', responsable: resp.trim() },
            { onError: (err) => alert('No se pudo guardar: ' + err.message) })
          setCorregir(null)
        }}>Guardar corrección</Button>
      </div>
    </Modal>
  )
  if (editando) {
    const confirmar = (v) => {
      setEditando(false)
      if (String(v).trim() === String(valor ?? '').trim()) return
      if (campo === 'stock') return setCorregir(Math.max(0, Number(v) || 0))
      editar.mutate({ item, campo, valor: v }, { onError: (err) => alert('No se pudo guardar: ' + err.message) })
    }
    return (
      <input autoFocus defaultValue={valor ?? ''} aria-label={`Editar ${campo} de ${item.codigo}`}
        type={numero ? 'number' : 'text'} min={numero ? 0 : undefined} step={numero ? 'any' : undefined}
        onBlur={e => confirmar(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditando(false) }}
        className={`border border-slate-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 ${numero ? 'w-24 text-right' : campo === 'codigo' ? 'w-36 font-mono' : 'w-full min-w-48'}`} />
    )
  }
  return (
    <span className="inline-flex items-center gap-1">
      {texto}
      <button type="button" onClick={() => setEditando(true)} title="Editar" aria-label={`Editar ${campo} de ${item.codigo}`}
        className="p-1 rounded text-slate-300 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer">
        <Pencil size={13} aria-hidden />
      </button>
    </span>
  )
}

// Etiqueta "Crítico" (clic para quitarla) o botón discreto "Marcar crítico"
function MarcaCritico({ item }) {
  const marcar = useMarcarCritico()
  const err = (e) => alert('No se pudo guardar: ' + e.message)
  if (marcar.isPending) return <span className="ml-2 text-xs text-slate-400">Guardando…</span>
  if (item.critico) return (
    <button type="button" title="Quitar de críticos" aria-label={`Quitar ${item.codigo} de críticos`}
      onClick={() => confirm(`¿Quitar ${item.codigo} de la lista de críticos?${item.fila ? '' : ' Como no está en almacén, desaparecerá de esta tabla.'}`) && marcar.mutate({ item, critico: false }, { onError: err })}
      className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-medium px-2 py-0.5 align-middle cursor-pointer hover:bg-amber-200">
      <ShieldAlert size={12} aria-hidden />Crítico
    </button>
  )
  return (
    <button type="button" title="Marcar como crítico" onClick={() => marcar.mutate({ item, critico: true }, { onError: err })}
      className="ml-2 inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 text-slate-400 text-[11px] font-medium px-2 py-0.5 align-middle cursor-pointer hover:border-amber-500 hover:text-amber-700">
      <ShieldAlert size={12} aria-hidden />Marcar crítico
    </button>
  )
}

// Sin ubicación: botón "Agregar ubicación" que se vuelve un cuadrito para escribirla (Enter guarda, Esc cancela)
function Ubicacion({ item }) {
  const guardar = useGuardarUbicaciones()
  const [editando, setEditando] = useState(false)
  if (guardar.isPending) return <span className="text-xs text-slate-400">Guardando…</span>
  if (!editando && item.ubicacion) return (
    <button type="button" onClick={() => setEditando(true)} title="Cambiar ubicación"
      className="group inline-flex items-center gap-1 font-medium text-slate-800 whitespace-nowrap cursor-pointer hover:text-emerald-700">
      <MapPin size={13} className="text-slate-400" aria-hidden />{item.ubicacion}<Pencil size={11} className="opacity-0 group-hover:opacity-60" aria-hidden />
    </button>
  )
  if (!editando) return (
    <button type="button" onClick={() => setEditando(true)}
      className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-xs text-slate-500 hover:border-emerald-500 hover:text-emerald-700 cursor-pointer whitespace-nowrap">
      <Plus size={12} aria-hidden />Agregar ubicación
    </button>
  )
  const confirmar = (v) => {
    setEditando(false)
    const ubicacion = v.trim().toUpperCase()
    if (ubicacion && ubicacion !== item.ubicacion) guardar.mutate([{ codigo_norm: item.codigo_norm, ubicacion }], { onError: (err) => alert('No se pudo guardar la ubicación: ' + err.message) })
  }
  return (
    <input autoFocus aria-label={`Ubicación de ${item.codigo}`} placeholder="Ej. B04" defaultValue={item.ubicacion ?? ''}
      onBlur={e => confirmar(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditando(false) }}
      className="w-24 border border-slate-300 rounded-lg px-2 py-1 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500" />
  )
}
