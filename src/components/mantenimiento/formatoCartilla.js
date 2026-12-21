import { cartillaDe } from '../../data/cartillasPM'
import logoArc from '../../assets/logo-arc.png'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmt = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es-PE') : '')
const CSS = `body{font-family:Arial,sans-serif;font-size:11px;margin:16px;color:#111}h1{font-size:15px;margin:0 0 4px}
table{border-collapse:collapse;width:100%;margin:6px 0 12px}th,td{border:1px solid #555;padding:3px 5px;text-align:left;vertical-align:top}
th{background:#d9e1f2}.n{text-align:right;white-space:nowrap}.chk{width:34px}h2{font-size:12px;background:#eee;padding:3px 5px;margin:10px 0 0;border:1px solid #555}
.meta td{border:none;padding:2px 8px 2px 0}
.hd{display:grid;grid-template-columns:120px 1fr 120px;align-items:center;border:1px solid #555;padding:6px;margin-bottom:8px}.hd img{width:105px;display:block}.hd h1{text-align:center;margin:0}.hd div{text-align:right;font-size:10px}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@media print{h2{break-after:avoid}tr{break-inside:avoid}}`

// Cabecera oficial con logo ARC (URL absoluta: la ventana de impresión es about:blank)
const cab = (titulo) => `<div class="hd"><img src="${new URL(logoArc, window.location.href).href}"><h1>${titulo}</h1><div>Departamento de Mantenimiento<br>Andaychagua</div></div>`

export function abrirHtml(html) {
  const w = window.open('', '_blank')
  if (!w) return alert('Permite ventanas emergentes para imprimir.')
  w.document.write(html); w.document.close()
}

// Cartilla PM (repuestos + tareas) de un equipo para imprimir y llenar a mano
export function htmlCartilla(equipo, tipo, { pmNum, horometro, fecha } = {}) {
  const c = cartillaDe(equipo, tipo)
  if (!c) return null
  const rep = c.repuestos.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.c)}</td><td>${esc(r.d)}</td><td>${esc(r.u)}</td><td class="n">${r.n}</td><td class="chk"></td></tr>`).join('')
  const tar = c.tareas.map(s => `<h2>${esc(s.s)}</h2><table><tr><th style="width:24px">#</th><th>Tarea</th><th class="chk">V°B°</th></tr>${
    s.i.map((t, i) => `<tr><td>${i + 1}</td><td>${esc(t)}</td><td></td></tr>`).join('')}</table>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Cartilla ${esc(tipo)} ${esc(equipo.codigo)}</title><style>${CSS}</style></head>
<body onload="window.print()">${cab(`CARTILLA DE MANTENIMIENTO PREVENTIVO — ${esc(tipo)}`)}
<table class="meta"><tr><td><b>Equipo:</b> ${esc(equipo.codigo)} ${esc(equipo.nombre)}</td><td><b>PM #:</b> ${esc(pmNum ?? '')}</td>
<td><b>Horómetro:</b> ${esc(horometro ?? '')}</td><td><b>Fecha:</b> ${esc(fmt(fecha))}</td></tr>
<tr><td><b>Responsable:</b> ______________________</td><td colspan="3"><b>Hora inicio:</b> ________ <b>Hora fin:</b> ________</td></tr></table>
<h2>REPUESTOS Y LUBRICANTES</h2><table><tr><th style="width:24px">#</th><th>Código</th><th>Descripción</th><th>Und</th><th class="n">Cant.</th><th class="chk">✔</th></tr>${rep}</table>
${tar}<p style="margin-top:30px">Observaciones: ____________________________________________________________________________</p>
<p style="margin-top:40px">______________________ &nbsp; &nbsp; &nbsp; ______________________<br>Mecánico responsable &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; Supervisor</p></body></html>`
}

// Suma los repuestos de las cartillas de los PM proyectados. pms = filas de planMes() aún no hechas.
export function sumarRepuestos(pms) {
  const tot = new Map(), sinCartilla = new Set()
  for (const p of pms) {
    const c = cartillaDe(p.equipo, p.tipo)
    if (!c) { sinCartilla.add(p.equipo.codigo); continue }
    for (const r of c.repuestos) {
      const k = (r.c || r.d) + '|' + r.u
      const t = tot.get(k) || { c: r.c, d: r.d, u: r.u, n: 0, para: [], por: [] }
      t.n = Math.round((t.n + r.n) * 10) / 10
      t.para.push(`${p.equipo.codigo} ${p.tipo}`)
      t.por.push({ eq: p.equipo.codigo, tipo: p.tipo, n: r.n })
      tot.set(k, t)
    }
  }
  const filas = [...tot.values()].sort((a, b) => (a.u === 'GAL') - (b.u === 'GAL') || (a.c || 'zz').localeCompare(b.c || 'zz'))
  return { filas, sinCartilla: [...sinCartilla] }
}

// stock (opcional): Map código sin guiones → stock en almacén; agrega columnas Stock y Solicitar
export const claveStock = (c) => (c || '').replace(/[-\s]/g, '').toUpperCase()
export function htmlRepuestos(pms, desde, hasta, stock) {
  const { filas, sinCartilla } = sumarRepuestos(pms)
  const lista = pms.map(p => `<tr><td>${fmt(p.fecha)}</td><td>${esc(p.equipo.codigo)}</td><td>${esc(p.tipo)}</td><td>${p.estado === 'vencido' ? 'Vencido' : 'Programado'}</td></tr>`).join('')
  const st = (r) => (r.c && stock?.get(claveStock(r.c))) || 0
  const extra = (r) => stock ? `<td class="n">${st(r)}</td><td class="n"><b>${Math.max(0, Math.round((r.n - st(r)) * 10) / 10)}</b></td>` : ''
  const rows = filas.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.c)}</td><td>${esc(r.d)}</td><td>${esc(r.u)}</td><td class="n"><b>${r.n}</b></td>${extra(r)}<td>${esc(r.para.join(', '))}</td></tr>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Repuestos PM ${esc(desde)} a ${esc(hasta)}</title><style>${CSS}</style></head>
<body onload="window.print()">${cab(`REPUESTOS PARA PM PROYECTADOS — del ${fmt(desde)} al ${fmt(hasta)}`)}
<h2>RESUMEN A PEDIR</h2><table><tr><th>#</th><th>Código</th><th>Descripción</th><th>Und</th><th class="n">Cantidad</th>${stock ? '<th class="n">Stock almacén</th><th class="n">Solicitar</th>' : ''}<th>Para</th></tr>${rows}</table>
${sinCartilla.length ? `<p><b>Sin cartilla (no incluidos):</b> ${esc(sinCartilla.join(', '))}</p>` : ''}
<h2>PM INCLUIDOS (${pms.length})</h2><table><tr><th>Fecha</th><th>Equipo</th><th>PM</th><th>Estado</th></tr>${lista}</table></body></html>`
}
