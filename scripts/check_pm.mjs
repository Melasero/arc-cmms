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
  // Repuestos editados: solo cambian ese equipo y ese PM; las tareas siguen siendo las de la cartilla
  const { conCartillas } = await vite.ssrLoadModule('/src/hooks/useMantenimiento.js')
  const { cartillaDe } = await vite.ssrLoadModule('/src/data/cartillasPM.js')
  const reps = [{ c: 'X1', d: 'FILTRO', u: 'UND', n: 2 }]
  const [moto, v1, v2, mini] = conCartillas([{ id: 'm', linea: 'amarilla', nombre: 'Motoniveladora' }, { id: 'a', linea: 'blanca' }, { id: 'b', linea: 'blanca' }, { id: 'c', linea: 'amarilla', nombre: 'Minicargador' }],
    ['m:PM4', 'a:PM1', 'c:PM1'].map(k => ({ clave: `cartilla:${k}`, valor: JSON.stringify(reps) })))
  const sinEditar = { linea: 'amarilla', nombre: 'Motoniveladora' }
  assert.deepEqual(cartillaDe(moto, 'PM4'), { ...cartillaDe(sinEditar, 'PM4'), repuestos: reps })
  assert.equal(cartillaDe(moto, 'PM3'), cartillaDe(sinEditar, 'PM3'))
  assert.deepEqual(cartillaDe(v1, 'PM1').repuestos, reps); assert.ok(cartillaDe(v2, 'PM1').repuestos.length > 1)
  assert.deepEqual(cartillaDe(mini, 'PM1'), { tareas: [], repuestos: reps }); assert.equal(cartillaDe(mini, 'PM2'), null)
  console.log('OK ciclo PM y repuestos editados')
} finally { await vite.close() }
