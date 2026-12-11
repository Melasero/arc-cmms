// Lectura del cuaderno de turno (foto manuscrita) con Gemini Vision
import { geminiJSON, normalizeEquipmentCode } from './disponibilidad'
import { SISTEMAS } from '../components/ordenes/OTForm'

const PROMPT = `Eres un supervisor de mantenimiento de volquetes Volvo FMX 6x4 de una flota minera. Lee la foto del
cuaderno de turno manuscrito. Vocabulario frecuente: espárragos, bugui, muelles/hojas de muelle, levas de freno,
regulación de frenos, válvula sensible de carga, ATF, cambio/rotación de neumáticos por posición (1 a 10:
1 delantera chofer, 2 delantera copiloto, 3-4 eje 2 chofer, 5-6 eje 2 copiloto, 7-8 eje 3 chofer, 9-10 eje 3 copiloto),
canibalización (sacar una pieza de un equipo para ponerla en otro). Los equipos se anotan como "ARC-01", "ARC 05", "05".
Formato típico de la hoja: encabezado "Reporte de trabajos realizados Turno Día" con fecha DD/MM/AA (01/12/26 = 2026-12-01);
luego cada equipo "ARC-XX :" seguido de varias frases "Se ..."; al final una sección "Pendientes".
Letra manuscrita: la "e" suele parecer "o" ("So reguló frono" = "Se reguló freno", "dorocho" = "derecho",
"noomático" = "neumático"). Abreviaturas: "P." o "pos." = posición, "4ta hoja" = cuarta hoja de muelle.
Cada frase "Se ..." es un trabajo separado (una entrada por frase, repitiendo el equipo).
Ejemplos: "Se cambió neumático posición 1-9-10" → NEUMATICOS, posiciones [1,9,10];
"Se armó, codificó y pintó 8 neumáticos posteriores" → NEUMATICOS, [3,4,5,6,7,8,9,10];
"Se reajustó pernos de espárrago P. 3-4-5-6" → NEUMATICOS, [] (es reajuste, no cambio de llanta);
"Se reguló freno en general" o "Se reguló leva derecha e izquierda" → FRENOS, esRegulacionFrenos true;
"Se calibró barra/válvula sensible de carga" → FRENOS; "Se cambió muelle 4ta hoja posterior derecho" → SUSPENSION;
"Se soldó bisagra de compuerta" / "planchas del bastidor" → ESTRUCTURA / TOLVA; "Se agregó ATF" → LUBRICACION / FLUIDOS;
"luces de tolva" / "sensor ABS" → ELECTRICO; "Se colocó cañón de aire, se sacó del ARC-08" → piezaCanibalizadaDe "ARC-08".
Devuelve SOLO este JSON:
{"fecha":"YYYY-MM-DD o null","turno":"DIA"|"NOCHE"|null,
"trabajosRealizados":[{"equipoCodigo":"texto","descripcionTrabajo":"texto limpio y corregido",
"sistema":uno de ${JSON.stringify(SISTEMAS)},"tipoMantenimiento":"correctivo"|"preventivo"|"inspeccion","tiempoEquipoHoras":number|null,"posicionesNeumaticos":[number],
"esRegulacionFrenos":boolean,"piezaCanibalizadaDe":"código del equipo del que se sacó la pieza o null"}],
"pendientesSiguienteTurno":[{"equipoCodigo":"texto","descripcionPendiente":"texto"}]}
tipoMantenimiento: "correctivo" solo si se reparó o cambió algo dañado o fallado (sensor, muelle, soldadura de rotura, neumático cambiado);
"preventivo" para regulaciones, reajustes, calibraciones, agregar fluidos, armar/codificar/pintar; "inspeccion" si solo se revisó.
posicionesNeumaticos solo si hubo cambio o rotación de llantas, si no []. tiempoEquipoHoras: el tiempo estimado escrito debajo del código del equipo (ej. "30 min" = 0.5, "1 h" = 1, "1h30" = 1.5),
repetido igual en cada trabajo de ese equipo (es la parada total del equipo); null si no hay tiempo escrito.
Los pendientes salen de la sección "Pendientes". Una entrada por equipo y trabajo. No inventes nada que no esté escrito.`

export const lineaVacia = () => ({ equipo: '', descripcion: '', sistema: 'OTROS', horas: null, tipo: 'correctivo', aplicaDm: false, posiciones: [], frenos: false, canibalizadaDe: '' })

export async function extraerCuaderno(apiKey, file) {
  const j = await geminiJSON(apiKey, PROMPT, [file])
  const cod = (c) => (c ? normalizeEquipmentCode(String(c).replace(/^(\d{1,3})$/, 'ARC-$1')) : '')
  const ts = j.trabajosRealizados ?? []
  // El tiempo bajo el código es la parada del equipo: todos sus trabajos la comparten (mismo horario, ver horarios())
  const horasDe = (t) => (Number(t.tiempoEquipoHoras) > 0 ? Number(t.tiempoEquipoHoras) : null)
  return {
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(j.fecha ?? '') ? j.fecha : null,
    turno: j.turno === 'NOCHE' ? 'NOCHE' : j.turno === 'DIA' ? 'DIA' : null,
    trabajos: ts.map((t) => ({
      equipo: cod(t.equipoCodigo),
      descripcion: String(t.descripcionTrabajo ?? ''),
      sistema: SISTEMAS.includes(t.sistema) ? t.sistema : 'OTROS',
      horas: horasDe(t),
      tipo: ['preventivo', 'inspeccion'].includes(t.tipoMantenimiento) ? t.tipoMantenimiento : 'correctivo',
      aplicaDm: horasDe(t) > 0, // sin tiempo escrito = no se paró el equipo (editable)
      posiciones: (t.posicionesNeumaticos ?? []).map(Number).filter((n) => n >= 1 && n <= 10),
      frenos: !!t.esRegulacionFrenos,
      canibalizadaDe: cod(t.piezaCanibalizadaDe),
    })),
    pendientes: (j.pendientesSiguienteTurno ?? []).map((p) => ({ equipo: cod(p.equipoCodigo), descripcion: String(p.descripcionPendiente ?? '') })),
  }
}

// Inicio del turno: DIA 07:00, NOCHE 19:00 (hora local)
export const inicioTurno = (fecha, turno) => new Date(`${fecha}T${turno === 'NOCHE' ? '19' : '07'}:00:00`)

// Horario de cada trabajo dentro del turno de 12 h → [{ ini, fin }] (Date).
// Los trabajos de un mismo equipo son una sola parada: arrancan juntos. Cada equipo nuevo empieza
// cuando termina el anterior; si se pasa del turno vuelve al inicio (equipos atendidos en paralelo).
export function horarios(trabajos, fecha, turno) {
  const t0 = +inicioTurno(fecha, turno), tf = t0 + 12 * 3600e3
  const inicio = {}
  let c = t0
  return trabajos.map((t) => {
    const d = t.horas > 0 ? t.horas * 3600e3 : 0
    let a = inicio[t.equipo]
    if (a === undefined) { if (c + d > tf) c = t0; a = inicio[t.equipo] = c }
    c = Math.max(c, a + d)
    return { ini: new Date(a), fin: new Date(a + d) }
  })
}
