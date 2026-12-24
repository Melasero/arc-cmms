// Prueba de la pestaña Pedidos (sin base de datos): node scripts/check_pedidos.mjs
import assert from 'node:assert/strict'
import { areaDe, areasPorCodigo, consolidar, enCamino, esLlanta, lineasDe, llantasEnCamino } from '../src/lib/pedidos.js'

const lin = lineasDe([{ codigo: 'ARC-012', linea: 'blanca' }, { codigo: 'ARC-019', linea: 'amarilla' }])
const cat = (categoria, descripcion) => areaDe({ categoria, descripcion }, lin)
for (const [c, a] of [['REPUESTO VOVLO', 'volquetes'], ['ARC-12', 'volquetes'], ['ARC-019', 'amarilla'], ['EPP´S', 'epp'], ['UNIFORME', 'epp'],
  ['MANTENIMIENTO PROGRAMADO LINEA AMARILLA', 'pm'], ['HERRAMIENTA PARA LLANTERIA', 'llanteria'], ['HERRAMIENTAS MANUALES', 'herramientas'],
  ['ZONA DE LIQUIDOS, GRASAS Y ACEITES', 'lubricantes'], ['CONSUMIBLES DE ALTA ROTACION', 'consumibles'], ['BIENESTAR SOCIAL', 'admin'], ['REPUESTOS CAMIONETA', 'camionetas']]) assert.equal(cat(c), a, c)
for (const [t, a] of [['Gata hidroneumatica', 'herramientas'], ['Conos en mal estado', 'seguridad'], ['4 JUEGOS DE NEUMATICOS DELANTEROS', 'llanteria'],
  ['Falta cable automotriz numero 16', 'consumibles'], ['SENSOR DE NIVEL DE ACEITE', 'otros'], ['CLAXON NEUMATICO', 'otros']]) assert.equal(cat('', t), a, t)

// PM 2 + backlog 1 + consumo 45 d de 5, mínimo 2, stock 3, en camino 1 → max(3, 5) + 2 − 3 − 1 = 3, una sola fila
const HOY = '2026-12-23'
const st = { A1: { cod: 'A1', codigo: 'A1', descripcion: 'FILTRO', stock: 3, minimo: 2 }, B2: { cod: 'B2', codigo: 'B2', stock: 0, minimo: 0 }, C3: { cod: 'C3', codigo: 'C3', stock: 1, minimo: 1 } }
const pen = { stockDe: (c) => st[c], pend: new Map([['A1', [{ numero: '9', fecha: '2026-12-01', falta: 1 }, { numero: '4', fecha: '2026-03-01', falta: 40 }]]]) }
const [f, ...resto] = consolidar([
  { id: 1, origen: 'PM', codigo: 'A1', n: 2, area: 'pm', eq: 'ARC-012', urgente: true }, { id: 2, origen: 'BACKLOG', codigo: 'A1', n: 1, area: 'volquetes', eq: 'ARC-019' },
  { id: 3, origen: 'ALMACEN', codigo: 'A1', n: 5, area: 'consumibles' }, { id: 4, origen: 'BACKLOG', codigo: 'A1', n: 50, porAprobar: true, eq: 'ARC-001', area: 'volquetes' }], pen, HOY)
assert.equal(resto.length, 0)
assert.deepEqual(f.viejas.map((v) => v.numero), ['4']) // pedida hace más de 60 días: avisa, no descuenta
assert.deepEqual([f.falta, f.area, f.urgente, f.eqs, f.soloAprobar], [3, 'pm', true, ['ARC-012', 'ARC-019'], false])
const [b] = consolidar([{ id: 1, origen: 'BACKLOG', codigo: 'B2', n: 2, porAprobar: true, eq: 'ARC-001', area: 'volquetes' }], pen, HOY)
assert.deepEqual([b.falta, b.soloAprobar, b.eqs], [2, true, ['ARC-001']])
assert.equal(consolidar([{ id: 1, origen: 'ALMACEN', codigo: 'C3', n: 0, area: 'otros' }], pen, HOY).length, 0) // stock = mínimo: nada que pedir
assert.equal(consolidar([{ id: 1, origen: 'TALLER', desc: 'GATA', n: 1 }, { id: 2, origen: 'TALLER', desc: 'TECLE', n: 1 }], pen, HOY).length, 2) // sin código no se juntan
assert.equal(consolidar([{ id: 1, origen: 'LLANTAS', desc: 'LLANTA', n: 8, ps: [{ numero: '365', fecha: '2026-12-12', falta: 32 }] }], pen, HOY).length, 0)

const it = (x) => ({ cantidad: 2, recibido: 0, estado: 'pendiente', ...x })
const cam = enCamino([
  { key: 'a', numero: '365', fecha: '2026-12-12', items: [it({ descripcion: 'LLANTAS POSTERIORES 12R20', categoria: 'LLANTERIA', cantidad: 8 }), it({ recibido: 2, estado: 'completo' }), it({ estado: 'anulado' })] },
  { key: 'b', numero: '5', fecha: '2026-01-01', cerrada: true, items: [it({})] }], lin, HOY)
assert.deepEqual([cam.length, cam[0].dias, cam[0].tramo, cam[0].total, cam[0].items.length, cam[0].items[0].area], [1, 11, 0, 2, 1, 'llanteria'])
assert.equal(llantasEnCamino(cam, 'posterior')[0].falta, 8)
assert.equal(llantasEnCamino(cam, 'delantero').length, 0)
assert.deepEqual(['posterior', 'motoniveladora', 'minicargador'].map((t) => esLlanta('LLANTA POSTERIOR MINICARGADOR 12X16.5', t)), [false, false, true])
assert.ok(esLlanta('LLANTA 14.00-24 - MOTONIVELADORA', 'motoniveladora'))
assert.equal(areasPorCodigo([{ fecha: '2026-01', items: [{ cod: 'Z', categoria: 'EPP' }] }, { fecha: '2026-05', items: [{ cod: 'Z', categoria: 'CONSUMIBLE' }] }], (c) => c, lin).get('Z'), 'consumibles')
console.log('OK check_pedidos')
{ // código repetido en la descripción y textos del taller
  const [r] = consolidar([{ id: 1, origen: 'BACKLOG', codigo: 'KNORR22223805', desc: '22223805 FILTRO', n: 1, area: 'volquetes', nota: '' }], { stockDe: (c) => ({ cod: c, codigo: c, stock: 0 }), pend: new Map() }, '2026-12-23')
  if (r.desc !== 'FILTRO') throw new Error('desc ' + r.desc)
  for (const [d, a] of [['PINES DE TOLVA (FAMECA)', 'volquetes'], ['PLANCHA DE ACERO ESTRUCTURAL 1/2', 'consumibles'], ['LIMA CIRCULAR JUEGO', 'herramientas'], ['SENSOR NIVEL BOLSA AIRE FH12/FM12', 'volquetes']]) if (areaDe({ descripcion: d }) !== a) throw new Error(d)
  console.log('OK check_pedidos (textos)')
}
