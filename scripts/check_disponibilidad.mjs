// node scripts/check_disponibilidad.mjs
import assert from 'node:assert/strict'
import { normalizeEquipmentCode as n, diagnosticar, kpisDia, semaforo } from '../src/lib/disponibilidad.js'

const MAPA = {
  'ARC-VOL-BMX761/ARC_01': 'ARC-001', 'ARC-VOL-BXM767/ARC_02': 'ARC-002', 'ARC-VOL-BXM801/ARC_03': 'ARC-003',
  'ARC-VOL-BMX768/ARC_05': 'ARC-005', 'ARC-VOL-BSX725/ARC_06': 'ARC-006', 'ARC-VOL-BXR915/ARC_07': 'ARC-007',
  'ARC-VOL-BXS879/ARC_08': 'ARC-008', 'ARC-VOL-BXR881/ARC_09': 'ARC-009', 'ARC-VOL-BXS885/ARC_10': 'ARC-010',
  'ARC-VOL-BXS816/ARC_11': 'ARC-011', 'ARC-VOL-BXS831/ARC_12': 'ARC-012', 'ARC-VOL-CBN800/ARC_25': 'ARC-025',
  'ARC-VOL-CBN706/ARC_26': 'ARC-026', 'ARC-VOL-CBN831/ARC_27': 'ARC-027', 'ARC-VOL-CBN878/ARC_28': 'ARC-028',
  'ARC-CAR-0019': 'ARC-019', 'ARC-TRC-0031': 'ARC-031', 'ARC-MOT-0018': 'ARC-018', 'ARC-RTX-0015': 'ARC-015',
  'arc-005': 'ARC-005', ' ARC-VOL-BXS831/ARC_12 ': 'ARC-012',
}
for (const [raw, esp] of Object.entries(MAPA)) assert.equal(n(raw), esp, raw)

const op = { estado: 'Operativo', ots: [], prolongada: false }
assert.equal(diagnosticar(0, op).texto, 'Sin sustento OT')
assert.equal(diagnosticar(84.9, op).texto, 'Sin sustento OT')
assert.equal(diagnosticar(60, { ...op, ots: ['OT-1'] }).texto, 'Sustentado por OT')
assert.equal(diagnosticar(0, { ...op, estado: 'Inoperativo', prolongada: true }).texto, 'Parada prolongada validada')
assert.equal(diagnosticar(95, { ...op, estado: 'En PM', ots: ['OT-2'] }).texto, 'CMMS registra parada')
assert.equal(diagnosticar(95, op).texto, 'OK')
assert.deepEqual(kpisDia([{ dm: 90, uf: 80, dmCmms: 100 }, { dm: 70, uf: null, dmCmms: 50 }], [{ horas: 2 }], [{ horas: '1.5' }]),
  { dmOps: 80, dmCmms: 75, uf: 80, hParadas: 2, hImprod: 1.5 })
assert.deepEqual([85, 84.9, 75, 74.9, null].map(semaforo), ['emerald', 'amber', 'amber', 'red', 'slate'])
console.log('ok')
