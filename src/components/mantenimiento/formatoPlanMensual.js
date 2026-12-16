import logoArc from '../../assets/logo-arc.png'
import { calcNextPM, PM_HORAS } from '../../hooks/useMantenimiento'

const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']
const COLOR = { PM1: '#00b050', PM2: '#ffc000', PM3: '#ff0000' }
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const num = (v) => (v == null ? '' : Number(v).toLocaleString('es-PE'))

// Programa mensual imprimible (hoja horizontal): equipos x días, celdas marcadas con el PM del día.
// filas = salida de planMes(); equipos = los mismos que se pasaron a planMes.
export function htmlPlanMensual(equipos, filas, ym, linea) {
  const [y, m] = ym.split('-').map(Number)
  const dias = new Date(y, m, 0).getDate()
  // Semanas de calendario (lunes a domingo), como en el formato
  const semanas = []
  for (let d = 1; d <= dias; d++) {
    if (d === 1 || new Date(y, m - 1, d).getDay() === 1) semanas.push(0)
    semanas[semanas.length - 1]++
  }
  const marca = {}
  for (const f of filas) (marca[f.equipo.id + '|' + Number(f.fecha.slice(8))] ??= []).push(f)
  const eqs = [...equipos].sort((a, b) => (a.tipo ?? '').localeCompare(b.tipo ?? '') || a.codigo.localeCompare(b.codigo))
  let tipoAnt = null, n = 0
  const cuerpo = eqs.map(e => {
    const banda = e.tipo !== tipoAnt ? `<tr><td class="ti" colspan="${6 + dias}">${esc((e.tipo || 'SIN TIPO').toUpperCase())}</td></tr>` : ''
    tipoAnt = e.tipo
    const prog = e.horas_uso != null ? calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, 0).nextHoras : null
    const celdas = Array.from({ length: dias }, (_, i) => {
      const fs = marca[e.id + '|' + (i + 1)]
      if (!fs) return '<td></td>'
      const f = fs[0]
      return `<td class="pm${f.estado === 'vencido' ? ' venc' : ''}" style="background:${COLOR[f.tipo] ?? '#ddd'}">${esc(f.tipo)}${f.estado === 'hecho' ? '<sup>✓</sup>' : ''}</td>`
    }).join('')
    return `${banda}<tr><td class="c">${++n}</td><td class="c b">${esc(e.codigo)}</td><td class="c">${esc(e.serie)}</td><td class="c">${esc(e.placa || 'N/A')}</td><td class="c">${num(e.ultima_hora_pm)}</td><td class="c">${num(prog)}</td>${celdas}</tr>`
  }).join('')
  const dow = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
  return `<!doctype html><html><head><meta charset="utf-8"><title> </title>
<style>
@page { size: letter landscape; margin: 0 }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact }
body { margin: 0; padding: 9mm 8mm; font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 7pt }
.hd { display: grid; grid-template-columns: 110pt 1fr 110pt; align-items: center; border: 1px solid #000; padding: 4pt }
.hd img { width: 90pt; display: block }
.hd h1 { margin: 0; text-align: center; font-size: 13pt }
.hd .mes { text-align: right; font-weight: bold; font-size: 9pt }
table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 6pt }
th, td { border: 1px solid #000; padding: 0 1pt; height: 13pt; text-align: center; overflow: hidden; white-space: nowrap }
th { background: #92d050; font-size: 6.5pt; white-space: normal; line-height: 1.05 }
th.sem { background: #00b050; color: #fff }
td { font-size: 6.5pt } td.b { font-weight: bold }
td.ti { background: #c6e0b4; font-weight: bold; text-align: left; padding-left: 4pt }
td.pm { font-weight: bold; font-size: 5.5pt; padding: 0 } td.pm sup { font-size: 5pt } td.venc { outline: 1.5px solid #000; outline-offset: -2px }
.pie { display: flex; gap: 14pt; margin-top: 10pt; align-items: flex-start }
.pie table { width: auto; margin: 0 } .pie td, .pie th { padding: 0 5pt; text-align: left }
.sw { width: 22pt; text-align: center !important; font-weight: bold }
.nota { font-size: 6.5pt; color: #333; margin-top: 4pt }
</style></head><body onload="window.print()">
<div class="hd">
  <img src="${new URL(logoArc, window.location.href).href}">
  <h1>PROGRAMA DE MANTENIMIENTO PREVENTIVO - MENSUAL</h1>
  <div class="mes">${MESES[m - 1]} ${y}<br>LÍNEA ${linea === 'amarilla' ? 'AMARILLA' : 'BLANCA'}</div>
</div>
<table>
  <colgroup><col style="width:16pt"><col style="width:42pt"><col style="width:84pt"><col style="width:40pt"><col style="width:38pt"><col style="width:38pt">${'<col>'.repeat(dias)}</colgroup>
  <tr><th colspan="4">EQUIPOS</th><th colspan="2">HORÓMETROS</th>${semanas.map((s, i) => `<th class="sem" colspan="${s}">SEMANA ${String(i + 1).padStart(2, '0')}</th>`).join('')}</tr>
  <tr><th rowspan="2">#</th><th rowspan="2">COD. INTERNO</th><th rowspan="2">CHASIS</th><th rowspan="2">PLACA</th><th rowspan="2">HOR. ÚLT. MANTO</th><th rowspan="2">HOR. PROG. MANTO</th>${Array.from({ length: dias }, (_, i) => `<th>${dow[new Date(y, m - 1, i + 1).getDay()]}</th>`).join('')}</tr>
  <tr>${Array.from({ length: dias }, (_, i) => `<th>${i + 1}</th>`).join('')}</tr>
  ${cuerpo || `<tr><td colspan="${6 + dias}">Sin equipos</td></tr>`}
</table>
<div class="pie">
  <table><tr><th colspan="2">CAMBIO DE ACEITE SEGÚN PM (cada 300 h)</th></tr>
    <tr><td class="sw" style="background:${COLOR.PM1}">PM1</td><td>CAMBIO DE ACEITE MOTOR</td></tr>
    <tr><td class="sw" style="background:${COLOR.PM2}">PM2</td><td>CAMBIO DE ACEITE CAJA DE CAMBIOS</td></tr>
    <tr><td class="sw" style="background:${COLOR.PM3}">PM3</td><td>CAMBIO DE ACEITE CORONAS Y CUBOS</td></tr></table>
  <table><tr><th colspan="2">TIEMPO DE DURACIÓN SEGÚN PM</th></tr>
    ${['PM1', 'PM2', 'PM3'].map(t => `<tr><td class="sw" style="background:${COLOR[t]}">${t}</td><td>${String(PM_HORAS[t]).replace('.', ',')} HORAS</td></tr>`).join('')}</table>
  <div class="nota">✓ = PM realizado · recuadro = PM vencido (se cuenta hoy)<br>Fechas por hacer estimadas a 11 h/día desde el último horómetro.</div>
</div>
</body></html>`
}
