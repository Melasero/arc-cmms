// Ciclo de PM: ARC-017 sigue desde su PM4 y el resto queda por hora máquina. Uso: node scripts/check_pm.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { calcNextPM, pmTipo } = await vite.ssrLoadModule('/src/hooks/useMantenimiento.js')
  const sigue = (horas, hechos, linea, codigo, n) => Array.from({ length: n }, () => {
    const r = calcNextPM(horas, horas, hechos, linea, codigo); horas = r.nextHoras; hechos = r.nextNum; return r.tipo
  })
  assert.deepEqual(sigue(12063, 3, 'amarilla', 'ARC-017', 9), ['PM4', 'PM1', 'PM2', 'PM1', 'PM3', 'PM1', 'PM2', 'PM1', 'PM4'])
  assert.deepEqual([2, 3].map(n => pmTipo(n, 'amarilla', 'ARC-017')), ['PM2', 'PM1']) // su historial no cambia
  assert.deepEqual(sigue(12063, 3, 'amarilla', 'ARC-019', 4), ['PM1', 'PM2', 'PM1', 'PM3']) // otra amarilla: por horas
  assert.deepEqual(sigue(3000, 4, 'blanca', 'ARC-025', 4), ['PM1', 'PM2', 'PM1', 'PM3'])
  console.log('OK ciclo PM')
} finally { await vite.close() }
