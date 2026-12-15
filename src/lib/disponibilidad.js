// Conciliación Operaciones vs CMMS. Funciones puras salvo extraerCapturas (fetch a Gemini).

export const r1 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10)

// Semáforo: verde ≥85, ámbar 75–84, rojo <75
export const semaforo = (v) => (v == null ? 'slate' : v >= 85 ? 'emerald' : v >= 75 ? 'amber' : 'red')

// Código del reporte de Operaciones → código CMMS.
// 'ARC-VOL-BMX761/ARC_01' → 'ARC-001' · 'ARC-CAR-0019' → 'ARC-019' · 'ARC-005' → 'ARC-005'
export function normalizeEquipmentCode(raw) {
  const s = String(raw ?? '').toUpperCase().trim()
  const m = s.match(/ARC[_\s-]?0*(\d{1,3})\s*$/) || s.match(/ARC-[A-Z]{3}-0*(\d{1,3})\s*$/)
  return m ? `ARC-${m[1].padStart(3, '0')}` : s
}

const avg = (xs) => { const v = xs.filter((x) => Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }
const sumH = (xs) => (xs ?? []).reduce((s, x) => s + (Number(x.horas) || 0), 0)

// Diagnóstico por equipo. cmms = { estado: 'Operativo'|'Inoperativo'|'En PM', ots: [], prolongada: bool }
export function diagnosticar(dm, cmms) {
  if (cmms.prolongada) return { tone: 'sky', texto: 'Parada prolongada validada' }
  const baja = dm != null && dm < 85
  if (baja && cmms.estado === 'Operativo' && !cmms.ots.length) return { tone: 'red', texto: 'Sin sustento OT' }
  if (baja) return { tone: 'emerald', texto: 'Sustentado por OT' }
  if (dm != null && dm >= 85 && cmms.estado !== 'Operativo') return { tone: 'amber', texto: 'CMMS registra parada' }
  return { tone: 'emerald', texto: 'OK' }
}

// KPIs del día. filas = [{ dm, uf, dmCmms }]
export function kpisDia(filas, paradas, improductivas) {
  return {
    dmOps: r1(avg(filas.map((f) => f.dm))),
    dmCmms: r1(avg(filas.map((f) => f.dmCmms))),
    uf: r1(avg(filas.map((f) => f.uf))),
    hParadas: r1(sumH(paradas)),
    hImprod: r1(sumH(improductivas)),
  }
}

// ── Extracción con Gemini Vision ─────────────────────────────────────
const PROMPT = `Eres un asistente que lee capturas de reportes diarios de Operaciones de una flota minera.
Las imágenes pueden contener: una tabla por equipo con "Disp (%)" y "Glc Utiliz (%)", una tabla de
"Paradas No Programadas" (horas por motivo) y una tabla de "Horas Improductivas" (horas por motivo).
Devuelve SOLO este JSON:
{"fecha":"YYYY-MM-DD o null","equipos":[{"codigoOriginal":"texto tal cual","disponibilidadPct":number|null,"utilizacionPct":number|null}],
"paradasNoProgramadas":[{"motivo":"texto","horas":number}],"horasImproductivas":[{"motivo":"texto","horas":number}]}
Porcentajes como número 0-100 (no fracción). Usa punto decimal. No inventes filas que no aparezcan.`

async function toBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

// Envía prompt + imágenes a Gemini y devuelve el JSON parseado
export async function geminiJSON(apiKey, prompt, files) {
  const parts = [{ text: prompt }]
  for (const f of files) parts.push({ inline_data: { mime_type: f.type || 'image/png', data: await toBase64(f) } })
  // Google retiró gemini-2.5-flash para claves nuevas; es el modelo que indica su mensaje de error
  const req = () => fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }),
  })
  // 503/429 = Google saturado o límite por minuto: suele pasar en segundos, reintenta antes de rendirse
  let res
  for (const espera of [3000, 8000, 15000, 0]) {
    res = await req()
    if (!espera || (res.status !== 503 && res.status !== 429)) break
    await new Promise(r => setTimeout(r, espera))
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(res.status === 503 || res.status === 429
    ? 'La IA de Google está saturada en este momento. Espera un minuto e intenta de nuevo.'
    : body?.error?.message || `Gemini respondió ${res.status}`)
  const txt = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  return JSON.parse(txt)
}

export async function extraerCapturas(apiKey, files) {
  const j = await geminiJSON(apiKey, PROMPT, files)
  const num = (v) => (v == null || v === '' ? null : Number(String(v).replace(',', '.').replace('%', '')))
  return {
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(j.fecha ?? '') ? j.fecha : null,
    equipos: (j.equipos ?? []).map((e) => ({
      codigoOriginal: String(e.codigoOriginal ?? ''),
      codigo: normalizeEquipmentCode(e.codigoOriginal),
      dm: num(e.disponibilidadPct), uf: num(e.utilizacionPct),
    })),
    paradas: (j.paradasNoProgramadas ?? []).map((p) => ({ motivo: String(p.motivo ?? ''), horas: num(p.horas) ?? 0 })),
    improductivas: (j.horasImproductivas ?? []).map((p) => ({ motivo: String(p.motivo ?? ''), horas: num(p.horas) ?? 0 })),
  }
}
