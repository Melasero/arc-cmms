// Lectura del Excel de repuestos (hojas ALMACEN GDS y REPUESTOS CRITICOS PARA 1 VOL, encabezados en fila 2)
export const HOJA_GDS = 'ALMACEN GDS'
export const HOJA_CRITICOS = 'REPUESTOS CRITICOS PARA 1 VOL'

const txt = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim())
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
export const normCodigo = (v) => txt(v).replace(/^[-\s]+/, '').replace(/\s+/g, '')

// filas desde la fila 3, con claves = letra de columna
const filas = (XLSX, ws) => XLSX.utils.sheet_to_json(ws, { header: 'A', range: 2, defval: null })

export function parseWorkbook(XLSX, wb) {
  const wsG = wb.Sheets[HOJA_GDS]
  const wsC = wb.Sheets[HOJA_CRITICOS]
  if (!wsG && !wsC) throw new Error(`El Excel no tiene la hoja "${HOJA_GDS}" ni "${HOJA_CRITICOS}"`)

  const gds = new Map()
  if (wsG) for (const r of filas(XLSX, wsG)) {
    const codigo = txt(r.J)
    if (!codigo) continue
    const franquicia = txt(r.I)
    // la clave (franquicia, codigo) se repite a veces: queda la última fila
    gds.set(`${franquicia}|${codigo}`, {
      franquicia, codigo, codigo_norm: normCodigo(codigo), descripcion: txt(r.K),
      stock_gds: num(r.L), en_pedido: num(r.M), stock_asignado: num(r.N),
      precio_usd: num(r.P), ubicacion: txt(r.Q) || null,
    })
  }

  const criticos = new Map()
  if (wsC) for (const r of filas(XLSX, wsC)) {
    const part_number = normCodigo(r.C)
    if (!part_number) continue
    criticos.set(part_number, {
      part_number, contrato: txt(r.A) || null, prefijo: txt(r.B) || null,
      descripcion: txt(r.D), grupo_funcion: txt(r.F) || null,
    })
  }
  return { gds: wsG ? [...gds.values()] : null, criticos: wsC ? [...criticos.values()] : null }
}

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
