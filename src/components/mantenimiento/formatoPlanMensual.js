import logoArc from '../../assets/logo-arc.png'
import { calcNextPM, intervaloPM, PM_HORAS, tocaEngrase, ENGRASE_DIAS } from '../../hooks/useMantenimiento'
import { RT_INTERVALO, MONOXIDO_INTERVALO, FRENOS_INTERVALO } from '../../hooks/useMonoxidoRT'

const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']
const COLOR = { PM1: '#00b050', PM2: '#ffc000', PM3: '#ff0000', PM4: '#7030a0', RT: '#00b0f0', CO: '#bfbfbf', FR: '#b4a7d6', EN: '#ffff00' }
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const num = (v) => (v == null ? '' : Number(v).toLocaleString('es-PE'))
const sumar = (iso, d) => { const t = new Date(iso + 'T12:00:00'); t.setDate(t.getDate() + d); return t.toLocaleDateString('sv') }
// Semana ISO 8601 del año (lunes a domingo)
const semanaISO = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); t.setUTCDate(d + 4 - (t.getUTCDay() || 7)); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7) }

const dia = (ts) => (ts ? new Date(ts).toLocaleDateString('sv') : null)

// Controles periódicos del mes: el último hecho (si cae en el mes) + los que tocan cada `intervalo` días desde `prox`.
// Uno atrasado se cuenta hoy (vencido). shortcut: solo conoce el último registro por equipo; si hubo dos en el mes, el primero no se marca.
function cadaMes(equipos, tipo, intervalo, hechaDe, ym, hoy, proxDe) {
  const out = []
  for (const e of equipos) {
    const hecha = hechaDe(e)
    if (hecha?.slice(0, 7) === ym) out.push({ equipo: e, tipo, fecha: hecha, estado: 'hecho' })
    let f = proxDe ? proxDe(e) : hecha && sumar(hecha, intervalo), estado = 'pendiente'
    if (!f) continue
    if (f < hoy) { f = hoy; estado = 'vencido' }
    for (; f.slice(0, 7) <= ym; f = sumar(f, intervalo), estado = 'pendiente')
      if (f.slice(0, 7) === ym) out.push({ equipo: e, tipo, fecha: f, estado })
  }
  return out
}

// Programa mensual imprimible (hoja horizontal): equipos x días, celdas marcadas con el PM del día.
// filas = salida de planMes(); equipos = los mismos que se pasaron a planMes (línea blanca y amarilla juntas).
// u = últimos registros por equipo: { rt, co, fr } (cada uno { [equipo_id]: { fecha } })
export function htmlPlanMensual(equipos, filas, ym, u = {}, hoy = new Date().toLocaleDateString('sv'), autoPrint = true) {
  const [y, m] = ym.split('-').map(Number)
  const dias = new Date(y, m, 0).getDate()
  // Semanas del año (ISO): [número, días del mes en esa semana]
  const semanas = []
  for (let d = 1; d <= dias; d++) {
    const w = semanaISO(y, m, d)
    if (semanas.at(-1)?.[0] !== w) semanas.push([w, 0])
    semanas.at(-1)[1]++
  }
  const eqs = [...equipos].sort((a, b) => (a.linea === 'amarilla') - (b.linea === 'amarilla') || (a.tipo ?? '').localeCompare(b.tipo ?? '') || a.codigo.localeCompare(b.codigo))
  const dow = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
  const ddmm = (iso) => (iso ? iso.slice(8) + '/' + iso.slice(5, 7) : '')
  const ult = (k) => (e) => dia(u[k]?.[e.id]?.fecha)
  // Misma grilla para los dos cuadros; cambian las marcas y las 2 columnas de la derecha
  const tabla = (marcas, grupo, h1, h2, c1, c2) => {
    const marca = {}
    for (const f of marcas) (marca[f.equipo.id + '|' + Number(f.fecha.slice(8))] ??= []).push(f)
    let tipoAnt = null, n = 0
    const cuerpo = eqs.map(e => {
      const grupo = `${e.linea === 'amarilla' ? 'LÍNEA AMARILLA' : 'LÍNEA BLANCA'} · ${(e.tipo || 'SIN TIPO').toUpperCase()}`
      const banda = grupo !== tipoAnt ? `<tr><td class="ti" colspan="${6 + dias}">${esc(grupo)}</td></tr>` : ''
      tipoAnt = grupo
      const celdas = Array.from({ length: dias }, (_, i) => {
        const fs = marca[e.id + '|' + (i + 1)]
        if (!fs) return '<td></td>'
        const bg = fs.length > 1 ? `linear-gradient(${fs.map((f, j) => `${COLOR[f.tipo]} ${j * 100 / fs.length}% ${(j + 1) * 100 / fs.length}%`).join(', ')})` : COLOR[fs[0].tipo]
        return `<td class="pm${fs.some(f => f.estado === 'vencido') ? ' venc' : ''}" style="background:${bg}">${fs.map(f => esc(f.tipo) + (f.estado === 'hecho' ? '<sup>✓</sup>' : '')).join('<br>')}</td>`
      }).join('')
      return `${banda}<tr><td class="c">${++n}</td><td class="c b">${esc(e.codigo)}</td><td class="c">${esc(e.serie)}</td><td class="c">${esc(e.placa || 'N/A')}</td><td class="c">${c1(e)}</td><td class="c">${c2(e)}</td>${celdas}</tr>`
    }).join('')
    return `<table>
  <colgroup><col style="width:16pt"><col style="width:42pt"><col style="width:84pt"><col style="width:40pt"><col style="width:38pt"><col style="width:38pt">${'<col>'.repeat(dias)}</colgroup>
  <tr><th colspan="4">EQUIPOS</th><th colspan="2">${grupo}</th>${semanas.map(([w, s]) => `<th class="sem" colspan="${s}">${s > 2 ? 'SEMANA ' : 'S'}${String(w).padStart(2, '0')}</th>`).join('')}</tr>
  <tr><th rowspan="2">#</th><th rowspan="2">COD. INTERNO</th><th rowspan="2">CHASIS</th><th rowspan="2">PLACA</th><th rowspan="2">${h1}</th><th rowspan="2">${h2}</th>${Array.from({ length: dias }, (_, i) => `<th>${dow[new Date(y, m - 1, i + 1).getDay()]}</th>`).join('')}</tr>
  <tr>${Array.from({ length: dias }, (_, i) => `<th>${i + 1}</th>`).join('')}</tr>
  ${cuerpo || `<tr><td colspan="${6 + dias}">Sin equipos</td></tr>`}
</table>`
  }
  const prog = (e) => num(e.horas_uso != null ? calcNextPM(e.horas_uso, e.ultima_hora_pm ?? null, 0, e.linea).nextHoras : null)
  const tablaPM = tabla(filas, 'HORÓMETROS', 'HOR. ÚLT. MANTO', 'HOR. PROG. MANTO', e => num(e.ultima_hora_pm), prog)
  const tablaCtl = tabla([
    ...cadaMes(eqs, 'CO', MONOXIDO_INTERVALO, ult('co'), ym, hoy),
    ...cadaMes(eqs, 'RT', RT_INTERVALO, ult('rt'), ym, hoy),
    ...cadaMes(eqs.filter(e => e.linea !== 'amarilla'), 'FR', FRENOS_INTERVALO, ult('fr'), ym, hoy), // línea amarilla no tiene programa de frenos
    ...eqs.flatMap(e => { // engrase proyectado escalonado (informativo)
      const toca = tocaEngrase(e, eqs)
      return Array.from({ length: dias }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`).filter(f => f >= hoy && toca(f)).map(fecha => ({ equipo: e, tipo: 'EN', fecha, estado: 'pendiente' }))
    }),
  ], 'ÚLTIMO REGISTRO', 'MONÓXIDO', 'FRENOS', e => ddmm(ult('co')(e)), e => e.linea === 'amarilla' ? 'N/A' : ddmm(ult('fr')(e)))
  const cab = `<div class="hd">
  <img src="${new URL(logoArc, window.location.href).href}">
  <h1>PROGRAMA DE MANTENIMIENTO PREVENTIVO - MENSUAL</h1>
  <div class="mes">${MESES[m - 1]} ${y}<br>LÍNEA BLANCA Y AMARILLA</div>
</div>`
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
td.pm { font-weight: bold; font-size: 5.5pt; padding: 0; line-height: 1 } td.pm sup { font-size: 5pt } td.venc { outline: 1.5px solid #000; outline-offset: -2px }
.pie { display: flex; gap: 14pt; margin-top: 10pt; align-items: flex-start }
.pie table { width: auto; margin: 0 } .pie td, .pie th { padding: 0 5pt; text-align: left }
.sw { width: 22pt; text-align: center !important; font-weight: bold }
.nota { font-size: 6.5pt; color: #333; margin-top: 4pt }
.hoja2 { break-before: page; margin-top: 24pt } @media print { .hoja2 { margin-top: 0 } }
h2 { margin: 6pt 0 0; font-size: 9pt; background: #00b050; color: #fff; padding: 3pt 6pt; border: 1px solid #000; border-bottom: 0 } h2 + table { margin-top: 0 }
</style></head><body${autoPrint ? ' onload="window.print()"' : ''}>
${cab}
${tablaPM}
<div class="pie">
  <table><tr><th colspan="2">CAMBIO DE ACEITE SEGÚN PM (blanca cada ${intervaloPM('blanca')} h · amarilla cada ${intervaloPM('amarilla')} h)</th></tr>
    <tr><td class="sw" style="background:${COLOR.PM1}">PM1</td><td>CAMBIO DE ACEITE MOTOR</td></tr>
    <tr><td class="sw" style="background:${COLOR.PM2}">PM2</td><td>CAMBIO DE ACEITE CAJA DE CAMBIOS</td></tr>
    <tr><td class="sw" style="background:${COLOR.PM3}">PM3</td><td>CAMBIO DE ACEITE CORONAS Y CUBOS</td></tr>
    <tr><td class="sw" style="background:${COLOR.PM4}">PM4</td><td>PREVENTIVO DE TODOS LOS SISTEMAS (SOLO LÍNEA AMARILLA)</td></tr></table>
  <table><tr><th colspan="2">TIEMPO DE DURACIÓN SEGÚN PM</th></tr>
    ${['PM1', 'PM2', 'PM3', 'PM4'].map(t => `<tr><td class="sw" style="background:${COLOR[t]}">${t}</td><td>${String(PM_HORAS[t]).replace('.', ',')} HORAS</td></tr>`).join('')}</table>
  <div class="nota">✓ = realizado · recuadro = vencido (se cuenta hoy)<br>Fechas por hacer estimadas desde el último horómetro: línea blanca 11 h/día, línea amarilla 8 h/día.</div>
</div>
<div class="hoja2">${cab}
<h2>MONÓXIDO, REVISIÓN TÉCNICA, PRUEBA DE FRENOS Y ENGRASE</h2>
${tablaCtl}
<div class="pie">
  <table><tr><th colspan="2">CONTROLES PERIÓDICOS</th></tr>
    <tr><td class="sw" style="background:${COLOR.CO}">CO</td><td>MONITOREO DE MONÓXIDO (cada ${MONOXIDO_INTERVALO} días)</td></tr>
    <tr><td class="sw" style="background:${COLOR.RT}">RT</td><td>REVISIÓN TÉCNICA (cada ${RT_INTERVALO} días)</td></tr>
    <tr><td class="sw" style="background:${COLOR.FR}">FR</td><td>PRUEBA DE FRENOS (cada ${FRENOS_INTERVALO} días, solo línea blanca)</td></tr>
    <tr><td class="sw" style="background:${COLOR.EN}">EN</td><td>ENGRASE PROYECTADO (línea blanca 1 vez por semana, línea amarilla cada ${ENGRASE_DIAS.amarilla} días; escalonado)</td></tr></table>
</div>
</div>
</body></html>`
}
