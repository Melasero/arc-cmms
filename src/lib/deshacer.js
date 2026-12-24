// Deshacer (Ctrl+Z): recuerda 30 s lo que se guardó, para poder devolverlo a como estaba.
// Vive en la memoria de esta pestaña: solo conoce lo guardado aquí, nunca lo que guardan otras personas.
// Se engancha en el fetch de Supabase, así cubre todas las pantallas sin tocar cada formulario.
// Almacén queda fuera a propósito: mueve stock en varios pasos y ya tiene Corregir / Anular.
export const TABLAS = {
  equipos: 'Equipo', ordenes_trabajo: 'Orden / PM', backlogs: 'Backlog', backlog_repuestos: 'Repuesto de backlog',
  monoxido_registros: 'Monóxido', revisiones_tecnicas: 'Revisión técnica', frenos_registros: 'Frenos',
  neu_cocada: 'Medición de neumático', neu_stock: 'Stock de neumáticos', observaciones: 'Observación',
  herramientas_danadas: 'Herramienta', partes_turno: 'Parte de turno', relevos: 'Relevo', conciliacion_ops: 'Conciliación',
}
const LLAVE = { neu_stock: 'tipo', conciliacion_ops: 'fecha' } // las demás usan id
export const VENTANA = 30_000
const JUNTAR = 2_000 // escrituras seguidas (ej. PM + equipo) son una sola acción

let acciones = [] // [{ ops, fin, rota }]
export const ultimaAccion = () => {
  const g = acciones.at(-1)
  return g && !g.rota && Date.now() - g.fin < VENTANA ? g : null
}

function anotar(op, inicio) {
  let g = acciones.at(-1)
  if (!g || inicio - g.fin >= JUNTAR) {
    g = { ops: [], rota: false }
    acciones = [...acciones.filter((a) => Date.now() - a.fin < VENTANA), g]
  }
  g.fin = Date.now()
  if (op) g.ops.push(op); else g.rota = true // sin copia de un paso no se ofrece deshacer a medias
}

const llaveDe = (tabla) => LLAVE[tabla] ?? 'id'
const lista = (x) => (Array.isArray(x) ? x : x ? [x] : [])

async function pedir({ url, headers }, metodo, filtro, cuerpo) {
  const h = new Headers({ apikey: headers.get('apikey') ?? '', Authorization: headers.get('Authorization') ?? '' })
  if (metodo !== 'GET') { h.set('Content-Type', 'application/json'); h.set('Prefer', 'return=representation') }
  const r = await fetch(`${url}?select=*${filtro ? `&${filtro}` : ''}`,
    { method: metodo, headers: h, body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout(metodo === 'GET' ? 5000 : 15000) })
  if (!r.ok) throw new Error('No se pudo deshacer: revisa la conexión y vuelve a intentar')
  return r.json()
}

export async function fetchConDeshacer(input, init = {}) {
  const u = new URL(typeof input === 'string' ? input : input.url ?? input)
  const tabla = u.pathname.match(/\/rest\/v1\/(\w+)$/)?.[1]
  const metodo = init.method
  if (u.pathname.endsWith('/auth/v1/logout')) acciones = [] // la siguiente persona no hereda nada
  if (!u.pathname.includes('/rest/v1/') || !['POST', 'PATCH', 'DELETE'].includes(metodo)) return fetch(input, init)

  const inicio = Date.now()
  if (!Object.hasOwn(TABLAS, tabla ?? '')) { // Almacén y demás: queda como lo último, para que Ctrl+Z no devuelva algo anterior
    const res = await fetch(input, init)
    if (res.ok) anotar(null, inicio)
    return res
  }
  const llave = llaveDe(tabla)
  const headers = new Headers(init.headers)
  const op = { metodo, tabla, llave, url: u.origin + u.pathname, headers, antes: [] }
  let seguro = !(tabla === 'equipos' && metodo === 'DELETE') // borra en cascada: no se puede devolver completo
  try {
    const cuerpo = init.body ? JSON.parse(init.body) : null
    if (seguro && metodo !== 'POST') {
      const q = new URLSearchParams(u.search); q.delete('select'); q.delete('columns')
      op.antes = await pedir(op, 'GET', q.toString())
    } else if (u.searchParams.has('on_conflict')) { // upsert: si la fila ya existía es una edición
      op.antes = await pedir(op, 'GET', `${llave}=eq.${encodeURIComponent(cuerpo[llave])}`)
      if (op.antes.length) op.metodo = 'PATCH'
    }
    op.cols = metodo === 'DELETE' ? [] : Object.keys(lista(cuerpo)[0] ?? {})
  } catch { seguro = false } // nunca frena el guardado: solo no se ofrece deshacer

  if (!seguro) {
    const res = await fetch(input, init)
    if (res.ok) anotar(null, inicio)
    return res
  }
  // Pide de vuelta la fila completa: da el id de lo nuevo y cómo quedó lo editado
  u.searchParams.set('select', '*')
  headers.set('Prefer', [...(headers.get('Prefer') ?? '').split(',').filter((p) => p && !p.includes('return=')), 'return=representation'].join(','))
  const res = await fetch(u.toString(), { ...init, headers })
  if (!res.ok) return res
  try {
    op.despues = lista(await res.clone().json())
    if (!op.despues.length) return res // no tocó ninguna fila
    if (op.metodo === 'DELETE') op.despues = []
    else if (op.metodo === 'PATCH' && op.antes.length !== op.despues.length) throw new Error('faltan filas')
    anotar(op, inicio)
  } catch { anotar(null, inicio) }
  return res
}

const CAMBIO_OTRO = 'Ese registro cambió después; no se deshizo nada'
let enCurso = false

// Devuelve true si deshizo, false si no había nada. Lanza Error con mensaje para mostrar.
export async function deshacer() {
  const g = ultimaAccion()
  if (!g || enCurso) return false
  enCurso = true
  try {
    if (!g.revisada) { // antes de escribir nada: que nadie haya tocado esas filas después
      const vistas = new Set()
      for (const op of [...g.ops].reverse()) for (const f of op.despues) {
        const id = `${op.tabla}/${f[op.llave]}`
        if (vistas.has(id)) continue
        vistas.add(id)
        const [hoy] = await pedir(op, 'GET', `${op.llave}=eq.${encodeURIComponent(f[op.llave])}`)
        if (!hoy || op.cols.some((c) => JSON.stringify(hoy[c]) !== JSON.stringify(f[c]))) {
          acciones = acciones.filter((a) => a !== g)
          throw new Error(CAMBIO_OTRO)
        }
      }
      g.revisada = true
    }
    while (g.ops.length) {
      const op = g.ops.at(-1)
      if (op.metodo === 'DELETE') await pedir(op, 'POST', '', op.antes)
      else if (op.metodo === 'POST') {
        const ids = op.despues.map((f) => encodeURIComponent(f[op.llave])).join(',')
        if ((await pedir(op, 'DELETE', `${op.llave}=in.(${ids})`)).length !== op.despues.length) throw new Error('No se pudo deshacer (sin permiso de borrado)')
      } else for (const f of op.antes) {
        const previo = Object.fromEntries(op.cols.filter((c) => c in f).map((c) => [c, f[c]]))
        if (!(await pedir(op, 'PATCH', `${op.llave}=eq.${encodeURIComponent(f[op.llave])}`, previo)).length) throw new Error('No se pudo deshacer (sin permiso de edición)')
      }
      g.ops.pop()
    }
    acciones = acciones.filter((a) => a !== g)
    return true
  } catch (e) {
    g.fin = Date.now() // si se cortó la señal, da otros 30 s para reintentar
    throw e.name === 'TimeoutError' || e instanceof TypeError ? new Error('Sin conexión: vuelve a intentar') : e
  } finally { enCurso = false }
}
