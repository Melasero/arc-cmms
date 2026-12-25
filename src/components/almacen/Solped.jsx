import { useMemo, useState } from 'react'
import { Plus, Trash2, Printer, Search, PencilLine, Save, FileDown, FileSpreadsheet, Copy } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input, Select } from '../ui/Input'
import { useEquiposSelect } from '../../hooks/useOrdenes'
import { normCodigo } from '../../lib/repuestos'
import { useSolpeds, useGuardarSolped, useBorrarSolped, useAltaCodigosSolped } from '../../hooks/useRepuestos'
import { excelSolpeds } from '../../lib/excelAlmacen'

const hoy = () => new Date().toLocaleDateString('sv-SE')
const fmt = (d) => d.split('-').reverse().join('/')
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const IN = 'w-full border border-slate-200/80 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums'
const TH = 'px-2 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'
const filaVacia = () => ({ categoria: '', parte: '', descripcion: '', cantidad: '', um: 'UND', marca: '', atencion: 'URGENTE', obs: '' })
const KEY = 'arc-solped'
// Imagen "Mejora continua" de la columna K del formato de logística (URL absoluta: la hoja se abre en otra ventana)
export const MEJORA = new URL(import.meta.env.BASE_URL + 'solped-mejora.png', location.href).href
const leerPrefs = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { return {} } }

// Logo American Rent a Car redibujado en vector para que imprima nítido
const LOGO = `<svg viewBox="0 0 560 130" style="width:100%;max-height:78px" xmlns="http://www.w3.org/2000/svg">
  <rect x="5" y="5" width="40" height="40" fill="#fff" stroke="#c9c9c9"/><polygon points="5,5 45,5 5,45" fill="#e3242b"/>
  <rect x="85" y="5" width="40" height="40" fill="#2f6db5"/><rect x="45" y="45" width="40" height="40" fill="#1d4f94"/>
  <rect x="5" y="85" width="40" height="40" fill="#2f6db5"/><rect x="85" y="85" width="40" height="40" fill="#2f6db5"/>
  <text x="150" y="68" font-family="Arial,Helvetica,sans-serif" font-size="74" fill="#e3242b">American</text>
  <text x="196" y="122" font-family="Arial,Helvetica,sans-serif" font-size="50" fill="#1f5fa8">Rent a Car</text></svg>`

// Hoja impresa: réplica del Excel "SOLICITUD DE PEDIDO" de logística (con letras de columna y números de fila)
export function htmlSolped(h, filas, imprimir = true) {
  const C = (txt, cls = '', span = '') => `<td class="${cls}" ${span}>${txt}</td>`
  const n = () => '<td class="rn"></td>' // celda invisible: mantiene el alto de filas vacías (firma)
  const items = [...filas, filaVacia()] // siempre queda una fila numerada en blanco, como el formato
  const pie = 12 + items.length
  const filasItems = items.map((f, i) => `<tr class="it">${n(12 + i)}${C(i + 1, 'c')}${C(esc(f.categoria), 'c')}${C(esc(f.parte), 'c')}${C(esc(f.descripcion))}${C(esc(f.cantidad), 'c')}${C(f.descripcion ? esc(f.um) : '', 'c')}${C(esc(f.marca), 'c')}${f.descripcion ? C(esc(f.atencion), f.atencion === 'URGENTE' ? 'urg' : 'c b') : C('')}${C(esc(f.obs))}</tr>`).join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>SOLPED ${esc(h.numero)}</title><style>
  @page{size:A4 landscape;margin:10mm}
  body{font-family:Calibri,Arial,sans-serif;margin:0;color:#000}
  table{border-collapse:collapse;table-layout:fixed;width:100%}
  td{border:1px solid #000;font-size:10px;padding:1px 4px;height:15px;overflow:hidden;white-space:nowrap;line-height:1.2;vertical-align:middle}
  .rn{border:none;padding:0}
  .c{text-align:center}.b{font-weight:bold}.g{background:#d9d9d9;font-weight:bold;text-align:center}
  .az{background:#9bc2e6;font-weight:bold;text-align:center}
  .urg{background:#ff0000;color:#fff;font-weight:bold;text-align:center}
  .logo{text-align:center;vertical-align:middle;padding:4px 10px}
  .tit{font-size:21px;font-weight:bold;text-align:center}
  .hd td{height:44px;font-weight:bold;text-align:center;white-space:normal}
  .grande{font-size:18px;font-weight:bold;text-align:center}
  @media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  </style></head><body><table>
  <colgroup>${[0, 47, 330, 106, 647, 120, 158, 362, 195, 709].map((w) => `<col style="width:${(w / 26.74).toFixed(2)}%">`).join('')}</colgroup>
  <tr>${n(1)}<td class="logo" colspan="3" rowspan="5">${LOGO}</td>${C('', '', 'colspan="5"')}${C(`<img src="${MEJORA}" style="width:50%">`, 'c', 'rowspan="9"')}</tr>
  <tr>${n(2)}${C(`REGISTRO LOGISTICA - ARC - ${h.fecha.slice(0, 4)}`, 'c', 'colspan="5" style="background:#d9d9d9"')}</tr>
  <tr>${n(3)}${C(`SOLICITUD DE PEDIDO ${esc(h.numero)} REG-LOGC-${h.fecha.slice(0, 4)}`, 'tit', 'colspan="4" rowspan="3"')}${C('<b>Versión:</b> 003', 'c')}</tr>
  <tr>${n(4)}${C('<b>Pág.</b> 1 de 1', 'c')}</tr>
  <tr>${n(5)}${C('REV-DIC23-OP', 'c b')}</tr>
  <tr>${n(6)}${C('SOLICITANTE', 'g', 'colspan="2" rowspan="2"')}${C(esc(h.solicitante), 'c b', 'colspan="3" rowspan="2"')}${C('FECHA', 'g', 'rowspan="2"')}${C('UNIDAD OPERATIVA', 'g', 'rowspan="2"')}${C('REGISTRO', 'g', 'rowspan="2"')}</tr>
  <tr>${n(7)}</tr>
  <tr>${n(8)}${C('AREA', 'g', 'colspan="2" rowspan="2"')}${C(esc(h.area), 'c b', 'colspan="3" rowspan="2"')}${C(fmt(h.fecha), 'c b', 'rowspan="2" style="font-size:13px"')}${C(esc(h.unidad), 'grande', 'rowspan="2"')}${C(esc(h.registro), 'c b', 'rowspan="2"')}</tr>
  <tr>${n(9)}</tr>
  <tr>${n(10)}${C('SOLICITUD DE REPUESTOS', 'az', 'colspan="9"')}</tr>
  <tr class="hd">${n(11)}${C('N°')}${C('PLACA O CATEGORIA DE PEDIDO')}${C('N° PARTE')}${C('DESCRIPCION DE REPUESTO')}${C('CANTD. SOLIC.')}${C('UNIDAD MEDIDA')}${C('DETALLES / MARCA')}${C('TIPO DE ATENCION')}${C('OBSERVACIONES /CONDICION')}</tr>
  ${filasItems}
  <tr>${n(pie)}${C('', '', 'colspan="6"')}${C('', '', 'colspan="3"')}</tr>
  <tr>${n(pie + 1)}${C('SOLICITANTE', 'az', 'colspan="4"')}${C('', 'az', 'colspan="3"')}${C('', 'az', 'colspan="2"')}</tr>
  <tr>${n(pie + 2)}${C('V°B° LOGISTICA - UNIDAD OPERATIVA', 'c b', 'colspan="4"')}${C('V°B° JEFE DE AREA', 'c b', 'colspan="3"')}${C('V°B° RESIDENCIA', 'c b', 'colspan="2"')}</tr>
  <tr>${n(pie + 3)}${C('', '', 'colspan="4" rowspan="4"')}${C('', '', 'colspan="3" rowspan="4"')}${C('', '', 'colspan="2" rowspan="4"')}</tr>
  <tr>${n(pie + 4)}</tr><tr>${n(pie + 5)}</tr><tr>${n(pie + 6)}</tr>
  <tr>${n(pie + 7)}${C('Firma y Sello', 'c b', 'colspan="4"')}${C('Firma y Sello', 'c b', 'colspan="3"')}${C('Firma y Sello', 'c b', 'colspan="2"')}</tr>
  </table>${imprimir ? '<script>window.onload = () => window.print()</script>' : ''}</body></html>`
}

// Descarga la SOLPED como archivo PDF (A4 horizontal), dibujando la misma hoja en un iframe oculto
async function descargarPdf(h, filas) {
  const [{ jsPDF }, { toJpeg }] = await Promise.all([import('jspdf'), import('html-to-image')])
  const fr = document.createElement('iframe')
  fr.style.cssText = 'position:fixed;left:-10000px;top:0;width:1123px;height:794px;border:0'
  document.body.appendChild(fr)
  try {
    fr.contentDocument.open(); fr.contentDocument.write(htmlSolped(h, filas, false)); fr.contentDocument.close()
    await new Promise((r) => setTimeout(r, 300))
    await Promise.all([...fr.contentDocument.images].map((i) => i.decode().catch(() => {})))
    const body = fr.contentDocument.body
    const w = body.scrollWidth, alto = body.scrollHeight
    const img = await toJpeg(body, { quality: 0.9, pixelRatio: 2, backgroundColor: '#fff', width: w, height: alto })
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    const W = 297 - 20, H = Math.min(210 - 20, (alto * W) / w)
    pdf.addImage(img, 'JPEG', 10, 10, (w * H) / alto, H)
    pdf.save(`SOLPED ${h.numero}.pdf`)
  } finally { fr.remove() }
}

// Abre el formato en una ventana nueva y lanza la impresión. false = el navegador bloqueó la ventana.
const abrirImpresion = (h, filas) => {
  const w = window.open('', '_blank', 'width=1200,height=800')
  if (!w) { alert('El navegador bloqueó la ventana de impresión: permite ventanas emergentes para esta página.'); return false }
  w.document.write(htmlSolped(h, filas))
  w.document.close()
  return true
}

// SOLPED: genera el formato oficial para imprimir y lo guarda en el histórico; no toca el stock.
// inicial = fila del histórico a editar (borrador o emitida); prellenado = { filas, avisos } desde faltantes (nada se guarda hasta Guardar/Imprimir/PDF)
// N° comparable: sin espacios ni ceros a la izquierda ("0372" = "372"; "372-A" se compara tal cual)
const numKey = (n) => String(n ?? '').replace(/\s+/g, '').toUpperCase().replace(/^0+(?=.)/, '')
export const filaSolped = (codigo, descripcion, cantidad) => ({ ...filaVacia(), parte: codigo, descripcion: `${codigo} - ${descripcion ?? ''}`, cantidad: String(cantidad) })
// panel: (opcional) revisión en vivo de lo que se está editando, encima de la tabla
export function Solped({ onClose, items, inicial, prellenado, panel }) {
  const prefs = leerPrefs()
  const [id, setId] = useState(inicial?.id ?? null)
  const [h, setH] = useState(() => inicial ? { ...inicial.cabecera, numero: inicial.numero } : {
    numero: Number(prefs.numero) ? String(Number(prefs.numero) + 1) : '', solicitante: prefs.solicitante ?? '',
    area: 'LOGISTICA', fecha: hoy(), unidad: 'ANDAYCHAGUA', registro: 'ARC-LOG', ...(prellenado?.origen && { origen: prellenado.origen }),
  })
  const [filas, setFilas] = useState(() => inicial?.filas.length ? inicial.filas.map((f) => ({ ...filaVacia(), ...f })) : prellenado?.filas.length ? prellenado.filas : [filaVacia()])
  const equipos = useEquiposSelect().data ?? []
  const guardar = useGuardarSolped()
  const alta = useAltaCodigosSolped()
  const [altas, setAltas] = useState('')
  const existentes = useSolpeds().data ?? []
  const porNorm = useMemo(() => new Map(items.map((i) => [i.codigo_norm, i])), [items])
  const setHdr = (k) => (e) => setH((x) => ({ ...x, [k]: e.target.value }))
  const setF = (i, patch) => setFilas((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const alParte = (i, v) => {
    const it = porNorm.get(normCodigo(v))
    setF(i, it ? { parte: it.codigo_norm, descripcion: `${it.codigo_norm} - ${it.descripcion}` } : { parte: v })
  }
  const validas = filas.filter((f) => f.descripcion.trim())

  const [aviso, setAviso] = useState('')
  // N° ya usado por otra SOLPED: no se guarda nada; se ofrece el N° libre o reemplazarla escribiendo su N°
  const [choque, setChoque] = useState(null)
  const [confirmaN, setConfirmaN] = useState('')
  const libre = String(Math.max(0, ...existentes.map((s) => Number(numKey(s.numero)) || 0)) + 1)
  const valido = () => {
    if (!h.numero.trim()) { alert('Pon el N° de la solicitud de pedido.'); return false }
    if (!validas.length) { alert('Agrega al menos un repuesto con descripción.'); return false }
    const previa = !id && existentes.find((s) => numKey(s.numero) === numKey(h.numero))
    if (previa) { setChoque(previa); setConfirmaN(''); setAviso(''); return false }
    return true
  }
  const usarLibre = () => { setH((x) => ({ ...x, numero: libre })); setChoque(null); setAviso(`N° cambiado a ${libre}. Toca de nuevo Guardar, PDF, Excel o Imprimir.`) }
  // reemplazo: se edita la SOLPED anterior por su id (aunque su N° esté escrito distinto, ej. "0372")
  const reemplazar = () => { setId(choque.id); setH((x) => ({ ...x, numero: choque.numero })); setChoque(null); setAviso(`Se reemplazará la SOLPED N° ${choque.numero}. Toca de nuevo Guardar, PDF, Excel o Imprimir.`) }
  // Guardar solo = borrador; imprimir o PDF la marcan como emitida. Todo queda en el histórico.
  const alHistorico = (msgOk, emitida = false) => {
    const cab = { ...h, emitida: emitida || !!h.emitida }
    setH(cab)
    guardar.mutate({ id, cabecera: cab, filas: validas }, {
      onSuccess: (nid) => {
        setId(nid); if (msgOk) setAviso(msgOk)
        const sinAlmacen = validas.filter((f) => normCodigo(f.parte) && !porNorm.has(normCodigo(f.parte)))
        if (sinAlmacen.length) alta.mutate(sinAlmacen, {
          onSuccess: (n) => n && setAltas(`${n} código${n === 1 ? '' : 's'} nuevo${n === 1 ? ' quedó' : 's quedaron'} en almacén con stock 0 (ya aparece${n === 1 ? '' : 'n'} en las búsquedas).`),
          onError: (e) => alert('La SOLPED se guardó, pero no se pudieron dar de alta los códigos nuevos en almacén: ' + e.message),
        })
      },
      onError: (e) => alert('No se pudo guardar en el histórico: ' + e.message),
    })
    if (!inicial?.id) try { localStorage.setItem(KEY, JSON.stringify({ numero: h.numero, solicitante: h.solicitante })) } catch { /* solo recuerda el último N° */ }
  }
  const guardarSolo = () => { if (valido()) alHistorico(`SOLPED N° ${h.numero} guardada${h.emitida ? '' : ' como borrador'}.`) }
  // Se guarda primero: aunque falle la ventana o el PDF, la SOLPED queda en el histórico
  const imprimir = () => { if (!valido()) return; alHistorico(`SOLPED N° ${h.numero} guardada en el histórico.`, true); abrirImpresion(h, validas) }
  const [haciendoPdf, setHaciendoPdf] = useState(false)
  const pdf = async () => {
    if (!valido()) return
    alHistorico(`SOLPED N° ${h.numero} guardada en el histórico.`, true)
    setHaciendoPdf(true)
    try { await descargarPdf(h, validas); setAviso(`PDF descargado y SOLPED N° ${h.numero} guardada en el histórico.`) }
    catch (e) { alert('No se pudo generar el PDF (la SOLPED sí quedó guardada): ' + (e?.message ?? e)) }
    finally { setHaciendoPdf(false) }
  }
  const excel = async () => {
    if (!valido()) return
    alHistorico(`SOLPED N° ${h.numero} guardada en el histórico.`, true)
    try { await excelSolpeds([{ numero: h.numero, cabecera: h, filas: validas }], `solped_${h.numero}.xlsx`, LOGO, MEJORA) }
    catch (e) { alert('No se pudo generar el Excel (la SOLPED sí quedó guardada): ' + (e?.message ?? e)) }
  }

  return (
    <Modal open onClose={onClose} title={inicial?.id ? `Editar SOLPED N° ${inicial.numero}` : inicial ? `Nueva SOLPED (copia de la N° ${inicial.copiaDe})` : 'Solicitud de pedido (SOLPED)'} size="xl" safeClose>
      {prellenado?.avisos?.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Ya pedidos o con stock — revisa si los quitas:</p>
          <ul className="mt-1 text-xs space-y-0.5">{prellenado.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
        <Input label="N° de solicitud *" value={h.numero} onChange={(e) => { setChoque(null); setHdr('numero')(e) }} placeholder="368" />
        <div className="md:col-span-2"><Input label="Solicitante" value={h.solicitante} onChange={setHdr('solicitante')} placeholder="ABEL ROQUE" /></div>
        <Input label="Área" value={h.area} onChange={setHdr('area')} />
        <Input label="Fecha" type="date" value={h.fecha} onChange={(e) => e.target.value && setHdr('fecha')(e)} />
        <Input label="Unidad operativa" value={h.unidad} onChange={setHdr('unidad')} />
      </div>
      {panel?.({ id, filas, setFilas, emitida: !!h.emitida })}
      <datalist id="solped-partes">{items.map((i) => <option key={i.key} value={i.codigo_norm}>{i.descripcion}</option>)}</datalist>
      <datalist id="solped-equipos">{equipos.map((e) => <option key={e.id} value={e.codigo}>{e.nombre}</option>)}</datalist>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1200px] text-sm">
          <thead className="bg-slate-50"><tr>
            <th className={TH}>N°</th><th className={TH}>Categoría (equipo)</th><th className={TH}>N. Parte</th><th className={TH}>Descripción</th>
            <th className={TH}>Cant.</th><th className={TH}>U.M.</th><th className={TH}>Marca</th><th className={TH}>Atención</th><th className={TH}>Observaciones / condición</th><th />
          </tr></thead>
          <tbody>
            {filas.map((f, i) => (
              <tr key={i}>
                <td className="px-2 text-slate-400">{i + 1}</td>
                <td className="px-1 py-1.5 w-32"><input list="solped-equipos" value={f.categoria} onChange={(e) => setF(i, { categoria: e.target.value.toUpperCase() })} placeholder="ARC-6" aria-label={`Categoría fila ${i + 1}`} className={IN} /></td>
                <td className="px-1 py-1.5 w-32"><input list="solped-partes" value={f.parte} onChange={(e) => alParte(i, e.target.value)} placeholder="Buscar…" aria-label={`N. parte fila ${i + 1}`} className={`${IN} font-mono`} /></td>
                <td className="px-1 py-1.5"><input value={f.descripcion} onChange={(e) => setF(i, { descripcion: e.target.value.toUpperCase() })} aria-label={`Descripción fila ${i + 1}`} className={IN} /></td>
                <td className="px-1 py-1.5 w-20"><input type="number" min="0" value={f.cantidad} onChange={(e) => setF(i, { cantidad: e.target.value })} aria-label={`Cantidad fila ${i + 1}`} className={IN} /></td>
                <td className="px-1 py-1.5 w-20"><input value={f.um} onChange={(e) => setF(i, { um: e.target.value.toUpperCase() })} aria-label={`Unidad fila ${i + 1}`} className={IN} /></td>
                <td className="px-1 py-1.5 w-28"><input value={f.marca} onChange={(e) => setF(i, { marca: e.target.value.toUpperCase() })} aria-label={`Marca fila ${i + 1}`} className={IN} /></td>
                <td className="px-1 py-1.5 w-32">
                  <Select value={f.atencion} onChange={(e) => setF(i, { atencion: e.target.value })} aria-label={`Tipo de atención fila ${i + 1}`}>
                    <option>URGENTE</option><option>NORMAL</option>
                  </Select>
                </td>
                <td className="px-1 py-1.5 w-56"><input value={f.obs ?? ''} onChange={(e) => setF(i, { obs: e.target.value.toUpperCase() })} aria-label={`Observaciones fila ${i + 1}`} className={IN} /></td>
                <td className="px-1">
                  <button type="button" onClick={() => setFilas((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : [filaVacia()]))} title="Quitar fila"
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 size={15} aria-label="Quitar fila" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <Button variant="outline" size="sm" onClick={() => setFilas((xs) => [...xs, filaVacia()])}><Plus size={14} />Agregar fila</Button>
        <span className="text-xs text-slate-500">No cambia el stock.</span>
        <span className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" onClick={guardarSolo} disabled={guardar.isPending}><Save size={16} />{h.emitida ? 'Guardar' : 'Guardar borrador'}</Button>
          <Button variant="outline" onClick={pdf} disabled={haciendoPdf}><FileDown size={16} />{haciendoPdf ? 'Generando PDF…' : 'Guardar PDF'}</Button>
          <Button variant="outline" onClick={excel}><FileSpreadsheet size={16} />Excel</Button>
          <Button onClick={imprimir}><Printer size={16} />Imprimir</Button>
        </span>
      </div>
      {choque && (
        <div role="alert" className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-semibold">El N° {h.numero.trim()} ya existe: SOLPED N° {choque.numero} del {choque.fecha}{choque.cabecera?.emitida === false ? ' (borrador)' : ''}. No se guardó nada.</p>
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <Button onClick={usarLibre}>Usar N° libre ({libre})</Button>
            <label className="text-xs">Para reemplazarla, escribe el N° {choque.numero}
              <input value={confirmaN} onChange={(e) => setConfirmaN(e.target.value)} aria-label="N° a reemplazar" className={`${IN} mt-1 w-28 bg-white`} />
            </label>
            <Button variant="outline" disabled={confirmaN.trim() !== String(choque.numero).trim()} onClick={reemplazar}>Reemplazar la N° {choque.numero}</Button>
          </div>
        </div>
      )}
      {aviso && <p role="status" className="mt-2 text-sm text-emerald-700">{aviso}</p>}
      {altas && <p role="status" className="mt-1 text-sm text-emerald-700">{altas}</p>}
    </Modal>
  )
}

// Histórico de SOLPED: borradores y emitidas; editar, reimprimir o borrar
export function HistorialSolped({ onClose, onEditar }) {
  const { data = [], error, isLoading } = useSolpeds()
  const borrar = useBorrarSolped()
  const [q, setQ] = useState('')
  const t = q.trim().toLowerCase()
  // Copia sin id: al guardar crea una SOLPED nueva y la original no se toca
  const duplicar = (x) => {
    const numero = String(Math.max(0, ...data.map((s) => Number(s.numero) || 0)) + 1)
    onEditar({ ...x, id: undefined, copiaDe: x.numero, numero, cabecera: { ...x.cabecera, numero, fecha: hoy(), emitida: false, origen: undefined } }) // la copia no es del mismo PM
  }
  const vista = data.filter((x) => !t || [x.numero, x.cabecera?.solicitante, ...x.filas.flatMap((f) => [f.parte, f.descripcion, f.categoria])].some((v) => v?.toLowerCase().includes(t)))
  const alBorrar = (x) => {
    if (!confirm(`¿Borrar la SOLPED N° ${x.numero}? No se puede deshacer.`)) return
    borrar.mutate(x.id, { onError: (e) => alert('No se pudo borrar: ' + e.message) })
  }
  return (
    <Modal open onClose={onClose} title="Historial de SOLPED" size="xl">
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <p className="text-sm text-slate-600"><span className="tabular-nums">{data.length}</span> guardadas · {data.filter((x) => x.cabecera?.emitida === false).length} borradores</p>
        <Button variant="outline" size="sm" className="ml-auto" disabled={!vista.length} onClick={() => excelSolpeds(vista, `solpeds_${new Date().toLocaleDateString('en-CA')}.xlsx`, LOGO, MEJORA).catch(alert)}>
          <FileSpreadsheet size={14} />Excel{t ? ' (filtradas)' : ' (todas)'}
        </Button>
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N°, solicitante, código, equipo…" aria-label="Buscar SOLPED" className={`${IN} pl-8`} />
        </div>
      </div>
      {error ? <p className="text-xs text-red-600">Histórico: {error.message}</p>
        : isLoading ? <p className="text-xs text-slate-500">Cargando…</p>
        : !vista.length ? <p className="text-sm text-slate-500 py-4 text-center">{data.length ? 'Sin resultados' : 'Aún no hay SOLPED guardadas.'}</p>
        : (
          <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-lg">
            {vista.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm tabular-nums">
                <span className="font-mono font-semibold text-slate-900 w-16">N° {x.numero}</span>
                <span className="text-slate-500">{x.fecha ? fmt(x.fecha) : '—'}</span>
                <span className="text-slate-700">{x.cabecera?.solicitante || '—'}</span>
                <span className="text-slate-500 min-w-0 flex-1 truncate" title={x.filas.map((f) => f.descripcion).join(' · ')}>
                  {x.filas.length} ítem{x.filas.length === 1 ? '' : 's'} · {x.filas.map((f) => f.descripcion).join(' · ')}
                </span>
                {x.cabecera?.emitida === false && <span className="rounded-full bg-amber-50 text-amber-800 text-[11px] font-medium px-2 py-0.5">Borrador</span>}
                {x.cabecera?.emitida && <span className="rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium px-2 py-0.5">Emitida</span>}
                {x.filas.some((f) => f.atencion === 'URGENTE') && <span className="rounded-full bg-red-50 text-red-700 text-[11px] font-medium px-2 py-0.5">Urgente</span>}
                <span className="flex gap-1">
                  <Button variant="outline" size="sm" onClick={() => onEditar(x)}><PencilLine size={14} />Editar</Button>
                  <Button variant="outline" size="sm" onClick={() => duplicar(x)} title="Crear una SOLPED nueva con los mismos ítems"><Copy size={14} />Duplicar</Button>
                  <Button variant="outline" size="sm" onClick={() => abrirImpresion(x.cabecera, x.filas)}><Printer size={14} />Reimprimir</Button>
                  <Button variant="outline" size="sm" onClick={() => excelSolpeds([x], `solped_${x.numero}.xlsx`, LOGO, MEJORA).catch(alert)}><FileSpreadsheet size={14} />Excel</Button>
                  <button type="button" onClick={() => alBorrar(x)} disabled={borrar.isPending} title="Borrar SOLPED"
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 size={15} aria-label="Borrar SOLPED" /></button>
                </span>
              </div>
            ))}
          </div>
        )}
    </Modal>
  )
}
