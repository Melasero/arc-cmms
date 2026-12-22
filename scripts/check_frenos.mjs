// Prueba del formato semanal de frenos (sin base de datos): node scripts/check_frenos.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { jsPDF } from 'jspdf'
import { llenarFormatoFrenos, setCell, serialFecha, serialHora, cocadaDe, pdfFormatoFrenos, fechaCorta, horaLarga } from '../src/lib/formatoFrenos.js'

assert.equal(serialFecha('2026-12-01'), 46357)
assert.equal(serialHora('07:00'), 7 / 24)
assert.deepEqual(cocadaDe({ p1e: 13, p1i: 12, p2e: 9 }).slice(0, 3), [12, 9, null])
assert.equal(setCell('<c r="A1" s="3" t="s"><v>5</v></c><c r="A10" s="4"/>', 'A1', 'x'),
  '<c r="A1" s="3" t="inlineStr"><is><t>x</t></is></c><c r="A10" s="4"/>')

const tpl = new Uint8Array(readFileSync('public/plantillas/frenos_semanal.xlsx'))
const logo = unzipSync(tpl)['xl/media/image1.jpeg'] // cualquier JPEG sirve de foto
const datos = {
  codigo: 'ARC-027', placa: 'ABC-123', horometro: 10862, fecha: '2026-12-21', horaIni: '07:00', horaFin: '08:30',
  cocada: [23, 23, 13, 14, 13, 13, 12, 13, 14, 13], zapatas: [11, 10, 12, 12, 11, 10], operativo: false,
  fotos: { rId4: { bytes: logo, w: 400, h: 100 } },
}
const out = llenarFormatoFrenos(tpl, datos)
const f = unzipSync(out)
const s1 = strFromU8(f['xl/worksheets/sheet1.xml']), s2 = strFromU8(f['xl/worksheets/sheet2.xml'])
assert.match(s1, /<c r="C5" s="165" t="inlineStr"><is><t>ARC-027<\/t>/)
assert.match(s1, /<c r="N6" s="97"><v>46377<\/v>/)
assert.match(s1, /<c r="N7" s="97"><f>N6\+7<\/f><v>46384<\/v>/)
assert.match(s1, /<c r="Q41" s="116"\/>/)
assert.match(s1, /<c r="Q42" s="116" t="inlineStr"><is><t>X<\/t>/)
assert.match(s2, /<c r="I31" s="37"><v>23<\/v>/)
assert.match(s2, /<c r="N8" s="97"><v>46377<\/v>/)
assert.match(s2, /<c r="C9" s="89" t="inlineStr"><is><t>ABC-123<\/t>/)
assert.match(s2, /<c r="N7" s="86" t="inlineStr"><is><t>10862<\/t>/)
assert.match(s2, /<c r="C11" s="81" t="inlineStr"><is><t>1.5 HRS<\/t>/)
assert.ok(f['xl/media/foto_rId4.jpeg'])
assert.match(strFromU8(f['xl/drawings/_rels/drawing1.xml.rels']), /Id="rId4"[^>]*Target="\.\.\/media\/foto_rId4\.jpeg"/)
mkdirSync('test-results', { recursive: true })
writeFileSync('test-results/frenos_prueba.xlsx', out)
assert.equal(fechaCorta('2026-12-28', 7), '4-ene-27')
assert.equal(horaLarga('07:00'), '07:00:00 a. m.')
assert.equal(horaLarga('13:30'), '01:30:00 p. m.')
const fondos = ['frenos_p1.jpg', 'frenos_p2.jpg'].map(f => new Uint8Array(readFileSync(`public/plantillas/${f}`)))
const pdf = new Uint8Array(pdfFormatoFrenos(jsPDF, fondos, [datos, { ...datos, codigo: 'ARC-028', fotos: {} }]))
const txt = Buffer.from(pdf).toString('latin1')
assert.equal(txt.match(/\/Type \/Page\b/g).length, 4) // 2 hojas por equipo
assert.equal(txt.match(/\/Subtype \/Image/g).length, 3) // 2 fondos reutilizados + 1 foto
writeFileSync('test-results/frenos_prueba.pdf', pdf)
console.log('OK formato frenos → test-results/frenos_prueba.xlsx y .pdf')
