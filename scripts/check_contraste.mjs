// node scripts/check_contraste.mjs
import assert from 'node:assert/strict'
import { contrastar, indiceStock, lineasGuia, solpedsHistoricas } from '../src/lib/contraste.js'

const ingresos = [
  { guia: 'T001-7300', fecha: '2026-12-12', items: [{ codigo_norm: '1076915', descripcion: 'GRILLETE', cantidad: 1 }, { codigo_norm: 'ZAPATO DE SEGURIDAD T-40', descripcion: 'ZAPATO DE SEGURIDAD T-40', cantidad: 1 }] },
  { guia: 'T001-6000', fecha: '2025-01-01', items: [{ codigo_norm: '1076915', descripcion: 'GRILLETE', cantidad: 5 }] }, // anterior a la SOLPED
]
const stock = [{ codigo_norm: '1076915', descripcion: 'GRILLETE', stock: 3 }, { codigo_norm: 'ASIENTO', descripcion: 'ASIENTO DE OPERADOR CAT', stock: 1 }]
const [s] = solpedsHistoricas([
  { numero: '364', fecha: '2026-12-10', descripcion: '1076915 - GRILLETE', cant_solicitada: 2, cant_recibida: 0, status: 'PENDIENTE' },
  { numero: '364', fecha: '2026-12-10', descripcion: 'ZAPATO DE SEGURIDAD T-40', cant_solicitada: 1, cant_recibida: 0, status: 'PENDIENTE' },
  { numero: '364', fecha: '2026-12-10', descripcion: 'ASIENTO DE OPERADOR', cant_solicitada: 1, cant_recibida: 1, gr: 'T001-7000', status: 'RECIBIDO' },
  { numero: '364', fecha: '2026-12-10', descripcion: 'FILTRO X', cant_solicitada: 1, cant_recibida: 0, status: 'ANULADO' },
  { numero: 'SIN SOLPED', fecha: '2026-12-10', descripcion: 'X', cant_solicitada: 1 },
])
const r = contrastar(s, lineasGuia(ingresos), indiceStock(stock))
assert.deepEqual(r.map((x) => [x.estado, x.recibido, x.stock]), [['parcial', 1, 3], ['completo', 1, 0], ['completo', 1, 1], ['anulado', 0, 0]])
assert.equal(r[0].posible, false) // por código
assert.equal(r[1].posible, true)  // por palabras
assert.deepEqual(r[2].guias, ['T001-7000'])
assert.equal(r[2].stockPosible, true)
assert.equal(contrastar(s, lineasGuia(ingresos), null)[0].stock, 0) // sin stock para la lista
console.log('ok')
