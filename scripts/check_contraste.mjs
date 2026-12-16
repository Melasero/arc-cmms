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
