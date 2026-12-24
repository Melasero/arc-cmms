// Prueba del informe técnico de RT (sin base de datos): node scripts/check_informe.mjs [salida.pdf]
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { jsPDF } from 'jspdf'
import { borradorInforme, pdfInformeTecnico, altoLista, ALTO_LISTA, MAX } from '../src/lib/informeTecnico.js'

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
const logos = { arc: new Uint8Array(readFileSync('src/assets/logo-arc.png')), volvo: new Uint8Array(readFileSync('src/assets/logo-volvo.png')) }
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
if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from(pdf))
console.log('OK informe técnico')
