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

// Una fila por ítem; sirve para una SOLPED o para todas
export function excelSolpeds(lista, archivo) {
  return guardar([{
    sheet: 'SOLPED',
    data: [
      ['N° SOLPED', 'Fecha', 'Solicitante', 'Área', 'Unidad', 'Estado', 'Ítem', 'Categoría (equipo)', 'N° Parte', 'Descripción', 'Cantidad', 'U.M.', 'Marca', 'Atención'].map(B),
      ...lista.flatMap((x) => x.filas.map((f, i) => [
        String(x.numero ?? ''), dia(x.fecha), x.cabecera?.solicitante ?? '', x.cabecera?.area ?? '', x.cabecera?.unidad ?? '',
        x.cabecera?.emitida === false ? 'BORRADOR' : 'EMITIDA', i + 1, f.categoria ?? '', f.parte ?? '', f.descripcion ?? '', num(f.cantidad), f.um ?? '', f.marca ?? '', f.atencion ?? '',
      ])),
    ],
    columns: [{ width: 10 }, { width: 11 }, { width: 20 }, { width: 14 }, { width: 16 }, { width: 10 }, { width: 5 }, { width: 14 }, { width: 18 }, { width: 45 }, { width: 9 }, { width: 7 }, { width: 12 }, { width: 10 }],
  }], archivo)
}
