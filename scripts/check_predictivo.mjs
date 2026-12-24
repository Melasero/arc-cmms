// node scripts/check_predictivo.mjs — riesgo, agenda y calibraciones, con datos inventados (no toca la base)
import assert from 'node:assert/strict'
import { agenda, COMPONENTES, dia, hechoDe, registrados, reportes, riesgos, sumar, tituloPlan, TOPE_PARADA } from '../src/lib/predictivo.js'
import { calibraciones, esCalibracion, programar } from '../src/lib/programaPM.js'
import { norm } from '../src/lib/fallasRecurrentes.js'

const hoy = '2026-12-23', desde = sumar(hoy, -90)
assert.equal(dia('2026-12-18'), '2026-12-18')

for (const t of ['Calibración de motor', 'calibracion de valvulas']) assert.ok(esCalibracion(norm(t)), t)
for (const t of ['calibracion de barra sensible', 'calibracion de APM', 'cambio de filtro de motor']) assert.ok(!esCalibracion(norm(t)), t)

// Más reportes = más riesgo, y solo en el equipo reportado
const flota = ['ARC-001', 'ARC-002', 'ARC-003'].map((codigo) => ({ codigo, linea: 'blanca' }))
const ot = (codigo, atras, texto) => ({ tipo: 'correctivo', estado: 'cerrada', equipo: { codigo }, fecha_inicio: sumar(hoy, -atras), trabajos_realizados: texto })
const riesgo = (ots, avisos = []) => riesgos(reportes(ots, avisos, flota, desde).eventos, flota, desde, hoy)
const faros = (rs, c) => rs.find((r) => r.equipo === c && /faro|luces/i.test(r.texto))
const uno = riesgo([ot('ARC-001', 5, 'cambio de faro delantero')])
const tres = riesgo([5, 3, 1].map((d) => ot('ARC-001', d, 'cambio de faro delantero')))
assert.ok(faros(tres, 'ARC-001').riesgo > faros(uno, 'ARC-001').riesgo)
assert.ok(!faros(tres, 'ARC-002'))

// Un aviso abierto de frenos no baja a mina; la agenda no pasa el tope por parada
const textos = ['fuga de aire en pulmon de freno', 'cambio de faro delantero', 'perdida de potencia', 'falla de camara', 'falla de abs', 'fuga de aceite de motor', 'cambio de bateria', 'cambio de muelle']
const rs = riesgo(textos.flatMap((t) => [6, 4, 2, 0].map((d) => ot('ARC-001', d, t))), [{ equipo: 'ARC-002', fecha: hoy, texto: 'frenos largos' }])
const maquinas = flota.map((e, i) => ({ codigo: e.codigo, horas: 9000 + i, hDia: 11, enTaller: false, engrase: sumar(hoy, 1), pms: [{ fecha: sumar(hoy, 10), tipo: 'PM1' }, { fecha: sumar(hoy, 33), tipo: 'PM2' }] }))
const ag = agenda(rs, maquinas, hoy)
assert.ok(ag.salida.some((r) => r.equipo === 'ARC-002' && r.comp === 'frenos'))
assert.ok(ag.dias.every((d) => d.paradas.every((p) => p.trabajos.length <= TOPE_PARADA)))

// Nunca calibrados: todos vencidos y programados, sin dos el mismo día
const cals = calibraciones([], maquinas, hoy)
assert.ok(cals.every((c) => c.faltan === null))
const prog = programar(maquinas, cals, [], hoy)
assert.equal(new Set(prog.map((p) => p.fecha)).size, prog.length)
assert.ok(prog.length >= 2)
const hecha = calibraciones([{ estado: 'cerrada', fecha_cierre: '2026-12-20', horometro_cierre: 9000, titulo: 'calibracion de motor', equipo: { codigo: 'ARC-001' } }], maquinas, hoy)
assert.equal(hecha.find((c) => c.codigo === 'ARC-001').faltan, 4000)

// "Registrar": abierta manda; cerrada cuenta 7 días y deja de contar si la falla se reporta otra vez
const plan = (estado, atras) => ({ titulo: tituloPlan('frenos'), estado, fecha_inicio: sumar(hoy, -atras), fecha_cierre: estado === 'cerrada' ? sumar(hoy, -atras) : null, equipo: { codigo: 'ARC-002' } })
const freno = { equipo: 'ARC-002', comp: 'frenos', ultima: sumar(hoy, -3) }
const hecho = (ots, r = freno) => hechoDe(registrados(ots, hoy), r)
assert.equal(hecho([plan('cerrada', 1), plan('abierta', 5)]).abierta, true)
assert.equal(hecho([plan('cerrada', 1)]).fecha, sumar(hoy, -1))
assert.equal(hecho([plan('cerrada', 5)]), null)
assert.equal(hecho([plan('cerrada', 9)], { ...freno, ultima: sumar(hoy, -30) }), null)
assert.equal(hecho([plan('cancelada', 1)]), null)
// La luz de freno va al electricista y no deja el equipo sin bajar; el freno sí
const esFreno = COMPONENTES.frenos.es
for (const t of ['luces de freno asegurar cable de abs', 'luz de freno lado izquierdo falla']) assert.equal(esFreno(t), false, t)
for (const t of ['luces, frenos largos', 'luz de freno y frenos largos', 'luz de freno encendida en tablero', 'fuga en pulmon de freno']) assert.equal(esFreno(t), true, t)
console.log('OK predictivo')
