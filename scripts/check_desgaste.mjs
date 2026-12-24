// Verifica el simulado de cocada: node scripts/check_desgaste.mjs
import assert from 'node:assert/strict'
import { curva, horometroEn, mediana, simular, desgastePeriodo } from '../src/lib/desgaste.js'

const fila = (equipo_id, fecha, post, del = 20, horometro = null) => ({ equipo_id, fecha, horometro, created_at: fecha, ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`p${i + 1}e`, i < 2 ? del : post])) })
const vol = (id, x = {}) => ({ id, tipo: 'volquete', estado: 'operativo', horas_uso: 1400, fecha_horometro: '2026-12-21', ...x })
const pm = (equipo_id) => ({ equipo_id, fecha_cierre: '2026-12-01', horometro_cierre: 1000 }) // 20 h por día

assert.equal(mediana([1, 2, 3, 10]), 2.5)
// Horómetros mal tipeados (87174, 6406) no entran en la curva
const c = curva([['2026-12-01', 1000], ['2026-12-05', 87174], ['2026-12-08', 640], ['2026-12-11', 1200], ['2026-12-21', 1400]])
assert.deepEqual(c.map((x) => x[1]), [1000, 1200, 1400])
assert.equal(horometroEn(c, '2026-12-06'), 1100) // entre lecturas
assert.equal(horometroEn(c, '2026-12-23'), 1440) // sigue al ritmo del equipo

// 200 h bajan 4 mm = 0.02 mm/h; de la medición del 11 al 23 pasan 240 h → 30 − 4.8
const hist = [fila('a', '2026-12-01', 34), fila('a', '2026-12-11', 30)]
let r = simular(hist, [vol('a')], [pm('a')], '2026-12-23')
assert.equal(Math.round(r.filas.a.horas), 240)
assert.equal(r.filas.a.mm.p3e, 25.2)
assert.equal(r.filas.a.mm.p1e, 20) // sin desgaste en las medidas, no se inventa
// Parado: solo cuenta hasta el día que paró
r = simular(hist, [vol('a', { estado: 'inoperativo', inoperativo_desde: '2026-12-22T15:00:00Z' })], [pm('a')], '2026-12-31')
assert.equal(r.filas.a.hasta, '2026-12-22')
// Fuera de servicio no se simula
assert.equal(simular(hist, [vol('a', { estado: 'fuera_servicio' })], [pm('a')], '2026-12-23').filas.a, undefined)
// Cambio de llanta (12 → 34) no cuenta como desgaste negativo, y la llanta nueva usa el ritmo de la flota
r = simular([...hist, fila('b', '2026-12-01', 12), fila('b', '2026-12-11', 34)], [vol('a'), vol('b')], [pm('a'), pm('b')], '2026-12-23')
assert.equal(r.tasas.posterior.n, 8)
assert.equal(r.filas.b.mm.p3e, 29.2)
// Nunca baja de 0
assert.equal(simular([fila('a', '2026-12-01', 5), fila('a', '2026-12-11', 1)], [vol('a')], [pm('a')], '2026-12-23').filas.a.mm.p3e, 0)
// Una sola medición de motoniveladora: sin ritmo, no se simula
assert.equal(simular([fila('m', '2026-12-11', 14)], [vol('m', { tipo: 'Motoniveladora' })], [pm('m')], '2026-12-23').filas.m, undefined)
// Desgaste por fechas: 20 h/día × 0.02 mm/h = 0.4 mm/día; la semana son 140 h
const flota = ['a', 'b', 'c'], sube = { a: 30, b: 32, c: 26 } // en 200 h pierden 4, 2 y 8 mm
const base = simular(flota.flatMap((id) => [fila(id, '2026-12-01', 34), fila(id, '2026-12-11', sube[id])]), flota.map((id) => vol(id, { codigo: id })), flota.map(pm), '2026-12-23')
let p = desgastePeriodo(base, '2026-12-12', '2026-12-19').filter((f) => f.tipo === 'posterior')
assert.deepEqual(p.map((f) => [f.codigo, Math.round(f.horas), f.medido]), [['a', 140, null], ['b', 140, null], ['c', 140, null]]) // sin dos mediciones en esas fechas
assert.ok(Math.abs(p[0].mmh * p[0].horas - 2.8) < 1e-9)
p = desgastePeriodo(base, '2026-12-01', '2026-12-23').filter((f) => f.tipo === 'posterior')
assert.ok(Math.abs(p[2].medido - 0.04) < 1e-9)
assert.deepEqual(base.tasas.posterior.ideal, { equipo: 'b', mmh: 0.01 }) // el que menos gasta
assert.deepEqual(desgastePeriodo(base, '2026-12-19', '2026-12-19'), [])
console.log('check_desgaste OK')
