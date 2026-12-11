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

export const usd = (n) => n == null ? '—' : `$${Number(n).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
