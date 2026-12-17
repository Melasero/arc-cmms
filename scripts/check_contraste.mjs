// node scripts/check_contraste.mjs
import assert from 'node:assert/strict'
import { asignar, conStock, indiceStock, lineasGuia, solpedsApp, solpedsHistoricas, unirSolpeds } from '../src/lib/contraste.js'

const ingresos = [
  { guia: 'T001-7300', fecha: '2026-12-12', items: [{ codigo_norm: '1076915', descripcion: 'GRILLETE', cantidad: 1 }, { codigo_norm: 'ZAPATO DE SEGURIDAD T-40', descripcion: 'ZAPATO DE SEGURIDAD T-40', cantidad: 1 }] },
  { guia: 'T001-6000', fecha: '2025-01-01', items: [{ codigo_norm: '1076915', descripcion: 'GRILLETE', cantidad: 5 }] }, // anterior a la SOLPED
  { guia: 'T001-7000', fecha: '2026-12-11', items: [{ codigo_norm: 'ASIENTO DE OPERADOR', descripcion: 'ASIENTO DE OPERADOR', cantidad: 1 }] }, // ya anotada en el Excel
  { guia: 'T001-7400', fecha: '2026-12-20', items: [{ codigo_norm: 'GUANTE SHOWA', descripcion: 'GUANTE SHOWA', cantidad: 50 }] },
]
const stock = [{ codigo_norm: '1076915', descripcion: 'GRILLETE', stock: 3 }, { codigo_norm: 'ASIENTO', descripcion: 'ASIENTO DE OPERADOR CAT', stock: 1 }]
const excel = solpedsHistoricas([
  { numero: '364', fecha: '2026-12-10', descripcion: '1076915 - GRILLETE', cant_solicitada: 2, cant_recibida: 0, status: 'PENDIENTE' },
  { numero: '364', fecha: '2026-12-10', descripcion: 'ZAPATO DE SEGURIDAD T-40', cant_solicitada: 1, cant_recibida: 0, status: 'PENDIENTE' },
  { numero: '364', fecha: '2026-12-10', descripcion: 'ASIENTO DE OPERADOR', cant_solicitada: 1, cant_recibida: 1, gr: 'T001-7000', status: 'RECIBIDO' },
  { numero: '364', fecha: '2026-12-10', descripcion: 'FILTRO X', cant_solicitada: 1, cant_recibida: 0, status: 'ANULADO' },
  { numero: '365', fecha: '2026-12-10', descripcion: 'ASIENTO DE OPERADOR', cant_solicitada: 1, cant_recibida: 0, status: 'PENDIENTE' },
  { numero: '366', fecha: '2026-12-13', descripcion: 'GUANTE SHOWA', cant_solicitada: 36, cant_recibida: 0, status: 'PENDIENTE' },
  { numero: 'SIN SOLPED', fecha: '2026-12-10', descripcion: 'X', cant_solicitada: 1 },
])
const app = solpedsApp([
  { id: 1, numero: '370', fecha: '2026-12-15', cabecera: {}, filas: [{ descripcion: 'GUANTE SHOWA', cantidad: '36' }] },
  { id: 2, numero: '366', fecha: '2026-12-13', cabecera: {}, filas: [{ descripcion: 'GUANTE SHOWA', cantidad: '36' }] }, // repetida en el Excel
  { id: 3, numero: '371', fecha: '2026-12-15', cabecera: { emitida: false }, filas: [{ descripcion: 'X', cantidad: '1' }] }, // borrador
])
const todas = unirSolpeds(app, excel)
assert.deepEqual(todas.map((s) => s.numero).sort(), ['364', '365', '366', '370'])
const r = asignar(todas, lineasGuia(ingresos))
const de = (n) => r.find((s) => s.numero === n).items
assert.deepEqual(de('364').map((x) => [x.estado, x.recibido]), [['parcial', 1], ['completo', 1], ['completo', 1], ['anulado', 0]])
assert.equal(de('364')[0].guias[0].posible, false) // por código
assert.equal(de('364')[1].guias[0].posible, true)  // por palabras
assert.equal(de('365')[0].estado, 'pendiente')     // la guía T001-7000 ya era del ítem 364 (GR del Excel)
// 50 guantes: 36 a la SOLPED más antigua (366) y solo 14 a la 370, no 50 a cada una
assert.deepEqual([de('366')[0].recibido, de('370')[0].recibido], [36, 14])
assert.equal(de('370')[0].porGuiaApp, true)
const st = conStock(de('364'), indiceStock(stock))
assert.deepEqual(st.map((x) => [x.stock, x.stockPosible]).slice(0, 3), [[3, false], [0, false], [1, true]])
console.log('ok')

// seguimiento de backlog: mismo equipo y código; entregado por salida; stock sin SOLPED
{
  const { seguimiento } = await import('../src/lib/contraste.js')
  const sol = asignar([{ key: 'a1', fuente: 'app', numero: '400', fecha: '2026-12-16', items: [{ parte: '418-5941', descripcion: 'RESORTE GAS', cantidad: 1, equipo: 'ARC-19' }, { parte: '418-5942', descripcion: 'RESORTE GAS IZQ', cantidad: 1, equipo: 'ARC-06' }] }],
    lineasGuia([{ guia: 'T001-9', fecha: '2026-12-18', items: [{ codigo_norm: '418-5941', descripcion: 'RESORTE', cantidad: 1 }] }]))
  const reps = [{ id: 1, codigo: '418-5941', descripcion: 'X', equipo: 'ARC-019', fecha: '2026-12-16' },
    { id: 2, codigo: '418-5942', descripcion: 'Y', equipo: 'ARC-019', fecha: '2026-12-16' },
    { id: 3, codigo: '999', descripcion: 'Z', equipo: 'ARC-019', fecha: '2026-12-16' }]
  const s = seguimiento(reps, sol, new Map([['999', 2]]), [])
  assert.equal(s.get(1).estado, 'llego'); assert.equal(s.get(1).solped.numero, '400'); assert.equal(s.get(1).it.guias[0].guia, 'T001-9')
  assert.equal(s.get(2).estado, 'sin', 'otro equipo no cruza')
  assert.equal(s.get(3).estado, 'almacen')
  const s2 = seguimiento(reps, sol, new Map(), [{ vale: '001', fecha: '2026-12-19', items: [{ codigo_norm: '418-5941', despachado: 1, equipo: 'ARC-019' }] }])
  assert.equal(s2.get(1).estado, 'entregado')
}
console.log('ok seguimiento')
// registro manual y cierre (solped_control)
{
  const r2 = asignar(todas, lineasGuia(ingresos), [{ numero: '365', cerrada: true, manual: { 0: { cantidad: 1, guia: 'T001-9999', fecha: '2026-12-16' } } }])
  const s365 = r2.find((s) => s.numero === '365')
  assert.equal(s365.cerrada, true)
  assert.deepEqual([s365.items[0].estado, s365.items[0].recibido, s365.items[0].guias[0].origen], ['completo', 1, 'manual'])
  assert.equal(r2.find((s) => s.numero === '364').cerrada, false)
  console.log('ok manual')
}
