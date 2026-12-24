import { useState } from 'react'
import { Printer } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import logoArc from '../../assets/logo-arc.png'
import logoVolcan from '../../assets/volcan-seguro.jpg'

const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
// La ventana de impresión es about:blank: las imágenes necesitan URL absoluta
const abs = (u) => new URL(u, window.location.href).href

// Solo para imprimir el formato: no están en la flota activa.
const EXTRAS = [
  { id: 'extra-007', codigo: 'ARC-007', tipo: 'Volquete', placa: 'BXR-915', anio: 2025 },
  { id: 'extra-018', codigo: 'ARC-018', tipo: 'Motoniveladora', anio: 2024 },
  { id: 'extra-032', codigo: 'ARC-032', tipo: 'Camioneta', placa: 'BYE-858', anio: 2025 },
]

// lista = uno o varios equipos; cada uno sale en su propia hoja
export function htmlMonoxido(lista, ym) {
  const [y, m] = ym.split('-').map(Number)
  const dias = new Date(y, m, 0).getDate()
  const campo = (k, v) => `<div class="f"><b>${k}</b><span>${esc(v)}</span></div>`
  const filas = Array.from({ length: dias }, (_, i) =>
    `<tr><td class="c">${i + 1}</td><td class="lu">SUPERF ZONA MONIT</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title> </title>
<style>
@page { size: letter portrait; margin: 0 }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact }
body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 8pt }
.hd { display: grid; grid-template-columns: 26% 1fr 18%; align-items: start }
.hd .arc img { width: 102pt; display: block }
.hd .arc div { font-weight: bold; font-size: 8pt; margin: 8pt 0 0 10pt }
.hd h1 { margin: 2pt 0 0; text-align: center; font: bold 13pt 'Century Gothic', 'Trebuchet MS', Arial, sans-serif; line-height: 1.1 }
.hd .vs { text-align: right } .hd .vs img { width: 48pt }
.cab { display: grid; grid-template-columns: 56% 44%; column-gap: 6pt; margin-top: 12pt }
.f { border-bottom: 1px solid #000; padding: 0 0 1pt; margin-bottom: 6pt; font-size: 7.5pt; min-height: 11pt }
.f b { margin-right: 8pt } .f span { font-weight: bold }
table { width: 100%; border-collapse: collapse; margin-top: 6pt; table-layout: fixed }
th { background: #0070c0; color: #fff; font-size: 7.5pt; font-weight: bold; border: 1px solid #000; height: 18pt; padding: 0 2pt }
td { border: 1px solid #000; height: 15.5pt; font-size: 6pt; padding: 0 3pt }
td.c { text-align: center; font-weight: bold } td.lu { font-weight: bold; font-family: 'Century Gothic', Arial, sans-serif; white-space: nowrap }
.lmp { color: #e00; font-weight: bold; font-size: 6.5pt; margin-top: 2pt }
.hoja { padding: 17mm 24mm 0; break-after: page } .hoja:last-child { break-after: auto }
.vb { width: 150pt; margin: 26pt auto 0; border-top: 1px solid #000; text-align: center; font-weight: bold; font-size: 7.5pt; padding-top: 3pt }
</style></head><body onload="window.print()">
${lista.map(e => `<div class="hoja">
<div class="hd">
  <div class="arc"><img src="${abs(logoArc)}"><div>ANDAYCHAGUA</div></div>
  <h1>CONTROL DE EMISION DE GASES<br>DE EQUIPOS DIESEL</h1>
  <div class="vs"><img src="${abs(logoVolcan)}"></div>
</div>
<div class="cab">
  <div>${campo('EQUIPO:', (e.tipo ?? '').toUpperCase())}${campo('PLACA:', e.placa || 'N/A')}${campo('AÑO DE FABRICACIÓN:', e.anio ?? '')}${campo('V° B° DE SSO:', '')}</div>
  <div>${campo('EMPRESA:', 'AMERICA RENT A CAR')}${campo('CODIGO:', e.codigo)}${campo('MES:', MESES[m - 1])}</div>
</div>
<table>
  <colgroup><col style="width:3.8%"><col style="width:14.1%"><col style="width:9.5%"><col style="width:9.4%"><col style="width:9.4%"><col style="width:24%"><col style="width:15.7%"><col style="width:14.1%"></colgroup>
  <tr><th>DIA</th><th>LUGAR</th><th>HORA</th><th>CO. 500<br>(PPM)</th><th>NO2. 100<br>(PPM)</th><th>MONITORISTA</th><th>OBSERVACION</th><th>FIRMA</th></tr>
  ${filas}
</table>
<div class="lmp">LMP: 500 PPM &nbsp;D.S. N° 024-2016-EM &nbsp;Art. 254 Inciso c)</div>
<div class="vb">V° B° ENCARGADO DE MONITOREO</div>
</div>`).join('')}
</body></html>`
}

// Formato oficial de control de gases (solo impresión; no guarda nada)
export function FormatoMonoxido({ open, onClose, equipos: flota }) {
  const equipos = [...flota, ...EXTRAS.filter(x => !flota.some(f => f.codigo === x.codigo))]
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
  const [sel, setSel] = useState(() => new Set())
  const [ym, setYm] = useState(() => { const d = new Date(); if (d.getDate() >= 20) d.setDate(32); return d.toLocaleDateString('sv').slice(0, 7) })
  const operativos = equipos.filter(x => x.estado === 'operativo')
  const lista = equipos.filter(x => sel.has(x.id))
  const marcar = (arr) => setSel(new Set(arr.map(x => x.id)))
  const toggle = (id) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const imprimir = () => {
    const w = window.open('', '_blank', 'width=900,height=1000')
    if (!w) { alert('El navegador bloqueó la ventana de impresión: permite ventanas emergentes para esta página.'); return }
    w.document.write(htmlMonoxido(lista, ym))
    w.document.close()
  }
  return (
    <Modal open={open} onClose={onClose} title="Formato de control de gases" size="sm">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-600">Equipos ({lista.length}/{equipos.length})</span>
          <button type="button" onClick={() => marcar(equipos)} className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-50">Todos</button>
          <button type="button" onClick={() => marcar(operativos)} className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-50">Operativos ({operativos.length})</button>
          <button type="button" onClick={() => marcar([])} className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-50">Ninguno</button>
        </div>
        <div className="max-h-64 overflow-y-auto rounded border border-slate-200 divide-y divide-slate-100">
          {equipos.map(x => (
            <label key={x.id} className="flex items-center gap-2 px-2 py-1.5 text-sm cursor-pointer hover:bg-slate-50">
              <input type="checkbox" checked={sel.has(x.id)} onChange={() => toggle(x.id)} className="h-4 w-4" />
              <span className="font-mono font-medium">{x.codigo}</span>
              <span className="text-xs text-slate-500 truncate">{x.tipo || ''}{x.placa ? ` · ${x.placa}` : ''}</span>
              {x.estado && x.estado !== 'operativo' && <span className="ml-auto text-[10px] text-slate-400">{x.estado}</span>}
            </label>
          ))}
        </div>
        <Input label="Mes" type="month" value={ym} onChange={ev => ev.target.value && setYm(ev.target.value)} />
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Cerrar</Button>
          <Button onClick={imprimir} disabled={!lista.length}><Printer size={14} /> Imprimir{lista.length > 1 ? ` ${lista.length} hojas` : ''}</Button>
        </div>
      </div>
    </Modal>
  )
}
