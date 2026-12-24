// Prueba de Deshacer con una base falsa en memoria: no toca Supabase. Uso: node scripts/check_deshacer.mjs
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { fetchConDeshacer, deshacer, ultimaAccion } from '../src/lib/deshacer.js'

let db, n = 0, caido = false, ahora = 1e12
Date.now = () => ahora
const copia = (x) => structuredClone(x)
globalThis.fetch = async (url, { method = 'GET', body, headers }) => {
  const u = new URL(url), t = u.pathname.split('/').at(-1), q = u.searchParams
  if (caido) throw new TypeError('fetch failed')
  const pasa = (r) => [...q].every(([k, v]) => ['select', 'columns', 'on_conflict'].includes(k) ? true
    : v.startsWith('eq.') ? String(r[k]) === v.slice(3) : v.slice(4, -1).split(',').includes(String(r[k])))
  const cuerpo = body && JSON.parse(body)
  let filas = (db[t] ??= []).filter(pasa)
  if (method === 'PATCH') filas.forEach((r) => Object.assign(r, cuerpo))
  if (method === 'DELETE') db[t] = db[t].filter((r) => !pasa(r))
  if (method === 'POST') {
    filas = [cuerpo].flat().map((r) => {
      const ya = q.has('on_conflict') && db[t].find((x) => x.fecha === r.fecha)
      if (ya) return Object.assign(ya, r)
      const nueva = { ...(t === 'conciliacion_ops' ? {} : { id: `n${++n}` }), ...r }
      db[t].push(nueva); return nueva
    })
  }
  const rep = method === 'GET' || new Headers(headers).get('Prefer')?.includes('return=representation')
  return new Response(rep ? JSON.stringify(filas) : null, { status: rep ? 200 : 204 })
}
const sb = createClient('http://falso', 'k', { global: { fetch: fetchConDeshacer }, auth: { persistSession: false } })
const caso = async (nombre, f) => {
  ahora += 60_000
  db = { equipos: [{ id: 'e1', horas: 10, pm: '2026-01-01' }], ordenes_trabajo: [{ id: 'o1', fecha: 'A', titulo: 'x' }, { id: 'o2', fecha: 'B', titulo: 'y' }],
    conciliacion_ops: [{ fecha: '2026-12-01', v: 1 }], repuestos_gds: [{ id: 'r1', stock: 5 }] }
  const inicial = copia(db); await f(inicial); console.log('ok', nombre)
}
const ok = async (p) => { const { error, data } = await p; assert.equal(error, null); return data }

await caso('editar fecha', async (ini) => {
  await ok(sb.from('ordenes_trabajo').update({ fecha: 'MAL' }).eq('id', 'o1'))
  assert.equal(db.ordenes_trabajo[0].fecha, 'MAL'); assert.equal(await deshacer(), true); assert.deepEqual(db, ini)
})
await caso('acción de varios pasos (crear, editar dos veces) vuelve entera', async (ini) => {
  await ok(sb.from('ordenes_trabajo').insert({ titulo: 'PM' }))
  await ok(sb.from('equipos').update({ horas: 20 }).eq('id', 'e1')); ahora += 1000
  const d = await ok(sb.from('equipos').update({ horas: 30, pm: 'z' }).eq('id', 'e1').select('id')); assert.equal(d.length, 1)
  assert.equal(await deshacer(), true); assert.deepEqual(db, ini); assert.equal(ultimaAccion(), null)
})
await caso('borrar vuelve con el mismo id', async (ini) => {
  await ok(sb.from('ordenes_trabajo').delete().eq('id', 'o2')); await deshacer(); assert.deepEqual(db, ini)
})
await caso('upsert sobre fila existente y nueva', async (ini) => {
  await ok(sb.from('conciliacion_ops').upsert({ fecha: '2026-12-01', v: 9 }, { onConflict: 'fecha' })); ahora += 5000
  await ok(sb.from('conciliacion_ops').upsert({ fecha: '2026-12-02', v: 7 }, { onConflict: 'fecha' }))
  await deshacer(); assert.equal(db.conciliacion_ops.length, 1); assert.equal(db.conciliacion_ops[0].v, 9)
  await deshacer(); assert.deepEqual(db, ini)
})
await caso('a los 30 s ya no se puede', async () => {
  await ok(sb.from('equipos').update({ horas: 1 }).eq('id', 'e1')); ahora += 30_000
  assert.equal(await deshacer(), false); assert.equal(db.equipos[0].horas, 1)
})
await caso('si otra persona lo cambió después, no pisa nada', async () => {
  await ok(sb.from('equipos').update({ horas: 1 }).eq('id', 'e1')); db.equipos[0].horas = 77
  await assert.rejects(deshacer(), /cambió después/); assert.equal(db.equipos[0].horas, 77); assert.equal(ultimaAccion(), null)
})
await caso('sin señal se puede reintentar', async (ini) => {
  await ok(sb.from('equipos').update({ horas: 1 }).eq('id', 'e1')); caido = true
  await assert.rejects(deshacer(), /Sin conexión/); caido = false; ahora += 20_000
  assert.equal(await deshacer(), true); assert.deepEqual(db, ini)
})
await caso('almacén no se ofrece', async () => {
  await ok(sb.from('repuestos_gds').update({ stock: 1 }).eq('id', 'r1')); assert.equal(ultimaAccion(), null)
})
await caso('almacén después de otro cambio: no devuelve el anterior', async () => {
  await ok(sb.from('equipos').update({ horas: 1 }).eq('id', 'e1')); ahora += 5000
  await ok(sb.from('repuestos_gds').update({ stock: 1 }).eq('id', 'r1'))
  assert.equal(await deshacer(), false); assert.equal(db.equipos[0].horas, 1)
})
await caso('al cerrar sesión se olvida', async () => {
  await ok(sb.from('equipos').update({ horas: 1 }).eq('id', 'e1')); await fetchConDeshacer('http://falso/auth/v1/logout', { method: 'POST' })
  assert.equal(ultimaAccion(), null)
})
await caso('borrar equipo no ofrece deshacer (cascada)', async () => {
  await ok(sb.from('equipos').delete().eq('id', 'e1')); assert.equal(ultimaAccion(), null); assert.equal(db.equipos.length, 0)
})
console.log('Deshacer: todo OK')
