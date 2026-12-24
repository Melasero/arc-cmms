// Prueba de la pestaña Pedidos (sin base de datos): node scripts/check_pedidos.mjs
import assert from 'node:assert/strict'
import { areaDe, areasPorCodigo, completarFilas, consolidar, enCamino, esLlanta, lineasDe, llantasEnCamino, pedidoLlanta, pendCon, preparacionPM } from '../src/lib/pedidos.js'
import { tipoLlanta } from '../src/lib/repuestos.js'
import { asignar, lineasGuia } from '../src/lib/contraste.js'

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
// con el código delante también es llanta; las cámaras, orings y cachetes no
for (const [d, t] of [['LLVOD12X20 - LLANTA DELANTERA C/CAMARA 12X20', 'delantero'], ['LLMO140024 - LLANTA 14.00-24 - MOTONIVELADORA', 'motoniveladora'], ['LLANTAS MOTONIVELADOA  14.00-24', 'motoniveladora'],
  ['LLANTA 12.00-20PR BKT POWER TRAX HD T. OTR/INDUSTRIAL POS (TRACCION MINERA)', 'posterior'], ['CAMARA DE LLANTA 12 X 20'], ['224TG ORING DE LLANTA 14X24'], ['CACHETES DE NEUMATICOS'], ['LLANTA MICHELIN']]) assert.equal(tipoLlanta(d), t, d)
{ // la guía nombra distinto a la posterior: igual atiende la SOLPED, y no atiende la de delanteras
  const g = lineasGuia([{ guia: 'T001-7296', fecha: '2026-12-16', archivo: 'T001-7296 ENVIO SOLPED 365.pdf', items: [{ codigo_norm: 'LLBK12', descripcion: 'LLANTA 12.00-20PR BKT POS (TRACCION MINERA)', cantidad: 12 }, { codigo_norm: 'LLVOP12X20', descripcion: 'LLANTA POSTERIOR C/CAMARA Y PONCHO 12X20', cantidad: 4 }] }])
  const s = asignar([{ key: 'a', numero: '365', fecha: '2026-12-12', items: [{ descripcion: 'LLANTAS POSTERIORES 12RX20', cantidad: 8, equipo: 'ARC-12' }, { descripcion: 'LLANTAS POSTERIORES 12RX20', cantidad: 8, equipo: 'ARC-26' }] },
    { key: 'b', numero: '370', fecha: '2026-12-14', items: [{ descripcion: 'LLVOD12X20 - LLANTA DELANTERA C/CAMARA 12X20', cantidad: 2, equipo: 'ARC-001' }] },
    { key: 'd', numero: '11', fecha: '2026-01-09', items: [{ descripcion: 'LLANTAS POSTERIOR', cantidad: 8 }] }, // más antigua, pero la guía es de la 365
    { key: 'c', numero: '200', fecha: '2026-08-01', items: [{ descripcion: 'LLANTA MINICARGADOR', cantidad: 4 }] }], g)
  const [p, d, m] = ['posterior', 'delantero', 'minicargador'].map((t) => pedidoLlanta(s, t, HOY))
  assert.deepEqual([p.estado, p.solpeds[0].llego, p.solpeds[0].pedido, p.solpeds[0].equipos, p.solpeds[0].guias], ['llego', 16, 16, [12, 26], ['T001-7296']])
  assert.deepEqual([d.estado, d.solpeds[0].llego, d.solpeds[0].pedido, d.solpeds[0].dias], ['pedido', 0, 2, 9])
  assert.equal(m.estado, 'sin') // pedida hace más de 60 días
}
{ // el PM más cercano toma primero el stock y la SOLPED; una SOLPED de más de 60 días no cuenta como pedido
  const stock = { F1: 3, F2: 0, F3: 0 }
  const pen = { stockDe: (c) => ({ cod: c, codigo: c, stock: stock[c] }), pend: new Map([['F2', [{ numero: '9', fecha: '2026-12-20', falta: 1 }]], ['F3', [{ numero: '4', fecha: '2026-03-01', falta: 40 }]]]) }
  const pm = (codigo, tipo, ...reps) => ({ e: { codigo, linea: 'blanca', modelo: 'FMX' }, p: { tipo }, reps: reps.map(([c, n]) => ({ c, d: c, u: 'UND', n })) })
  const kit = { descripcion: 'KIT DE MANTENIMIENTO PM1 ARC-31', stock_gds: 1 }
  const [a, b, c, d, k, k2] = preparacionPM([pm('ARC-001', 'PM1', ['F1', 2]), pm('ARC-006', 'PM1', ['F1', 1], ['F2', 1]), pm('ARC-008', 'PM1', ['F1', 1], ['F2', 1]), pm('ARC-010', 'PM1', ['F3', 2]),
    pm('ARC-031', 'PM1', ['F1', 2]), pm('ARC-031', 'PM2', ['F1', 2])], [kit], pen, HOY)
  assert.deepEqual([a.estado, b.estado, c.estado, d.estado, k.estado, k2.estado], ['listo', 'pedido', 'falta', 'falta', 'listo', 'falta'])
  assert.deepEqual([b.solpeds.map((s) => [s.numero, s.dias]), c.filas.map((f) => f.sin), c.solpeds, d.filas[0].viejas[0].numero, k.kit], [[['9', 3]], [1, 1], [], '4', kit])
}
{ // editar una SOLPED: se recalcula con lo que hay en el editor, menos lo que ya llegó; las otras SOLPED no cambian
  const V = (c) => ({ VIEJO: 'F1' }[c] ?? c)
  const pend = new Map([['F1', [{ numero: '8', fecha: '2026-12-20', falta: 1 }, { numero: '9', fecha: '2026-12-21', falta: 3 }]], ['F2', [{ numero: '9', fecha: '2026-12-21', falta: 2 }]]])
  const s9 = { numero: '9', fecha: '2026-12-21', items: [{ cod: 'F1', cantidad: 5, recibido: 2 }, { cod: 'F2', cantidad: 2, recibido: 0 }] }
  const p = pendCon(pend, s9, [{ parte: 'VIEJO', cantidad: '6' }, { parte: 'F3', cantidad: '1' }, { parte: '', descripcion: '' }], V)
  assert.deepEqual(['F1', 'F2', 'F3'].map((c) => p.get(c).map((x) => [x.numero, x.falta])), [[['8', 1], ['9', 4]], [], [['9', 1]]])
  assert.deepEqual(pend.get('F1').map((x) => x.falta), [1, 3]) // no toca lo original
  assert.equal(pendCon(pend, { numero: 'nueva', fecha: HOY, items: [] }, [], V).get('F2').length, 1)
  const stockDe = (c) => ({ cod: c, codigo: c, stock: c === 'F1' ? 1 : 0 })
  const pms = [{ e: { codigo: 'ARC-001', linea: 'blanca', modelo: 'FMX' }, p: { tipo: 'PM1' }, reps: [['F1', 3], ['F2', 9.8], ['F4', 1]].map(([c, n]) => ({ c, d: c, u: 'UND', n })) }]
  const ver = (filas) => preparacionPM(pms, [], { stockDe, pend: pendCon(pend, s9, filas, V) }, HOY)[0]
  const x = ver([{ parte: 'F2', cantidad: '5' }])
  assert.deepEqual(x.filas.map((f) => [f.hay, f.de.map((d) => [d.numero, d.n]), f.sin]), [[1, [['8', 1]], 1], [0, [['9', 5]], 4.8], [0, [], 1]])
  const lleno = completarFilas([{ parte: 'F2', cantidad: '5' }, { parte: '', descripcion: '' }], x.filas.filter((f) => f.sin > 0), V, (f) => ({ parte: f.cod, cantidad: String(Math.ceil(f.sin)) }))
  assert.deepEqual(lleno.map((f) => [f.parte, f.cantidad]), [['F2', '10'], ['F1', '1'], ['F4', '1']])
  assert.ok(ver(lleno).filas.find((f) => f.norm === 'F1').sin > 0) // de F1 ya llegaron 2 de la 9: 1 más no cubre
}
console.log('OK check_pedidos')
{ // código repetido en la descripción y textos del taller
  const [r] = consolidar([{ id: 1, origen: 'BACKLOG', codigo: 'KNORR22223805', desc: '22223805 FILTRO', n: 1, area: 'volquetes', nota: '' }], { stockDe: (c) => ({ cod: c, codigo: c, stock: 0 }), pend: new Map() }, '2026-12-23')
  if (r.desc !== 'FILTRO') throw new Error('desc ' + r.desc)
  for (const [d, a] of [['PINES DE TOLVA (FAMECA)', 'volquetes'], ['PLANCHA DE ACERO ESTRUCTURAL 1/2', 'consumibles'], ['LIMA CIRCULAR JUEGO', 'herramientas'], ['SENSOR NIVEL BOLSA AIRE FH12/FM12', 'volquetes']]) if (areaDe({ descripcion: d }) !== a) throw new Error(d)
  console.log('OK check_pedidos (textos)')
}
