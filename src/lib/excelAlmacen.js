// Descargas a Excel del almacén y de las SOLPED. Solo lee: no toca el stock.
const B = (value) => ({ value, fontWeight: 'bold' })
const dia = (s) => (s ? new Date(String(s).slice(0, 10) + 'T00:00:00Z') : null)
const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? v ?? null : Number(v))
const hoy = () => new Date().toLocaleDateString('en-CA')
const estado = (f) => (f.stock <= 0 ? 'SIN STOCK' : f.minimo > 0 && f.stock <= f.minimo ? 'BAJO MÍNIMO' : 'CON STOCK')

async function guardar(hojas, archivo) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  await writeExcelFile(hojas.map((h) => ({ ...h, stickyRowsCount: 1, dateFormat: 'dd/mm/yyyy' }))).toFile(archivo)
}

// Kardex: ingresos (guías) y salidas (vales) en orden de fecha, con stock antes/después
export function movimientos(ingresos, salidas) {
  const ing = ingresos.flatMap((g) => (g.items ?? []).map((i) => ({
    fecha: g.fecha, orden: g.created_at, tipo: 'INGRESO', doc: g.guia, codigo: i.codigo || i.codigo_norm, descripcion: i.descripcion,
    entra: num(i.cantidad), sale: null, antes: i.antes, despues: i.despues, equipo: null, mecanico: null, obs: i.nuevo ? 'Repuesto nuevo en almacén' : '',
  })))
  const sal = salidas.flatMap((s) => (s.items ?? []).map((i) => {
    const neto = (Number(i.despachado) || 0) - (Number(i.devuelto) || 0)
    const obs = s.anulado ? 'VALE ANULADO' : i.antes == null ? 'No estaba en almacén' : neto > i.antes ? 'Salió más de lo que había (stock quedó en 0)' : ''
    return {
      fecha: s.fecha, orden: s.created_at, tipo: 'SALIDA', doc: s.vale, codigo: i.codigo || i.codigo_norm, descripcion: i.descripcion,
      entra: null, sale: neto, antes: i.antes, despues: i.despues, equipo: i.equipo, mecanico: i.mecanico, obs,
    }
  }))
  return [...ing, ...sal].sort((a, b) => String(a.fecha ?? '').localeCompare(String(b.fecha ?? '')) || String(a.orden ?? '').localeCompare(String(b.orden ?? '')))
}

export function excelAlmacen(items, ingresos, salidas) {
  const revisar = [
    ...items.filter((f) => f.stock < 0).map((f) => ['Stock negativo', f]),
    ...items.filter((f) => f.stock > 0 && !f.ubicacion).map((f) => ['Con stock y sin ubicación', f]),
    ...items.filter((f) => f.critico && f.stock <= 0).map((f) => ['Crítico sin stock', f]),
  ]
  const mov = movimientos(ingresos, salidas)
  return guardar([
    {
      sheet: 'Inventario',
      data: [
        ['Código', 'Descripción', 'Ubicación', 'Stock', 'Mínimo', 'Estado', 'Crítico'].map(B),
        ...items.map((f) => [f.codigo ?? '', f.descripcion ?? '', f.ubicacion ?? '', num(f.stock), f.minimo > 0 ? f.minimo : null, estado(f), f.critico ? 'SÍ' : '']),
      ],
      columns: [{ width: 18 }, { width: 50 }, { width: 12 }, { width: 9 }, { width: 9 }, { width: 13 }, { width: 8 }],
    },
    {
      sheet: 'Por revisar',
      data: [
        ['Problema', 'Código', 'Descripción', 'Ubicación', 'Stock'].map(B),
        ...revisar.map(([p, f]) => [p, f.codigo ?? '', f.descripcion ?? '', f.ubicacion ?? '', num(f.stock)]),
      ],
      columns: [{ width: 26 }, { width: 18 }, { width: 50 }, { width: 12 }, { width: 9 }],
    },
    {
      sheet: 'Movimientos',
      data: [
        ['Fecha', 'Tipo', 'Guía / Vale', 'Código', 'Descripción', 'Entra', 'Sale', 'Stock antes', 'Stock después', 'Equipo', 'Mecánico', 'Observación'].map(B),
        ...mov.map((m) => [dia(m.fecha), m.tipo, String(m.doc ?? ''), m.codigo ?? '', m.descripcion ?? '', m.entra, m.sale, m.antes ?? null, m.despues ?? null, m.equipo ?? '', m.mecanico ?? '', m.obs]),
      ],
      columns: [{ width: 11 }, { width: 9 }, { width: 14 }, { width: 18 }, { width: 45 }, { width: 7 }, { width: 7 }, { width: 11 }, { width: 13 }, { width: 10 }, { width: 22 }, { width: 40 }],
    },
  ], `almacen_${hoy()}.xlsx`)
}

// Hoja de una SOLPED con el mismo formato que el PDF de logística (9 columnas A–I, todo con borde)
const AZ = '#9bc2e6', GR = '#d9d9d9'
export function hojaSolped(x) {
  const h = x.cabecera ?? {}, fecha = h.fecha || x.fecha || ''
  const ff = fecha ? fecha.split('-').reverse().join('/') : ''
  const items = [...x.filas, {}] // queda una fila numerada en blanco, como el formato
  const pie = 11 + items.length // índice (base 0) de la fila después de los ítems
  const g = Array.from({ length: pie + 8 }, () => Array.from({ length: 9 }, () => ({ value: null, borderStyle: 'thin' })))
  const put = (r, c, value, st = {}, cs = 1, rs = 1) => {
    for (let i = r; i < r + rs; i++) for (let j = c; j < c + cs; j++) g[i][j] = null // celdas tapadas por la combinación
    g[r][c] = { value, borderStyle: 'thin', align: 'center', alignVertical: 'center', ...st, ...(cs > 1 && { columnSpan: cs }), ...(rs > 1 && { rowSpan: rs }) }
  }
  const gris = { backgroundColor: GR, fontWeight: 'bold' }, azul = { backgroundColor: AZ, fontWeight: 'bold' }, b = { fontWeight: 'bold' }
  put(0, 0, null, {}, 3, 5) // logo
  put(0, 3, null, {}, 5); put(0, 8, null, {}, 1, 9)
  put(1, 3, `REGISTRO LOGISTICA - ARC - ${fecha.slice(0, 4)}`, { backgroundColor: GR }, 5)
  put(2, 3, `SOLICITUD DE PEDIDO ${x.numero ?? ''} REG-LOGC-${fecha.slice(0, 4)}`, { fontSize: 18, fontWeight: 'bold' }, 4, 3)
  put(2, 7, 'Versión: 003'); put(3, 7, 'Pág. 1 de 1'); put(4, 7, 'REV-DIC23-OP', b)
  put(5, 0, 'SOLICITANTE', gris, 2, 2); put(5, 2, h.solicitante ?? '', b, 3, 2)
  put(5, 5, 'FECHA', gris, 1, 2); put(5, 6, 'UNIDAD OPERATIVA', { ...gris, wrap: true }, 1, 2); put(5, 7, 'REGISTRO', gris, 1, 2)
  put(7, 0, 'AREA', gris, 2, 2); put(7, 2, h.area ?? '', b, 3, 2)
  put(7, 5, ff, { ...b, fontSize: 12 }, 1, 2); put(7, 6, h.unidad ?? '', { ...b, fontSize: 14 }, 1, 2); put(7, 7, h.registro ?? '', b, 1, 2)
  put(9, 0, 'SOLICITUD DE REPUESTOS', azul, 9)
  ;['N°', 'PLACA O CATEGORIA DE PEDIDO', 'N° PARTE', 'DESCRIPCION DE REPUESTO', 'CANTD. SOLIC.', 'UNIDAD MEDIDA', 'DETALLES / MARCA', 'TIPO DE ATENCION', 'OBSERVACIONES /CONDICION'].forEach((t, c) => put(10, c, t, { ...b, wrap: true, ...(c === 0 && { height: 33 }) }))
  items.forEach((f, i) => {
    const r = 11 + i
    put(r, 0, i + 1); put(r, 1, f.categoria ?? ''); put(r, 2, f.parte ?? ''); put(r, 3, f.descripcion ?? '', { align: 'left', wrap: true })
    put(r, 4, num(f.cantidad) ?? ''); put(r, 5, f.descripcion ? f.um ?? '' : '', {}); put(r, 6, f.marca ?? '')
    put(r, 7, f.descripcion ? f.atencion ?? '' : '', f.atencion === 'URGENTE' && f.descripcion ? { backgroundColor: '#ff0000', textColor: '#ffffff', fontWeight: 'bold' } : b)
    put(r, 8, f.obs ?? '', { align: 'left', wrap: true })
  })
  put(pie, 0, null, {}, 6); put(pie, 6, null, {}, 3)
  put(pie + 1, 0, 'SOLICITANTE', azul, 4); put(pie + 1, 4, null, azul, 3); put(pie + 1, 7, null, azul, 2)
  put(pie + 2, 0, 'V°B° LOGISTICA - UNIDAD OPERATIVA', b, 4); put(pie + 2, 4, 'V°B° JEFE DE AREA', b, 3); put(pie + 2, 7, 'V°B° RESIDENCIA', b, 2)
  put(pie + 3, 0, null, {}, 4, 4); put(pie + 3, 4, null, {}, 3, 4); put(pie + 3, 7, null, {}, 2, 4)
  put(pie + 7, 0, 'Firma y Sello', b, 4); put(pie + 7, 4, 'Firma y Sello', b, 3); put(pie + 7, 7, 'Firma y Sello', b, 2)
  return {
    sheet: `SOLPED ${x.numero ?? ''}`.slice(0, 31), data: g, orientation: 'landscape', showGridLines: false,
    columns: [{ width: 5 }, { width: 22 }, { width: 16 }, { width: 50 }, { width: 10 }, { width: 12 }, { width: 22 }, { width: 16 }, { width: 50 }],
  }
}

// Logo SVG → PNG para incrustarlo en el Excel (solo en el navegador)
async function logoPng(svg) {
  const img = new Image()
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/style="[^"]*"/, 'width="560" height="130"'))
  await img.decode()
  const cv = Object.assign(document.createElement('canvas'), { width: 1120, height: 260 })
  cv.getContext('2d').drawImage(img, 0, 0, 1120, 260)
  return new Promise((ok) => cv.toBlob(ok, 'image/png'))
}

// Una hoja por SOLPED con el formato del PDF; si son varias, primero una hoja "Lista" con todas las filas
export async function excelSolpeds(lista, archivo, logo, mejora) {
  const png = logo ? await logoPng(logo).catch(() => null) : null
  const pngK = mejora ? await fetch(mejora).then((r) => r.blob()).catch(() => null) : null
  const hojas = lista.map((x, i) => ({
    ...hojaSolped(x),
    sheet: `SOLPED ${x.numero ?? i + 1}${lista.slice(0, i).some((y) => y.numero === x.numero) ? ` (${i + 1})` : ''}`.slice(0, 31),
    images: [
      ...(png ? [{ content: png, contentType: 'image/png', width: 270, height: 63, dpi: 96, anchor: { row: 1, column: 1 }, offsetX: 12, offsetY: 18 }] : []),
      ...(pngK ? [{ content: pngK, contentType: 'image/png', width: 190, height: 146, dpi: 96, anchor: { row: 1, column: 9 }, offsetX: 80, offsetY: 8 }] : []),
    ],
  }))
  if (lista.length > 1) hojas.unshift({
    sheet: 'Lista',
    stickyRowsCount: 1,
    dateFormat: 'dd/mm/yyyy',
    data: [
      ['N° SOLPED', 'Fecha', 'Solicitante', 'Área', 'Unidad', 'Estado', 'Ítem', 'Categoría (equipo)', 'N° Parte', 'Descripción', 'Cantidad', 'U.M.', 'Marca', 'Atención', 'Observaciones'].map(B),
      ...lista.flatMap((x) => x.filas.map((f, i) => [
        String(x.numero ?? ''), dia(x.fecha), x.cabecera?.solicitante ?? '', x.cabecera?.area ?? '', x.cabecera?.unidad ?? '',
        x.cabecera?.emitida === false ? 'BORRADOR' : 'EMITIDA', i + 1, f.categoria ?? '', f.parte ?? '', f.descripcion ?? '', num(f.cantidad), f.um ?? '', f.marca ?? '', f.atencion ?? '', f.obs ?? '',
      ])),
    ],
    columns: [{ width: 10 }, { width: 11 }, { width: 20 }, { width: 14 }, { width: 16 }, { width: 10 }, { width: 5 }, { width: 14 }, { width: 18 }, { width: 45 }, { width: 9 }, { width: 7 }, { width: 12 }, { width: 10 }, { width: 40 }],
  })
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  await writeExcelFile(hojas, { fontFamily: 'Calibri', fontSize: 10 }).toFile(archivo)
}

// Historial de ajustes de stock (conteo físico / correcciones). Solo lee.
export function excelAjustes(lista, archivo) {
  const local = (t) => new Date(t)
  return guardar([{
    sheet: 'Ajustes',
    data: [
      ['Fecha', 'Hora', 'Código', 'Descripción', 'Antes', 'Físico', 'Diferencia', 'Motivo', 'Responsable'].map(B),
      ...lista.map((a) => [dia(local(a.created_at).toLocaleDateString('en-CA')), local(a.created_at).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
        a.codigo ?? '', a.descripcion ?? '', num(a.stock_anterior), num(a.stock_fisico), num(a.diferencia), (a.conteo?.startsWith('Unión') ? `${a.motivo} · ${a.conteo}` : a.motivo ?? ''), a.responsable ?? '']),
    ],
    columns: [{ width: 11 }, { width: 7 }, { width: 18 }, { width: 45 }, { width: 8 }, { width: 8 }, { width: 10 }, { width: 20 }, { width: 20 }],
  }], archivo)
}
