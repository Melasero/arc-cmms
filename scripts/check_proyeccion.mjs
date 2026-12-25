// Proyección de repuestos de PM. Uso: node scripts/check_proyeccion.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { ENTREGA_DIAS, costoPM, fechasPM, loQueSeAcaba, proyectarPM } = await vite.ssrLoadModule('/src/lib/proyeccion.js')
  const { preparacionPM } = await vite.ssrLoadModule('/src/lib/pedidos.js')
  const { calcNextPM } = await vite.ssrLoadModule('/src/hooks/useMantenimiento.js')
  const HOY = '2026-12-24'
  // Volquete con cartilla propia (solo F1 ×2) en todos sus PM: horas que faltan → próximo PM
  const reps = [{ c: 'F1', d: 'FILTRO', u: 'UND', n: 2 }]
  const eq = (codigo, faltan, estado = 'operativo') => {
    const e = { id: codigo, codigo, linea: 'blanca', estado, horas_uso: 10300 - faltan, ultima_hora_pm: 10000, ultimo_pm_num: 4, fecha_horometro: HOY, cartillas: { PM1: reps, PM2: reps, PM3: reps } }
    return { e, p: calcNextPM(e.horas_uso, 10000, 4, 'blanca', codigo), ok: true }
  }
  const caso = (prox, stock, { pend = [], kits = [], hd = 10, dias } = {}) => {
    const pms = proyectarPM(prox, () => hd, HOY, dias)
    const lista = preparacionPM(pms, kits, { stockDe: (c) => ({ cod: c, codigo: c, descripcion: 'FILTRO', stock }), pend: new Map([['F1', pend]]) }, HOY)
    return { lista, r: loQueSeAcaba(lista, HOY, dias) }
  }

  { // 23658092: hay 18 y cada PM usa 2 → 18, 16, 14 … en orden de fecha entre todos los equipos, aunque lleguen desordenados
    const { lista } = caso([eq('ARC-006', 50), eq('ARC-001', 10), eq('ARC-028', 30)], 18)
    assert.deepEqual(lista.slice(0, 3).map((x) => [x.e.codigo, x.filas[0].antes, x.filas[0].hay, x.filas[0].queda]), [['ARC-001', 18, 2, 16], ['ARC-028', 16, 2, 14], ['ARC-006', 14, 2, 12]])
    assert.deepEqual(lista.map((x) => x.fecha), lista.map((x) => x.fecha).sort())
  }
  { // Hay 2: se van en el primer PM y para el ARC-028 ya no queda nada
    const { lista: [a, b], r } = caso([eq('ARC-001', 10), eq('ARC-028', 30)], 2, { dias: 20 })
    assert.deepEqual([a.filas[0].queda, a.estado, b.filas[0].antes, b.filas[0].stock, b.filas[0].sin, b.estado], [0, 'listo', 0, 2, 2, 'falta'])
    const [x] = r.pedir
    assert.deepEqual([x.acaba.e.codigo, x.falta.e.codigo, x.falta.fecha, x.pedir], ['ARC-001', 'ARC-028', '2026-12-27', 2])
    assert.equal(ENTREGA_DIAS, 17); assert.deepEqual([x.antes, x.atraso], ['2026-12-10', 14])
  }
  { // Un equipo a 10 h/día hace un PM cada 30 días: 4 en 90 días (1, 31, 61 y 91 no entra), PM1 → PM2 → PM1
    const { lista, r } = caso([eq('ARC-001', 10)], 0)
    assert.deepEqual(lista.map((x) => [x.k, x.p.tipo, x.fecha]), [[0, 'PM1', '2026-12-25'], [1, 'PM2', '2027-01-24'], [2, 'PM1', '2027-02-23']])
    assert.deepEqual([r.pedir[0].pedir, r.pedir[0].total], [4, 6]) // se pide para 30 días (los dos primeros), no para los 90
    // lo que ya viene en SOLPED se descuenta; una de más de 60 días no
    const s = (numero, fecha, falta) => ({ numero, fecha, falta })
    assert.equal(caso([eq('ARC-001', 10)], 1, { pend: [s('380', '2026-12-20', 2), s('296', '2026-09-01', 9)] }).r.pedir[0].pedir, 3)
    assert.deepEqual(caso([eq('ARC-001', 10)], 0, { pend: [s('380', '2026-12-20', 6)] }).r, { pedir: [], vienen: 1 })
  }
  { // Parado: solo su próximo PM, contado desde hoy; vencido = hoy
    const { lista } = caso([eq('ARC-008', 50, 'inoperativo')], 9)
    assert.deepEqual(lista.map((x) => [x.k, x.fecha, x.parado]), [[0, '2026-12-29', true]])
    assert.equal(fechasPM({ linea: 'blanca', estado: 'operativo', fecha_horometro: '2026-12-01T00:00:00' }, 50, 10, HOY).prom, HOY)
    assert.deepEqual(fechasPM({ linea: 'blanca', estado: 'operativo', fecha_horometro: HOY }, 110, 11, HOY), { prom: '2027-01-03', desde: '2027-01-01', hasta: '2027-01-07', parado: false })
  }
  { // Un kit armado sirve para un solo PM: el segundo PM1 ya gasta stock
    const { lista } = caso([eq('ARC-001', 10)], 9, { kits: [{ descripcion: 'KIT DE MANTENIMIENTO PM1 ARC-01', stock_gds: 1 }] })
    assert.deepEqual(lista.map((x) => !!x.kit), [true, false, false])
  }
  { // Costo = lo que consumen los PM (2 und × US$ 5 inventados), haya o no stock. PM el 25/12, 24/01 y 23/02: a 30 días entra 1, a 90 los 3
    const precio = (p) => () => (p ? { precio: p, de: 'propio' } : null)
    const pms = proyectarPM([eq('ARC-001', 10), eq('ARC-008', 50, 'inoperativo')], () => 10, HOY)
    const c = costoPM(pms, precio(5), HOY)
    assert.deepEqual([c.mes.pms, c.mes.total, c.todo.pms, c.todo.total, c.todo.sin.length], [2, 20, 4, 40, 0]) // el parado cuenta una sola vez
    assert.deepEqual(c.lista.map((y) => [y.e.codigo, y.fecha, y.costo.total]), [['ARC-001', '2026-12-25', 10], ['ARC-008', '2026-12-29', 10], ['ARC-001', '2027-01-24', 10], ['ARC-001', '2027-02-23', 10]])
    const sin = costoPM(pms, precio(null), HOY)
    assert.deepEqual([sin.todo.total, sin.todo.sin.length, sin.lista[0].costo.sin.length], [0, 1, 1]) // sin precio: parcial, y el repuesto se pide una sola vez
  }
  console.log('OK proyección de repuestos')
} finally { await vite.close() }
