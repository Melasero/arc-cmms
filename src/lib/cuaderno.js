// Lectura del cuaderno de turno (foto manuscrita) con Gemini Vision
import { geminiJSON, normalizeEquipmentCode } from './disponibilidad'
import { SISTEMAS } from '../components/ordenes/OTForm'

const PROMPT = `Eres un supervisor de mantenimiento de volquetes Volvo FMX 6x4 de una flota minera. Lee la foto del
cuaderno de turno manuscrito. Vocabulario frecuente: espárragos, bugui, muelles/hojas de muelle, levas de freno,
regulación de frenos, válvula sensible de carga, ATF, cambio/rotación de neumáticos por posición (1 a 10:
1 delantera chofer, 2 delantera copiloto, 3-4 eje 2 chofer, 5-6 eje 2 copiloto, 7-8 eje 3 chofer, 9-10 eje 3 copiloto),
canibalización (sacar una pieza de un equipo para ponerla en otro). Los equipos se anotan como "ARC 05", "05", "ARC-005".
Devuelve SOLO este JSON:
{"fecha":"YYYY-MM-DD o null","turno":"DIA"|"NOCHE"|null,
"trabajosRealizados":[{"equipoCodigo":"texto","descripcionTrabajo":"texto limpio y corregido",
"sistema":uno de ${JSON.stringify(SISTEMAS)},"horas":number|null,"posicionesNeumaticos":[number],
"esRegulacionFrenos":boolean,"piezaCanibalizadaDe":"código del equipo del que se sacó la pieza o null"}],
"pendientesSiguienteTurno":[{"equipoCodigo":"texto","descripcionPendiente":"texto"}]}
posicionesNeumaticos solo si hubo cambio o rotación de llantas, si no []. horas solo si está escrita la duración.
Los pendientes salen de la sección "Pendientes". Una entrada por equipo y trabajo. No inventes nada que no esté escrito.`

export const lineaVacia = () => ({ equipo: '', descripcion: '', sistema: 'OTROS', horas: null, posiciones: [], frenos: false, canibalizadaDe: '' })

export async function extraerCuaderno(apiKey, file) {
  const j = await geminiJSON(apiKey, PROMPT, [file])
  const cod = (c) => (c ? normalizeEquipmentCode(String(c).replace(/^(\d{1,3})$/, 'ARC-$1')) : '')
  return {
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(j.fecha ?? '') ? j.fecha : null,
    turno: j.turno === 'NOCHE' ? 'NOCHE' : j.turno === 'DIA' ? 'DIA' : null,
    trabajos: (j.trabajosRealizados ?? []).map((t) => ({
      equipo: cod(t.equipoCodigo),
      descripcion: String(t.descripcionTrabajo ?? ''),
      sistema: SISTEMAS.includes(t.sistema) ? t.sistema : 'OTROS',
      horas: Number(t.horas) > 0 ? Number(t.horas) : null,
      posiciones: (t.posicionesNeumaticos ?? []).map(Number).filter((n) => n >= 1 && n <= 10),
      frenos: !!t.esRegulacionFrenos,
      canibalizadaDe: cod(t.piezaCanibalizadaDe),
    })),
    pendientes: (j.pendientesSiguienteTurno ?? []).map((p) => ({ equipo: cod(p.equipoCodigo), descripcion: String(p.descripcionPendiente ?? '') })),
  }
}

// Inicio del turno: DIA 07:00, NOCHE 19:00 (hora local)
export const inicioTurno = (fecha, turno) => new Date(`${fecha}T${turno === 'NOCHE' ? '19' : '07'}:00:00`)
