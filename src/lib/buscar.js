// Buscador global: junta todo el texto de un registro (incluye objetos anidados) sin tildes ni mayúsculas.
export const norm = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const dmy = { day: '2-digit', month: '2-digit', year: 'numeric' }
// fechas ISO también como dd/mm/aaaa (las de solo día sin pasar por zona horaria)
const fechaTxt = (v) => v.length > 10 ? new Date(v).toLocaleDateString('es-PE', dmy) : `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`
const valores = (v) => v == null ? []
  : typeof v === 'object' ? Object.values(v).flatMap(valores)
  : typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v) ? [v, fechaTxt(v)]
  : [v]

export const textoDe = (...partes) => norm(partes.flatMap(valores).join(' ').replace(/_/g, ' '))
// todas las palabras deben aparecer (en cualquier orden)
export const coincide = (texto, q) => norm(q).split(/\s+/).filter(Boolean).every(w => texto.includes(w))

// Filtro por día y turno (guardia): día 07:00–18:59 · noche 19:00–06:59 del día siguiente · sin turno = día calendario.
// La OT entra si se abrió, inició o cerró dentro de ese rango. Turno sin día = hoy.
export const hoyISO = () => new Date().toLocaleDateString('en-CA')
export function enTurno(o, dia, turno) {
  if (!dia && !turno) return true
  const base = new Date(`${dia || hoyISO()}T00:00`).getTime(), h = 3600e3
  const [ini, fin] = turno === 'dia' ? [base + 7 * h, base + 19 * h] : turno === 'noche' ? [base + 19 * h, base + 31 * h] : [base, base + 24 * h]
  return [o.fecha_apertura, o.fecha_inicio, o.fecha_cierre].some(f => { const t = f && new Date(f).getTime(); return t >= ini && t < fin })
}
