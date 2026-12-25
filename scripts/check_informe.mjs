// Prueba del informe técnico de RT (sin base de datos): node scripts/check_informe.mjs [salida.pdf]
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { jsPDF } from 'jspdf'
import { borradorInforme, pdfInformeTecnico, altoLista, ALTO_LISTA, MAX } from '../src/lib/informeTecnico.js'
import { fechaDeBytes, fechaDeNombre, fechaFoto } from '../src/lib/fechaFoto.js'

const eq = { codigo: 'ARC-027', tipo: 'volquete', placa: 'CBN-831', serie: 'CHASIS123', horas_uso: 10974 }
const ok = borradorInforme(eq, { fecha: '2026-12-01T17:00:00+00:00', resultado: 'aprobado', tecnico: 'Luis', observaciones: null }, 30)
assert.equal(ok.fecha, '2026-12-01')
assert.equal(ok.chasis, 'CHASIS123')
assert.equal(ok.tecnico, 'LUIS')
assert.match(ok.conclusiones, /apta y aprobó .* 01\/12\/2026/)
assert.match(ok.recomendaciones, /31\/12\/2026/)
assert.match(ok.zonas[0].comentario, /CBN-831/)
// Una RT observada o rechazada nunca puede salir como apta, y arrastra sus observaciones.
for (const resultado of ['observado', 'rechazado']) {
  const d = borradorInforme(eq, { fecha: '2026-12-01', resultado, observaciones: 'Faro roto\nFuga de aire' }, 30)
  assert.doesNotMatch(d.conclusiones, /apta/)
  assert.deepEqual(d.conclusiones.split('\n').slice(1), ['Faro roto', 'Fuga de aire'])
  assert.match(d.recomendaciones, /Levantar las observaciones/)
}
for (const tipo of ['volquete', 'tractor', 'Motoniveladora', 'Minicargador', 'camioneta', 'otro']) {
  const d = borradorInforme({ codigo: 'X', tipo }, { fecha: '2026-12-01', resultado: 'aprobado' }, 30)
  for (const z of d.zonas) assert.ok(z.comentario.length <= MAX.foto && !/[{}]|undefined/.test(z.comentario), z.comentario)
}
const foto = { bytes: new Uint8Array(readFileSync('src/assets/volcan-seguro.jpg')) }
const logos = { arc: new Uint8Array(readFileSync('src/assets/logo-arc.png')), marca: new Uint8Array(readFileSync('src/assets/logo-volvo.png')) }
const hojas = pdf => Buffer.from(pdf).toString('latin1').match(/\/Type \/Page\b/g).length
const fotos = ok.zonas.map(z => ({ ...foto, comentario: z.comentario }))
const pdf = pdfInformeTecnico(jsPDF, logos, { ...ok, principal: { ...foto, comentario: 'Unidad ARC-027 en taller, lista para la revisión técnica.' }, fotos, pruebas: [{ ...foto, comentario: 'Lectura de códigos. '.repeat(13) }] })
assert.equal(hojas(pdf), 1 + Math.ceil(fotos.length / 6) + 1 + 1)
assert.equal(hojas(pdfInformeTecnico(jsPDF, { arc: logos.arc }, { ...ok, fotos: [], pruebas: [] })), 2)
// Sin fotos salen solo portada y cierre, sin el título de la unidad; con foto principal, sí.
function SinComprimir(o) { return new jsPDF({ ...o, compress: false }) }
const texto = d => Buffer.from(pdfInformeTecnico(SinComprimir, { arc: logos.arc }, d)).toString('latin1')
const sinFotos = texto({ ...ok, fotos: [], pruebas: [] })
assert.ok(!sinFotos.includes('UNIDAD INVOLUCRADA') && !sinFotos.includes('PRUEBAS ELECTRONICAS'))
assert.ok(texto({ ...ok, principal: foto, fotos: [], pruebas: [] }).includes('UNIDAD INVOLUCRADA'))
// Cada línea de una lista es un punto: 1.- 2.- 3.- y A. B.
const listas = texto({ ...ok, conclusiones: 'uno\ndos\ntres', recomendaciones: 'x\ny', fotos: [], pruebas: [] })
for (const m of ['(1.-)', '(2.-)', '(3.-)', '(A.)', '(B.)', '(tres)']) assert.ok(listas.includes(m), m)
// Tope: el borrador entra de sobra; muchos puntos o uno larguísimo, no.
assert.ok(altoLista(ok.conclusiones.split('\n')) <= ALTO_LISTA)
assert.ok(altoLista(Array(18).fill('corto')) <= ALTO_LISTA)
assert.ok(altoLista(Array(19).fill('corto')) > ALTO_LISTA)
assert.ok(altoLista(['M'.repeat(1800)]) > ALTO_LISTA)
assert.ok(altoLista(['x'.repeat(3000)]) > ALTO_LISTA)
// Sello de fecha y hora: 12 h como la marca de agua; sin fecha no se dibuja nada.
for (const [fecha, sello] of [['2026-12-24T00:05', '24/12/2026 12:05 a.m.'], ['2026-12-24T12:05', '24/12/2026 12:05 p.m.'], ['2026-12-24T15:57', '24/12/2026 3:57 p.m.']]) {
  const d = { ...ok, principal: { ...foto, fecha }, fotos: [{ ...foto, comentario: '', fecha }], pruebas: [{ ...foto, comentario: '', fecha }] }
  assert.equal(texto(d).split(`(${sello})`).length - 1, 3, sello)
}
assert.doesNotMatch(texto({ ...ok, principal: foto, fotos: [{ ...foto, comentario: '', fecha: '' }], pruebas: [] }), /[ap]\.m\./)

// EXIF sintético: SOI + APP1 con IFD0 -> ExifIFD -> DateTimeOriginal.
function jpegExif(fecha, le) {
  const t = Buffer.alloc(64)
  const n16 = (v, o) => (le ? t.writeUInt16LE(v, o) : t.writeUInt16BE(v, o))
  const n32 = (v, o) => (le ? t.writeUInt32LE(v, o) : t.writeUInt32BE(v, o))
  const entrada = (o, tag, tipo, n, valor) => { n16(1, o); n16(tag, o + 2); n16(tipo, o + 4); n32(n, o + 6); n32(valor, o + 10) }
  t.write(le ? 'II' : 'MM', 0); n16(42, 2); n32(8, 4)
  entrada(8, 0x8769, 4, 1, 26)
  entrada(26, 0x9003, 2, 20, 44)
  t.write(fecha, 44)
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, t.length + 8]), Buffer.from('Exif\0\0'), t, Buffer.from([0xff, 0xd9])])
}
for (const le of [true, false]) {
  const j = jpegExif('2026:12:24 15:57:12', le)
  assert.equal(fechaDeBytes(j), '2026-12-24T15:57')
  // Cortado en cualquier punto o con un byte dañado: nunca lanza ni devuelve algo que no sea fecha.
  for (let n = 0; n < 75; n++) assert.equal(fechaDeBytes(j.subarray(0, n)), '', `corte ${n}`)
  for (let i = 0; i < j.length; i++) { const roto = Buffer.from(j); roto[i] = 0xff; assert.match(fechaDeBytes(roto), /^$|^\d{4}-\d\d-\d\dT\d\d:\d\d$/) }
  for (const mala of ['0000:00:00 00:00:00', '2026:02:30 10:00:00', '2026:12:24 24:00:00']) assert.equal(fechaDeBytes(jpegExif(mala, le)), '', mala)
}
assert.equal(fechaDeBytes(foto.bytes.subarray(0, 0)), '')
assert.equal(fechaDeBytes(Buffer.from('esto no es un jpeg')), '')
for (const n of ['20261224_155712.jpg', 'IMG_20261224_155712.jpg', '20261224_155712(0).jpg']) assert.equal(fechaDeNombre(n), '2026-12-24T15:57', n)
for (const n of ['IMG-20261224-WA0012.jpg', 'WhatsApp Image 2026-12-24 at 3.57.12 PM.jpeg', '20261324_155712.jpg', 'foto.jpg']) assert.equal(fechaDeNombre(n), '', n)
const archivo = (bytes, name) => Object.assign(new Blob([bytes]), { name, lastModified: Date.now() })
assert.equal(await fechaFoto(archivo(jpegExif('2026:12:23 08:01:00', true), '20261224_155712.jpg')), '2026-12-23T08:01')
assert.equal(await fechaFoto(archivo(foto.bytes.subarray(0, 4), 'IMG-20261224-WA0012.jpg')), '')
if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from(pdf))
console.log('OK informe técnico')
