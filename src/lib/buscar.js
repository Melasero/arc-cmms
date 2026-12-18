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
