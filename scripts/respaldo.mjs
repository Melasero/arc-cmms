// Respaldo verificable de Supabase. SOLO LECTURA: únicamente hace select.
// Uso: node scripts/respaldo.mjs   → respaldos/AAAA-MM-DD_HHMM/<tabla>.json + resumen.json
// Cuenta: RESPALDO_EMAIL / RESPALDO_PASS (env) o, por defecto, la cuenta móvil.
// shortcut: no respalda fotos de Storage (solo tablas); agregar si se necesitan las imágenes.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8')
  .split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]))
const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
const claveMovil = readFileSync(new URL('../src/components/AuthGate.jsx', import.meta.url), 'utf8').match(/MOVIL_PASS = '([^']+)'/)?.[1]
const { error: eLogin } = await sb.auth.signInWithPassword({
  email: process.env.RESPALDO_EMAIL || 'movil@arc.local',
  password: process.env.RESPALDO_PASS || claveMovil,
})
if (eLogin) throw eLogin

// La API no lista tablas con la llave pública: lista tomada de src/ y supabase/*.sql. Al crear una tabla nueva, agrégala aquí.
const tablas = ['ajustes_almacen', 'alias_repuestos', 'backlog_fotos', 'backlog_repuestos', 'backlogs', 'conciliacion_ops', 'config',
  'equipos', 'frenos_registros', 'herramientas_danadas', 'ingresos_almacen', 'monoxido_registros', 'neu_cocada', 'neu_stock',
  'observaciones', 'ordenes_trabajo', 'partes_turno', 'planes_mantenimiento', 'relevos', 'repuestos_criticos', 'repuestos_gds',
  'revisiones_tecnicas', 'salidas_almacen', 'solped_control', 'solped_historico', 'solpeds', 'tecnicos']

const ahora = new Date()
const p = (n) => String(n).padStart(2, '0')
const dir = `respaldos/${ahora.getFullYear()}-${p(ahora.getMonth() + 1)}-${p(ahora.getDate())}_${p(ahora.getHours())}${p(ahora.getMinutes())}`
mkdirSync(dir, { recursive: true })

const resumen = []
for (const t of tablas) {
  const { count, error: eC } = await sb.from(t).select('*', { count: 'exact', head: true })
  if (eC || count == null) { resumen.push({ tabla: t, error: eC?.message || 'no existe o sin permiso', ok: false }); continue }
  const conId = !(await sb.from(t).select('id').limit(1)).error
  const filas = []
  for (let desde = 0; ; desde += 1000) {
    let q = sb.from(t).select('*').range(desde, desde + 999)
    if (conId) q = q.order('id') // orden estable para paginar sin saltos
    const { data, error } = await q
    if (error) throw new Error(`${t}: ${error.message}`)
    filas.push(...data)
    if (data.length < 1000) break
  }
  writeFileSync(`${dir}/${t}.json`, JSON.stringify(filas))
  resumen.push({ tabla: t, en_base: count, exportadas: filas.length, ok: count === filas.length })
}
writeFileSync(`${dir}/resumen.json`, JSON.stringify({ fecha: ahora.toISOString(), resumen }, null, 2))

console.table(resumen)
const malas = resumen.filter((r) => !r.ok)
console.log(malas.length ? `ATENCIÓN: ${malas.length} tabla(s) no cuadran` : `OK: ${resumen.length} tablas respaldadas y verificadas en ${dir}`)
process.exit(malas.length ? 1 : 0)
