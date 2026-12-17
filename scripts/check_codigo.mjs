import assert from 'node:assert/strict'
import { codigoCorto, buscarStock } from '../src/lib/stockAlmacen.js'
assert.equal(codigoCorto('FARO PIRATA'), 'FAPI')
assert.equal(codigoCorto('LUNA RECTANGULAR OSCURA N.13 PARA SOLDAR'), 'LURE13')
assert.equal(codigoCorto('Cámara de retroceso monitor 7" 12/24V'), 'CARE7')
assert.equal(codigoCorto('FARO PIRATA', new Set(['FAPI', 'FAPI-2'])), 'FAPI-3')
assert.equal(codigoCorto('---'), 'REP')
assert.equal(codigoCorto('FARO PIRATA LED 24V'), 'FAPI24')
const st = [{ codigo: 'FAPI', descripcion: 'FARO PIRATA LED' }, { codigo: 'X1', descripcion: 'FILTRO ACEITE' }]
assert.deepEqual(buscarStock(st, 'pirata').map(r => r.codigo), ['FAPI'])
assert.deepEqual(buscarStock(st, 'faro led').map(r => r.codigo), ['FAPI'])
assert.deepEqual(buscarStock(st, 'fapi').map(r => r.codigo), ['FAPI'])
assert.deepEqual(buscarStock(st, '  '), [])
console.log('ok codigo')
