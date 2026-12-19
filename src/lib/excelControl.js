// Excel del Centro de Control. Solo exporta lo que ya está calculado en pantalla; no lee ni escribe la base.
const pad = (n) => String(n).padStart(2, '0')
export const sello = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`

// hojas: [{ sheet, filas: [[encabezados], ...filas] }] · la primera fila va en negrita
export async function bajarExcel(hojas, archivo) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const celda = (v) => (v == null || v === '' ? null : { value: typeof v === 'number' ? v : String(v) })
  const ok = hojas.filter((h) => h?.filas?.length)
  await writeExcelFile(ok.map(({ sheet, filas }) => {
    const ancho = Math.max(...filas.map((f) => f.length))
    return {
      sheet,
      data: filas.map((f, i) => f.map((v) => (i === 0 && v != null ? { value: String(v), fontWeight: 'bold' } : celda(v)))),
      columns: Array.from({ length: ancho }, (_, c) => ({ width: Math.min(60, Math.max(10, ...filas.map((f) => String(f[c] ?? '').length + 2))) })),
      stickyRowsCount: 1,
    }
  })).toFile(archivo)
}
