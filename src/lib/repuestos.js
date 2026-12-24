// Código de repuesto sin guiones iniciales ni espacios (GDS trae códigos como "-21693755")
export const normCodigo = (v) => (v == null ? '' : String(v)).trim().replace(/^[-\s]+/, '').replace(/\s+/g, '')

// Cruce críticos → GDS por código normalizado; si hay varias filas, la de más stock
export function cruzarCriticos(criticos, gds) {
  const idx = new Map()
  for (const g of gds) {
    const prev = idx.get(g.codigo_norm)
    if (!prev || g.stock_gds > prev.stock_gds) idx.set(g.codigo_norm, g)
  }
  return criticos.map(c => {
    const g = idx.get(c.part_number)
    return { ...c, gds: g ?? null, precio: g?.precio_usd ?? null, stock: g?.stock_gds ?? 0, ubicacion: g?.ubicacion ?? null }
  })
}

export const plano = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()

// Tipo de llanta por lo que dice el texto. Las guías las nombran distinto que la SOLPED ("LLANTA 12.00-20PR BKT … POS (TRACCION MINERA)")
const AMARILLA = /MOTONIVELAD|MINICARGADOR/
export const TIPOS_LLANTA = {
  delantero: { titulo: 'DELANTEROS', pedido: 'LLANTA DELANTERA', es: (t) => /DELANTER/.test(t) && !AMARILLA.test(t) },
  posterior: { titulo: 'POSTERIORES', pedido: 'LLANTA POSTERIOR', es: (t) => /POSTE+RIOR|\bPOS\b|TRACCION/.test(t) && !AMARILLA.test(t) },
  motoniveladora: { titulo: 'MOTONIVELADORA', pedido: 'LLANTA 14.00-24 MOTONIVELADORA', es: (t) => /MOTONIVELAD/.test(t) },
  minicargador: { titulo: 'MINICARGADOR', pedido: 'LLANTA MINICARGADOR 12X16.5', es: (t) => /MINICARGADOR/.test(t) },
}
// Con o sin el código delante: "LLVOD12X20 - LLANTA DELANTERA"
export const esLlanta = (desc, tipo) => { const t = plano(desc); return /^\W*(\S*\d\S*[\s-]+)?(LLANTA|NEUMATICO)S?\b/.test(t) && TIPOS_LLANTA[tipo].es(t) }
export const tipoLlanta = (desc) => Object.keys(TIPOS_LLANTA).find((t) => esLlanta(desc, t))

export const usd = (n) => n == null ? '—' : `$${Number(n).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
