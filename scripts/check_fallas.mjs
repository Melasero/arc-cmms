// Prueba del clasificador del Plan de acción (sin base de datos): node scripts/check_fallas.mjs
import assert from 'node:assert/strict'
import { familiasDe, posicionesDe, eventosFalla, reincidencias } from '../src/lib/fallasRecurrentes.js'

const f = (titulo, descripcion, trabajos_realizados) => familiasDe({ titulo, descripcion, trabajos_realizados })
assert.deepEqual(f('4012 PERDIDA DE POTENCIA', 'ANOMALIA EN RENDIMIENTO DE MOTOR | x', 'SE COLOCA MANTA IGNIFUGA'), [])
assert.deepEqual(f('4012 PERDIDA DE POTENCIA', 'PERDIDA DE POTENCIA', 'SE CAMBIA TURBO'), ['potencia'])
assert.deepEqual(f('', 'BATERIA DESCARGADA / SIN FUERZA', ''), [])
assert.deepEqual(f('', '', 'Se cambió cámara de llanta'), ['llantas'])
assert.deepEqual(f('', '', 'Se reparó cámara de retroceso'), ['camara'])
assert.deepEqual(f('', '', 'cambio de filtro de aire acondicionado'), [])
assert.deepEqual(f('Parada', 'Observaciones pendientes: - faro roto', 'cambio de aceite'), [])
assert.deepEqual(posicionesDe('abs posicion 3 y 6'), [3, 6])
assert.deepEqual(posicionesDe('sensor abs p6'), [6])
assert.deepEqual(posicionesDe('falla de abs de la posicion (5)'), [5])
assert.deepEqual(posicionesDe('sensor abs posicion 10'), [])

const ot = (d, t, x = {}) => ({ tipo: 'correctivo', estado: 'cerrada', equipo: { codigo: 'ARC-001' }, fecha_apertura: `2026-11-${d}T17:00:00Z`, trabajos_realizados: t, ...x })
const ev = eventosFalla([
  ot('01', 'abs p6'), ot('01', 'cambio sensor abs p6'), ot('10', 'abs p6'), ot('28', 'abs p6'), ot('10', 'abs p3'),
  ot('12', 'se arregla abs, cambio de llanta pos 2'), ot('12', 'abs p6', { tipo: 'preventivo' }), ot('12', 'abs p6', { estado: 'cancelada' }),
  ot('12', 'abs p6', { equipo: { codigo: 'ARC-003' } }),
], '2026-11-01', new Set(['ARC-001'])).filter((e) => e.familia === 'abs')
const [p6] = reincidencias(ev)
assert.equal(p6.pos, 6)
assert.equal(p6.veces, 3) // mismo día = 1
assert.equal(p6.repite, 1) // 01→10 repite; 10→28 pasa de 14 días
assert.ok(ev.some((e) => e.pos === null)) // la posición de la llanta no es la del ABS
console.log('fallas OK')
