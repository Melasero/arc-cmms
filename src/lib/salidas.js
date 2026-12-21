// Vale de salida de almacén: lectura de la foto con Gemini y cruce con el catálogo del almacén
import { geminiJSON, normalizeEquipmentCode } from './disponibilidad'
import { normCodigo } from './repuestos'

// Clave con la que se guarda cómo escriben un repuesto ("Foco  H-7" → "foco h 7")
export const textoAlias = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim()

export const normEquipo = (v) => {
  const s = String(v ?? '').trim()
  return s ? normalizeEquipmentCode(s.replace(/^(\d{1,3})$/, 'ARC-$1')) : ''
}

export const filaVacia = () => ({ codigo: '', descripcion: '', solicitado: '', despachado: '', devuelto: '', um: 'UND', equipo: '', mecanico: '', candidatos: [], texto: '' })

const prompt = (catalogo) => `Lee la foto de un vale de salida de almacén manuscrito de una flota de volquetes mineros
(cabecera "American Rent a Car", unidad de negocio ANDAYCHAGUA). Cabecera: N° de vale impreso (ej. 001148),
FECHA DD/MM/AA (15/12/26 = 2026-12-15) y N° REQUERIMIENTO. Columnas: Item, Código, N° Parte, Descripción,
CANT. Solic., CANT. Despach., U.M., C. Costo, Equipo, Dev., Observaciones (ahí va el nombre del mecánico que lo sacó).
Los equipos se escriben "ARC-27", "ARC 05", "27"; a veces "Tolva" o "Tractor". Casi nunca escriben el código.
Catálogo del almacén, una línea por repuesto "código | descripción":
${catalogo}
Para cada fila escrita busca en el catálogo el repuesto que corresponde a la descripción (considera sinónimos y abreviaturas:
foco = lámpara, faro pirata = faro auxiliar/neblinero, perno = tornillo, etc.). Devuelve hasta 3 códigos del catálogo, del más
probable al menos probable, y "seguro": true solo si el primero es claramente el mismo repuesto. Si nada corresponde, [].
Devuelve SOLO este JSON:
{"vale":"texto o null","fecha":"YYYY-MM-DD o null","requerimiento":"texto o null",
"filas":[{"codigo":"código o N° de parte escrito, o null","descripcion":"texto tal cual","solicitado":number|null,"despachado":number|null,
"um":"texto o null","equipo":"texto o null","devolucion":number|null,"mecanico":"texto o null","candidatos":["código del catálogo"],"seguro":boolean}]}
No inventes filas que no estén escritas.`

// ── Reporte de salidas ──
export const isoDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Semana (lunes a domingo) o mes que contiene `dia` (YYYY-MM-DD); mover = -1/+1 para el periodo anterior/siguiente
export function rangoPeriodo(tipo, dia, mover = 0) {
  const d = new Date(dia + 'T00:00:00')
  if (tipo === 'mes') {
    const a = new Date(d.getFullYear(), d.getMonth() + mover, 1)
    return { desde: isoDia(a), hasta: isoDia(new Date(a.getFullYear(), a.getMonth() + 1, 0)) }
  }
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7 * mover)
  const h = new Date(d)
  h.setDate(d.getDate() + 6)
  return { desde: isoDia(d), hasta: isoDia(h) }
}

// Vales no anulados entre desde y hasta (inclusive), opcionalmente de un solo equipo.
// ranking = repuestos de más a menos unidades netas (despachado − devuelto), con clase ABC (A = 80 % de las unidades)
// porEquipo = qué equipos consumen más; porDia = unidades por día. Solo lectura: no toca el stock.
export function resumenSalidas(salidas, desde, hasta, equipo = null) {
  const lineas = []
  for (const s of salidas) {
    const fecha = s.fecha ?? s.created_at?.slice(0, 10)
    if (s.anulado || !fecha || fecha < desde || fecha > hasta) continue
    for (const i of s.items ?? []) {
      const eq = i.equipo?.trim() || 'SIN EQUIPO'
      if (!equipo || eq === equipo) lineas.push({ ...i, equipo: eq, fecha, vale: s.vale, neto: (Number(i.despachado) || 0) - (Number(i.devuelto) || 0) })
    }
  }
  const grupos = new Map(), equipos = new Map(), dias = new Map()
  for (const l of lineas) {
    const k = l.codigo_norm || textoAlias(l.descripcion)
    const g = grupos.get(k) ?? { clave: k, codigo_norm: l.codigo_norm ?? '', codigo: l.codigo ?? '', descripcion: l.descripcion ?? '', um: l.um ?? '', cantidad: 0, vales: new Set(), porEquipo: new Map() }
    g.cantidad += l.neto
    g.vales.add(l.vale)
    g.porEquipo.set(l.equipo, (g.porEquipo.get(l.equipo) ?? 0) + l.neto)
    grupos.set(k, g)
    const e = equipos.get(l.equipo) ?? { equipo: l.equipo, unidades: 0, vales: new Set(), repuestos: new Set() }
    e.unidades += l.neto
    e.vales.add(l.vale)
    e.repuestos.add(k)
    equipos.set(l.equipo, e)
    dias.set(l.fecha, (dias.get(l.fecha) ?? 0) + l.neto)
  }
  const ranking = [...grupos.values()]
    .map((g) => ({ ...g, vales: g.vales.size, porEquipo: [...g.porEquipo].map(([equipo, cantidad]) => ({ equipo, cantidad })).sort((a, b) => b.cantidad - a.cantidad),
      equipos: [...g.porEquipo.keys()].filter((e) => e !== 'SIN EQUIPO').sort() }))
    .sort((a, b) => b.cantidad - a.cantidad || a.descripcion.localeCompare(b.descripcion))
  const unidades = lineas.reduce((t, l) => t + l.neto, 0)
  let acum = 0
  for (const g of ranking) { g.abc = acum < 0.8 * unidades ? 'A' : acum < 0.95 * unidades ? 'B' : 'C'; acum += Math.max(0, g.cantidad) }
  // un punto por día del rango (con 0 si no hubo salidas) para que la tendencia no salte días; hasta 1 año
  const porDia = []
  for (let d = new Date(desde + 'T00:00:00'); isoDia(d) <= hasta && porDia.length < 366; d.setDate(d.getDate() + 1)) porDia.push({ fecha: isoDia(d), unidades: dias.get(isoDia(d)) ?? 0 })
  lineas.sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.vale).localeCompare(String(b.vale)))
  return {
    lineas, ranking, porDia, unidades,
    porEquipo: [...equipos.values()].map((e) => ({ ...e, vales: e.vales.size, repuestos: e.repuestos.size })).sort((a, b) => b.unidades - a.unidades),
    vales: new Set(lineas.map((l) => l.vale)).size,
    equipos: [...equipos.keys()].filter((e) => e !== 'SIN EQUIPO').length,
  }
}

// items: repuestos del almacén [{ codigo_norm, descripcion }]; alias: { texto: codigo_norm }
export async function extraerVale(apiKey, file, items, alias) {
  const porNorm = new Map(items.map((i) => [i.codigo_norm, i]))
  const catalogo = items.map((i) => `${i.codigo_norm} | ${i.descripcion}`).join('\n')
  const j = await geminiJSON(apiKey, prompt(catalogo), [file])
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '' : String(Number(v)))
  return {
    vale: j.vale ? String(j.vale).trim() : '',
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(j.fecha ?? '') ? j.fecha : null,
    requerimiento: j.requerimiento ? String(j.requerimiento).trim() : '',
    filas: (j.filas ?? []).map((f) => {
      const texto = String(f.descripcion ?? '').trim()
      const candidatos = [...new Set((f.candidatos ?? []).map(normCodigo))].filter((c) => porNorm.has(c))
      const escrito = normCodigo(f.codigo ?? '')
      // orden de confianza: código escrito > nombre ya aprendido > la IA está segura
      const elegido = porNorm.has(escrito) ? escrito : alias[textoAlias(texto)] ?? (f.seguro ? candidatos[0] : null)
      const it = elegido && porNorm.get(elegido)
      const solic = num(f.solicitado)
      return {
        ...filaVacia(),
        codigo: it ? it.codigo : '', descripcion: it ? it.descripcion : texto, texto,
        candidatos: it ? [] : candidatos,
        solicitado: solic, despachado: num(f.despachado) || solic, devuelto: num(f.devolucion),
        um: f.um ? String(f.um).toUpperCase() : 'UND', equipo: normEquipo(f.equipo), mecanico: String(f.mecanico ?? '').trim(),
      }
    }),
  }
}
