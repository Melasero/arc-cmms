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
  const imgs = wsC ? imagenesPorFila(wb, HOJA_CRITICOS) : new Map()
  if (wsC) for (const r of filas(XLSX, wsC)) {
    const part_number = normCodigo(r.C)
    if (!part_number) continue
    criticos.set(part_number, {
      part_number, contrato: txt(r.A) || null, prefijo: txt(r.B) || null,
      descripcion: txt(r.D), grupo_funcion: txt(r.F) || null,
      // ruta dentro del zip; al importar se reemplaza por la ruta en Storage
      imagen: imgs.get(r.__rowNum__ + 1) ?? criticos.get(part_number)?.imagen ?? null,
    })
  }
  return { gds: wsG ? [...gds.values()] : null, criticos: wsC ? [...criticos.values()] : null }
}

// ── Imágenes incrustadas (requiere XLSX.read(..., { bookFiles: true })) ──
const leer = (wb, p) => { const f = wb.files?.[p]; return f ? new TextDecoder().decode(f.content) : '' }
const resolver = (base, target) => {
  if (target.startsWith('/')) return target.slice(1)
  const partes = base.split('/').slice(0, -1)
  for (const seg of target.split('/')) seg === '..' ? partes.pop() : partes.push(seg)
  return partes.join('/')
}
const rels = (wb, p) => {
  const i = p.lastIndexOf('/')
  const xml = leer(wb, `${p.slice(0, i)}/_rels/${p.slice(i + 1)}.rels`)
  return Object.fromEntries([...xml.matchAll(/<Relationship\b[^>]*>/g)].map(([t]) => [
    t.match(/Id="([^"]+)"/)[1], { target: resolver(p, t.match(/Target="([^"]+)"/)[1]), type: t.match(/Type="([^"]+)"/)[1] }]))
}

// Fila (1-based) → ruta del archivo de imagen en el zip. Cubre imágenes flotantes ancladas
// a la celda y las "imagen en celda" de Excel 365 (richData).
export function imagenesPorFila(wb, hoja) {
  const out = new Map()
  const idx = wb.SheetNames.indexOf(hoja)
  const rid = [...leer(wb, 'xl/workbook.xml').matchAll(/<sheet\b[^>]*r:id="([^"]+)"/g)][idx]?.[1]
  const sheetPath = rid && rels(wb, 'xl/workbook.xml')[rid]?.target
  if (!sheetPath) return out

  // 1) dibujos anclados
  for (const r of Object.values(rels(wb, sheetPath)).filter(r => r.type.endsWith('/drawing'))) {
    const dRels = rels(wb, r.target)
    for (const [anc] of leer(wb, r.target).matchAll(/<xdr:(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g)) {
      const fila = anc.match(/<xdr:from>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/)?.[1]
      const emb = anc.match(/r:embed="([^"]+)"/)?.[1]
      if (fila != null && emb && dRels[emb] && !out.has(+fila + 1)) out.set(+fila + 1, dRels[emb].target)
    }
  }

  // 2) imagen en celda: vm → metadata → rich value → richValueRel → media
  const rvb = [...leer(wb, 'xl/metadata.xml').matchAll(/<xlrd:rvb i="(\d+)"/g)].map(m => +m[1])
  const vmBk = [...(leer(wb, 'xl/metadata.xml').match(/<valueMetadata[\s\S]*?<\/valueMetadata>/)?.[0] ?? '').matchAll(/<rc [^>]*v="(\d+)"/g)].map(m => +m[1])
  const rv = [...leer(wb, 'xl/richData/rdrichvalue.xml').matchAll(/<rv\b[^>]*>\s*<v>(\d+)<\/v>/g)].map(m => +m[1])
  const relIds = [...leer(wb, 'xl/richData/richValueRel.xml').matchAll(/<rel r:id="([^"]+)"/g)].map(m => m[1])
  const rvRels = rels(wb, 'xl/richData/richValueRel.xml')
  for (const [, celda, vm] of leer(wb, sheetPath).matchAll(/<c r="[A-Z]+(\d+)"[^>]*\bvm="(\d+)"/g)) {
    const fm = vmBk[+vm - 1] ?? +vm - 1
    const target = rvRels[relIds[rv[rvb[fm]]]]?.target
    if (target && !out.has(+celda)) out.set(+celda, target)
  }
  return out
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
