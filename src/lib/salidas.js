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
