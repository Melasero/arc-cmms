// Verifica la cuenta y el pronóstico de llantas: node scripts/check_llantas.mjs
import assert from 'node:assert/strict'
import { simular } from '../src/lib/desgaste.js'
import { cuentaLlantas, gastoLlanta, horasFlota, proyectarLlantas } from '../src/lib/pedirLlantas.js'

const HOY = '2026-12-24'
// Cuenta: solo cuando la resta tiene sentido
assert.deepEqual(cuentaLlantas([{ llego: 32 }], 16), { llego: 32, quedan: 16, instaladas: 16 })
assert.equal(cuentaLlantas([{ llego: 0 }], 0), null)
assert.equal(cuentaLlantas([{ llego: 8 }], 12), null)
assert.equal(cuentaLlantas([{ llego: 8 }], undefined), null)

const fila = (equipo_id, fecha, post, del = 20, x = {}) => ({ equipo_id, fecha, created_at: fecha, ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`p${i + 1}e`, i < 2 ? del : post])), ...x })
const vol = (id, x = {}) => ({ id, codigo: id, tipo: 'volquete', estado: 'operativo', horas_uso: 1230, fecha_horometro: HOY, ...x })
const pm = (equipo_id) => ({ equipo_id, fecha_cierre: '2026-12-01', horometro_cierre: 1000 }) // 10 h por día
// medidos hoy: a 10 mm, b 12, c 14; d está bien pero tiene una llanta suelta gastada
const eqs = ['a', 'b', 'c', 'd'].map((x) => vol(x)), ots = eqs.map((e) => pm(e.id))
const sim = simular([...[['a', 10], ['b', 12], ['c', 14]].flatMap(([id, mm]) => [fila(id, '2026-12-01', mm + 2.3), fila(id, HOY, mm)]), fila('d', HOY, 30, 20, { p5e: 9 })], eqs, ots, HOY)
const sin = { estado: 'sin', solpeds: [] }, base = { sim, hDia: () => 10, mmh: 0.02, n: 88, tipo: 'posterior', hoy: HOY, pedido: sin }

// 0.02 mm/h × 10 h/día: 1 mm cada 5 días → a en 10 días, b en 20, c en 30, d en 110
let p = proyectarLlantas({ ...base, stock: 8 })
assert.deepEqual(p.equipos.map((x) => [x.codigo, x.fecha, x.faltan]), [['a', '2027-01-03', 0], ['b', '2027-01-13', 8], ['c', '2027-01-23', 8], ['d', '2027-04-13', 8]])
assert.deepEqual(p.pedir, { cantidad: 8, codigos: ['b'], cambio: '2027-01-13', antes: '2026-12-27', ya: false }) // justo a tiempo: c va después
assert.equal(p.luego, '2027-01-23')
assert.equal(p.mes, 7) // 4 equipos × 10 h × 30.4 × 0.02 × 8 llantas / 26.5 mm
assert.deepEqual(p.sueltas, [{ codigo: 'd', pos: 5, mm: 9 }]) // una sola llanta gastada no pide el juego
// Medio juego en almacén: se pide solo lo que falta. Ya tarde: pedir ya
p = proyectarLlantas({ ...base, stock: 5 })
assert.deepEqual([p.pedir.cantidad, p.pedir.ya, p.equipos[0].faltan], [3, true, 3])
// Lo pendiente de SOLPED cubre después del almacén
p = proyectarLlantas({ ...base, stock: 8, pedido: { estado: 'pedido', solpeds: [{ numero: 400, pedido: 16, llego: 0 }] } })
assert.deepEqual(p.equipos.slice(0, 3).map((x) => x.de), [['almacén'], [400], [400]])
assert.deepEqual(p.pedir.codigos, ['d'])
// Todo cubierto: nada que pedir. Sin datos suficientes: no se inventa fecha
assert.equal(proyectarLlantas({ ...base, stock: 40 }).pedir, null)
assert.equal(proyectarLlantas({ ...base, stock: 8, n: 6 }), null)
assert.equal(proyectarLlantas({ ...base, stock: 8, mmh: 0 }), null)

// Gasto: 4 volquetes × 230 h = 920 h; 32 posteriores usadas × 26.5 mm / (920 × 8)
assert.equal(horasFlota(ots, [...eqs, vol('m', { tipo: 'motoniveladora' })], '2026-01-01'), 920)
const solpeds = [{ fecha: '2026-06-01', items: [{ descripcion: 'LLANTAS POSTERIORES', cantidad: 48, recibido: 48, estado: 'completo' }, { descripcion: 'LLANTAS POSTERIORES', cantidad: 8, recibido: 0, estado: 'anulado' }] }]
const g = gastoLlanta({ ts: sim.ts, solpeds, stock: 16, horas: 920, tipo: 'posterior', desde: '2026-01-01' })
assert.equal(g.compras.toFixed(4), '0.1152')
assert.equal(g.medido.toFixed(4), '0.0100')
assert.equal(g.mmh, g.compras) // manda el que gasta más
console.log('llantas OK')
