// Motor predictivo del Plan de acción (puro, sin base de datos). Todo sale de lo que se reporta:
// más reportes de un componente en un equipo = más riesgo; si deja de fallar, el riesgo baja solo.
import { REGLAS, norm, textoOT } from './fallasRecurrentes.js'

export const dif = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
export const sumar = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10)
export const dia = (ts) => (String(ts).length === 10 ? ts : new Date(ts).toLocaleDateString('sv')) // sin hora se deja igual: Date la correría un día

// peso: 3 = para el equipo o es de seguridad · 2 = lo limita · 1 = puede esperar
// donde: guardia = se hace en el cambio de guardia sin entrar a taller · engrase = parada semanal · pm = trabajo largo
const c = (nombre, peso, donde, quien, re, accion, linea) => ({ nombre, peso, donde, quien, linea, accion, es: typeof re === 'function' ? re : (t) => re.test(t) })
// La luz de freno es eléctrica, no para el volquete; si es el testigo del tablero sí puede ser el freno
const LUZ_FRENO = /\b(luz|luces|focos?|faros?) (posterior(es)? )?(del? )?frenos?\b(?!.*\b(tablero|testigo))/g
export const COMPONENTES = {
  frenos: c('Frenos', 3, 'engrase', 'Mecánico', (t) => /\bfrenos?\b(?! de(l)? motor)|\btambor(es)?\b|\bmatraca|barra sensible|sensor de carga|recalent\w* de rueda/.test(t.replace(LUZ_FRENO, '')), 'Medir fajas y tambor, revisar pulmones y dejar regulado todo el eje, no una sola rueda'),
  direccion: c('Dirección', 3, 'engrase', 'Mecánico', /\bdireccion\b|\bservo\b|\bbarra (corta|larga)\b/, 'Medir juego de barras y terminales, revisar aceite: si hay limaduras, cambiar servo o caja'),
  ruedas: c('Mangueta, rodajes y espárragos', 3, 'pm', 'Mecánico', /\bmangueta|\bbocamasa|\brodajes?\b|\besparragos?\b|\bcubos?\b/, 'Levantar y medir juego de rodajes y mangueta; torquear o cambiar espárragos', 'blanca'),
  llantas: c('Llantas', 3, 'guardia', 'Llantero', REGLAS.llantas, 'Medir presión y cocada, buscar cortes; cambiar antes de bajar si no llega a la próxima parada'),
  potencia: c('Potencia de motor', 3, 'engrase', 'Mecánico de motor', (t) => REGLAS.potencia(t) && !(/radiador|recalent|temperatura/.test(t) && !/potencia|fuerza|turbo|intercooler|humo/.test(t)), 'Leer códigos, probar presión de admisión, mangueras, intercooler y filtros antes de cambiar piezas'),
  refrigeracion: c('Refrigeración', 3, 'engrase', 'Mecánico de motor', /\bradiador|\brefrigerante|\btermostato|bomba de agua|\bventilador|(motor|equipo) .{0,20}recalent|recalent.{0,20}motor|temperatura de(l)? motor/, 'Probar presión del sistema, lavar radiador y cambiar mangueras o abrazaderas con fuga'),
  aire: c('Aire: compresor y APM', 3, 'engrase', 'Mecánico', /fugas? de aire|\bapm\b|\bcompresora?\b(?! ?(de )?(a\/?c\b|aire acond))|manguera de aire|tanques? de aire|secador de aire/, 'Medir tiempo de carga, revisar carbón en la línea de descarga y estado del filtro secador'),
  arranque: c('Arranque y carga', 3, 'engrase', 'Electricista', /\bbaterias?\b|\bbornes?\b|\balternador|\barrancador|no (arranca|enciende|prende)\b/, 'Medir carga del alternador y caída en el arranque; limpiar bornes y masas'),
  transmision: c('Embrague, caja y cardán', 3, 'pm', 'Mecánico', /\bembrague|\bcaja de cambio|\bpalanca de cambio|\btransmision\b|\bdiferencial|\bcardan|\bcruceta|\bsemieje/, 'Revisar crucetas y soporte de cardán, nivel de caja y desgaste de embrague'),
  tolva: c('Tolva y levante', 2, 'engrase', 'Soldador y mecánico', /\btolva|\bcompuerta|\blora\b|toma (de )?fuerza/, 'Revisar pines, bocinas y compuerta; probar el levante', 'blanca'),
  suspension: c('Muelles y suspensión', 2, 'engrase', 'Mecánico', (t) => REGLAS.suspension(t) || /\bbogg?(ui?|ie?)\b|\bbugg?ie\b|barra de reaccion/.test(t), 'Ajustar abrazaderas y revisar hojas, grilletes y amortiguadores'),
  estructura: c('Chasís y fisuras', 2, 'pm', 'Soldador', /\bfisura|\bsoldadura|\bsoldar\b|\bsoldo\b|\bchasis\b|\bbastidor/, 'Limpiar, marcar la fisura completa y reforzar; torquear pernos de bastidor'),
  abs: c('ABS', 2, 'engrase', 'Mecánico de frenos', REGLAS.abs, 'Limpiar aro dentado, medir sensor y luz; corregir juego de rodaje antes de cambiar el sensor', 'blanca'),
  aceite: c('Fugas y consumo de aceite', 2, 'engrase', 'Mecánico', /fugas? de (aceite|hidrolina|atf)|\bcarter\b|\bretene?s?\b|(aumento|relleno|rellena|llenar|completo|completar|agrego).{0,25}(aceite|atf|hidrolina)/, 'Ubicar la fuga y cambiar el sello; no seguir solo rellenando'),
  motor: c('Soportes y empaques de motor', 2, 'pm', 'Mecánico de motor', /soportes? de(l)? motor|\bculata\b|\bbalancin|\bculatin/, 'Revisar soportes, empaques y ruidos junto con la calibración'),
  combustible: c('Combustible', 2, 'engrase', 'Mecánico', /filtro (de |separador )?(petroleo|combustible)|fugas? de (petroleo|combustible)|tanque de (petroleo|combustible)|\bflejes?\b/, 'Cambiar filtros, drenar agua y ajustar flejes del tanque'),
  adblue: c('AdBlue y escape', 2, 'engrase', 'Mecánico de motor', /\badblue|\burea\b|\bnox\b|\bcatalizador|\bescape\b|\bsilenciador|\bmonoxido|manta ignifuga/, 'Leer códigos, revisar dosificador, conexiones y fugas de escape', 'blanca'),
  faros: c('Faros y luces', 2, 'guardia', 'Electricista', REGLAS.faros, 'Medir voltaje, cambiar el conector por uno sellado y fijar el cable'),
  camara: c('Cámara', 2, 'guardia', 'Electricista', REGLAS.camara, 'Cambiar cámara, cable y conector como juego completo'),
  tablero: c('Cableado, fusibles y tablero', 1, 'guardia', 'Electricista', /\bfusible|\barnes\b|\btablero\b|\bcirculina|\bclaxon|\balarma|\bcorto ?circuito|\bcableado|(sistema|circuito|falla|problema)s? electric/, 'Buscar el corto o la masa suelta; no solo cambiar el fusible'),
  cabina: c('Cabina', 1, 'guardia', 'Mecánico', /\bcabina\b|\basiento|\bpuerta\b|\bparabrisas?\b|\bespejo|\bplumilla|\blimpiaparabrisa|\bcinturon/, 'Corregir en el cambio de guardia; amortiguadores y levante de cabina, en el PM'),
  climatizador: c('Aire acondicionado', 1, 'engrase', 'Electricista', /aire acondicionado|\ba\/c\b|compresor (de )?ac\b/, 'Medir gas y buscar la fuga antes de recargar'),
  cadenas: c('Cadenas y sprocket', 3, 'pm', 'Mecánico', /\bcadenas?\b|\bsprocket|\brodillos?\b|tren de rodaje/, 'Medir tensión y desgaste; torquear pernos de zapata, sprocket y maestros', 'amarilla'),
  corte: c('Cuchillas y cantoneras', 2, 'pm', 'Soldador', /\bcuchillas?\b|\bcantonera|\bcucharon|\blampon/, 'Voltear o cambiar antes de gastar la base', 'amarilla'),
  articulacion: c('Tornamesa, pines y brazo', 3, 'pm', 'Mecánico', /\btornamesa|motor de giro|\barticulacion|pin central|\bbrazo|\bpines?\b|\bbocinas?\b/, 'Medir juego; cambiar pin y bocina juntos en vez de soldar', 'amarilla'),
  hidraulico: c('Sistema hidráulico', 3, 'engrase', 'Mecánico', /\bhidraulic|\bhidrolina/, 'Cambiar mangueras rozadas y sellos; revisar nivel y contaminación', 'amarilla'),
}

const clasificar = (texto, linea) => Object.keys(COMPONENTES).filter((k) => (!COMPONENTES[k].linea || COMPONENTES[k].linea === linea) && COMPONENTES[k].es(texto))

// OT correctivas e inspecciones + avisos abiertos (relevos, observaciones, backlogs) → un evento por equipo + componente + día
export function reportes(ordenes, avisos, equipos, desde) {
  const linea = new Map(equipos.map((e) => [e.codigo, e.linea ?? 'blanca']))
  const m = new Map(), sueltos = []
  const sumarEv = (equipo, fecha, texto, clasif, abierto) => {
    if (!linea.has(equipo) || fecha < desde) return
    const ks = clasificar(clasif, linea.get(equipo))
    if (!ks.length && texto) sueltos.push({ equipo, fecha, texto })
    for (const comp of ks) {
      const k = `${equipo}|${comp}|${fecha}`, p = m.get(k)
      if (!p) m.set(k, { equipo, comp, fecha, texto, abierto })
      else { p.abierto ||= abierto; if (texto && !p.texto.includes(texto)) p.texto += ` · ${texto}` }
    }
  }
  for (const o of ordenes) {
    const ts = o.fecha_inicio ?? o.fecha_apertura
    if (!ts || o.estado === 'cancelada' || !['correctivo', 'emergencia', 'inspeccion'].includes(o.tipo)) continue
    sumarEv(o.equipo?.codigo, dia(ts), (o.trabajos_realizados || o.descripcion || '').trim(), textoOT(o), false)
  }
  for (const a of avisos) sumarEv(a.equipo, dia(a.fecha), (a.texto ?? '').trim(), norm(a.texto), true)
  return { eventos: [...m.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)), sueltos }
}

const MEDIA = 14 // días: un reporte de hace 14 días pesa la mitad que uno de hoy
const PRIOR = 2 // cuánto pesa el ritmo de la flota frente al propio del equipo (en fallas)
export const HORIZONTE = 7
// Riesgo de que el componente vuelva a fallar en 7 días. Con pocos reportes propios manda el ritmo de la flota;
// con más reportes manda el del equipo.
export function riesgos(eventos, equipos, desde, hoy) {
  const T = MEDIA / Math.LN2 * (1 - 2 ** (-(dif(desde, hoy) + 1) / MEDIA))
  const g = new Map()
  for (const e of eventos) {
    if (e.fecha > hoy) continue
    const k = `${e.equipo}|${e.comp}`
    if (!g.has(k)) g.set(k, [])
    g.get(k).push(e)
  }
  const n = (l) => l.reduce((s, e) => s + 2 ** (-dif(e.fecha, hoy) / MEDIA), 0)
  const out = []
  for (const comp of Object.keys(COMPONENTES)) {
    const C = COMPONENTES[comp]
    for (const linea of C.linea ? [C.linea] : ['blanca', 'amarilla']) {
      const eqs = equipos.filter((e) => (e.linea ?? 'blanca') === linea)
      const total = eqs.reduce((s, e) => s + n(g.get(`${e.codigo}|${comp}`) ?? []), 0)
      if (!total) continue
      const flota = total / (eqs.length * T)
      for (const e of eqs) {
        const l = g.get(`${e.codigo}|${comp}`) ?? []
        const ritmo = (n(l) + PRIOR) / (T + PRIOR / flota)
        const riesgo = 1 - Math.exp(-ritmo * HORIZONTE)
        const rec = l.filter((x) => dif(x.fecha, hoy) < 15).length, ant = l.filter((x) => { const d = dif(x.fecha, hoy); return d >= 15 && d < 30 }).length
        const abierto = l.findLast((x) => x.abierto)
        out.push({ key: `${e.codigo}|${comp}`, equipo: e.codigo, comp, veces: l.length, ultima: l.at(-1)?.fecha ?? null, texto: (abierto ?? l.at(-1))?.texto ?? '',
          abierto: !!abierto, sube: rec >= 2 && rec > ant, cada: Math.max(1, Math.round(1 / ritmo)), riesgo, puntos: riesgo * C.peso + (abierto ? 1 : 0) })
      }
    }
  }
  return out.sort((a, b) => b.puntos - a.puntos || b.veces - a.veces || a.key.localeCompare(b.key))
}
// Trabajos del plan ya registrados como OT, por el título que pone "Registrar": 'ARC-006|Plan: Frenos' → { ot, abierta, fecha }
// Cuentan mientras la OT siga abierta o si se cerró en los últimos 7 días
export const tituloPlan = (comp) => `Plan: ${COMPONENTES[comp].nombre}`
export function registrados(ordenes, hoy) {
  const m = new Map()
  for (const o of ordenes) {
    if (!o.titulo?.startsWith('Plan: ') || o.estado === 'cancelada') continue
    const abierta = o.estado !== 'cerrada', fecha = dia(o.fecha_cierre ?? o.fecha_inicio ?? o.fecha_apertura)
    if (!abierta && dif(fecha, hoy) > HORIZONTE) continue
    const k = `${o.equipo?.codigo}|${o.titulo}`, p = m.get(k)
    if (!p || (abierta && !p.abierta) || (abierta === p.abierta && fecha > p.fecha)) m.set(k, { ot: o, abierta, fecha })
  }
  return m
}
// Si volvió a reportarse después de cerrar la OT, no cuenta como hecho: el trabajo regresa a la agenda
export const hechoDe = (reg, r) => { const h = reg.get(`${r.equipo}|${tituloPlan(r.comp)}`); return h && (h.abierta || !(r.ultima > h.fecha)) ? h : null }

export const nivel = (r) => (r >= 0.6 ? 'alto' : r >= 0.35 ? 'medio' : 'bajo')

// ── Agenda de 7 días: el trabajo entra solo en paradas que ya existen (engrase, PM, cambio de guardia o el equipo ya en taller)
export const TOPE_PARADA = 3 // trabajos extra por parada; con una calibración o cambio mayor, solo 1
export const TOPE_GUARDIA = 4 // trabajos por cambio de guardia en toda la flota
const POR_PERSONA = 2 // de la misma especialidad por cambio de guardia
export const SEGURIDAD = ['frenos', 'direccion', 'ruedas']

// Engrase y PM a 2 días o menos se juntan en la fecha del último: una sola entrada a taller
export function paradas({ enTaller, engrase, pms = [] }, hoy) {
  if (enTaller) return [{ fecha: hoy, motivo: 'Ya está en taller' }]
  const pm = pms[0]
  if (pm && engrase && Math.abs(dif(pm.fecha, engrase)) <= 2) return [{ fecha: pm.fecha > engrase ? pm.fecha : engrase, motivo: `Engrase + ${pm.tipo}`, pm: pm.fecha }]
  return [engrase && { fecha: engrase, motivo: 'Engrase' }, pm && { fecha: pm.fecha, motivo: pm.tipo, pm: pm.fecha }]
    .filter((p) => p && p.fecha <= sumar(hoy, HORIZONTE)).sort((a, b) => a.fecha.localeCompare(b.fecha))
}

// maquinas: [{ codigo, enTaller, engrase, pms: [{ fecha, tipo }] }] · programa: trabajos mayores por PM (programaPM.programar)
export function agenda(rs, maquinas, hoy, programa = []) {
  const stops = new Map(maquinas.map((m) => [m.codigo, paradas(m, hoy).map((p) => ({ ...p, equipo: m.codigo, taller: !!m.enTaller, trabajos: [], mayor: programa.find((x) => x.equipo === m.codigo && x.fecha === p.pm)?.trabajo }))]))
  const guardia = Array.from({ length: HORIZONTE }, (_, i) => ({ fecha: sumar(hoy, i), trabajos: [] }))
  const salida = [], espera = []
  for (const r of rs) {
    const n = nivel(r.riesgo), C = COMPONENTES[r.comp], ps = stops.get(r.equipo)
    if (!ps || (n === 'bajo' && !r.abierto)) continue
    const taller = ps[0]?.taller
    if (r.abierto && SEGURIDAD.includes(r.comp)) { salida.push(r); continue }
    if (C.donde === 'guardia' && !taller) {
      const g = guardia.find((d) => d.trabajos.length < TOPE_GUARDIA && d.trabajos.filter((x) => COMPONENTES[x.comp].quien === C.quien).length < POR_PERSONA)
      if (g) g.trabajos.push(r); else espera.push(r)
      continue
    }
    // Un trabajo largo con riesgo medio espera su PM; con riesgo alto se revisa en la próxima parada
    const p = ps.find((x) => x.trabajos.length < (x.mayor ? 1 : TOPE_PARADA) && (x.pm || taller || C.donde !== 'pm' || n === 'alto' || r.abierto))
    if (p) p.trabajos.push(r); else espera.push(r)
  }
  const todas = [...stops.values()].flat()
  const fechas = [...new Set([...todas.map((p) => p.fecha), ...guardia.filter((g) => g.trabajos.length).map((g) => g.fecha)])].sort()
  return { salida, espera, dias: fechas.map((fecha) => ({ fecha, paradas: todas.filter((p) => p.fecha === fecha), guardia: guardia.find((g) => g.fecha === fecha)?.trabajos ?? [] })) }
}
