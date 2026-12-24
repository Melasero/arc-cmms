// node scripts/check_costos.mjs — gasto por SOLPED y pedidos ya cubiertos por stock, con datos inventados (no toca la base)
import assert from 'node:assert/strict'
import { ahorro, gasto, parte, preciosDe, yaHayStock } from '../src/lib/costos.js'

assert.equal(parte('VO 01234567 TURBO'), '1234567')
assert.equal(parte('TURBO SIN CODIGO'), null)
const precios = preciosDe([{ codigo_norm: '1234567', precio_usd: 10 }, { codigo_norm: '1234567', precio_usd: 4 }])
assert.equal(precios.get('1234567'), 10)

const hoy = '2026-12-23'
const s = (o) => ({ numero: 1, equipo: 'ARC-001', fecha: '2026-12-01', descripcion: '1234567 TURBO', cant_solicitada: 2, cant_recibida: 2, status: 'ATENDIDO', ...o })
const g = gasto([s(), s({ equipo: 'ARC-099' }), s({ descripcion: 'PERNO' }), s({ fecha: '2024-01-01' }), s({ cant_recibida: 0 })], precios, new Set(['ARC-001']), '2025-12-23')
assert.deepEqual([g.monto, g.lineas, g.conPrecio, g.equipos], [20, 2, 1, [['ARC-001', 20]]])

// Pide 3 y en 90 días se usaron 2: solo se avisa con 5 o más en almacén
const sol = [s(), s({ numero: 7, status: 'PENDIENTE', cant_solicitada: 3, cant_recibida: 0 })]
const con = (stock) => yaHayStock(sol, [{ codigo_norm: '1234567', stock }], precios, hoy)
assert.equal(con(4).length, 0)
assert.deepEqual([con(5)[0].falta, con(5)[0].solpeds, con(5)[0].monto], [3, [7], 30])
assert.match(ahorro('BARRA VOLANTE'), /repite/)
console.log('OK costos')
