// Vida útil / frecuencia de cambio por equipo + repuesto, a partir de los vales. Solo lectura.
export const CORTE_VIDA = '2026-12-07' // antes de esta fecha casi no hay vales: daría huecos falsos

const DIA = 864e5
const dias = (a, b) => Math.round((new Date(b) - new Date(a)) / DIA)

// vales: salidas_almacen · alias: [{codigo_norm, alias_de}] · flota: Set de códigos de equipo
export function calcularVida(vales, alias = [], flota = new Set(), hoy = new Date().toISOString().slice(0, 10)) {
  const unido = new Map(alias.map((a) => [a.codigo_norm, a.alias_de]))
  const combos = new Map() // equipo|código → { equipo, codigo, descripcion, um, porDia: Map(fecha → neto) }
  let nVales = 0
  for (const v of vales ?? []) {
    if (v.anulado || !v.fecha || v.fecha < CORTE_VIDA) continue
    nVales++
    for (const l of v.items ?? []) {
      const equipo = String(l.equipo ?? '').trim().toUpperCase()
      const cod = unido.get(l.codigo_norm) ?? l.codigo_norm
      if (!equipo || !cod) continue // líneas sin equipo no cuentan
      const k = `${equipo}|${cod}`
      const c = combos.get(k) ?? { equipo, codigo: cod, codigoVisible: l.codigo, descripcion: l.descripcion, um: l.um, porDia: new Map() }
      c.porDia.set(v.fecha, (c.porDia.get(v.fecha) ?? 0) + (Number(l.despachado) || 0) - (Number(l.devuelto) || 0))
      combos.set(k, c)
    }
  }
  const filas = []
  for (const c of combos.values()) {
    const fechas = [...c.porDia].filter(([, n]) => n > 0).map(([f]) => f).sort() // mismo día = un cambio
    if (fechas.length < 2) continue
    const total = [...c.porDia.values()].reduce((s, n) => s + n, 0)
    const ultimo = fechas.at(-1)
    filas.push({
      ...c, porDia: undefined, cambios: fechas.length, total, ultimo, desdeUltimo: dias(ultimo, hoy),
      intervalo: dias(fechas[0], ultimo) / (fechas.length - 1),
      taller: c.equipo === 'TALLER', enFlota: flota.has(c.equipo),
    })
  }
  // Promedio de flota por repuesto: solo equipos (sin TALLER); alerta si hay ≥2 equipos y va a menos de la mitad
  const porCod = new Map()
  for (const f of filas) if (!f.taller) porCod.set(f.codigo, [...(porCod.get(f.codigo) ?? []), f.intervalo])
  for (const f of filas) {
    const xs = porCod.get(f.codigo) ?? []
    f.nEquipos = xs.length
    f.promFlota = xs.length >= 2 ? xs.reduce((s, x) => s + x, 0) / xs.length : null
    f.rapido = !f.taller && f.promFlota != null && f.intervalo < f.promFlota / 2
  }
  return { filas: filas.sort((a, b) => b.rapido - a.rapido || a.intervalo - b.intervalo), nVales }
}
