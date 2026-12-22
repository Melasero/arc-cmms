import { useState, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileSpreadsheet, Save, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { SURFACE } from '../components/ui/Card'
import { useUpdateHorometro } from '../hooks/useMantenimiento'

const hoy = () => new Date().toLocaleDateString('en-CA')
const fmt = (n) => n == null ? '—' : Number(n).toLocaleString('es-PE', { maximumFractionDigits: 1 })
// "ARC-07", "arc 007", 7 → "007"
export const numCodigo = (v) => { const m = String(v ?? '').match(/(\d+)/); return m ? String(Number(m[1])).padStart(3, '0') : null }
const aFecha = (v) => {
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10)  // Excel trae la fecha en UTC; local la corre un día
  const m = String(v ?? '').match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null
}

export default function Horometros() {
  const { data: equipos = [], isLoading } = useQuery({
    queryKey: ['horometros'],
    queryFn: async () => {
      const { data, error } = await supabase.from('equipos')
        .select('id, codigo, tipo, linea, placa, estado, horas_uso, fecha_horometro').order('codigo')
      if (error) throw error
      return data ?? []
    },
  })
  const updateH = useUpdateHorometro()
  const [fecha, setFecha] = useState(hoy())
  const [vals, setVals] = useState({})       // id → { horas, fecha? }
  const [soloOp, setSoloOp] = useState(true)
  const [msg, setMsg] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const refs = useRef({})
  const fileRef = useRef(null)

  const lista = equipos.filter(e => !soloOp || e.estado !== 'fuera_servicio')
  const cambios = equipos.filter(e => vals[e.id]?.horas !== '' && vals[e.id]?.horas != null && !isNaN(Number(vals[e.id].horas)))
  const bajan = cambios.filter(e => e.horas_uso != null && Number(vals[e.id].horas) < Number(e.horas_uso))

  const setH = (id, horas) => setVals(v => ({ ...v, [id]: { ...v[id], horas } }))

  const siguiente = (i) => { const e = lista[i + 1]; if (e) refs.current[e.id]?.focus() }

  const importar = async (file) => {
    setMsg(null)
    try {
      const { default: readXlsx } = await import('read-excel-file/browser')
      const hojas = await readXlsx(file)
      const filas = Array.isArray(hojas[0]?.data) ? hojas[0].data : hojas
      const hIdx = filas.findIndex(f => f.some(c => /c[oó]d|equipo/i.test(String(c ?? ''))) && f.some(c => /hor/i.test(String(c ?? ''))))
      if (hIdx < 0) throw new Error('No encontré la fila de títulos. Debe tener una columna "Código" (o "Equipo") y otra "Horómetro".')
      const cab = filas[hIdx].map(c => String(c ?? ''))
      const cCod = cab.findIndex(c => /c[oó]d|equipo/i.test(c))
      const cHor = cab.findIndex(c => /hor/i.test(c))
      const cFec = cab.findIndex(c => /fecha/i.test(c))
      const porNum = Object.fromEntries(equipos.map(e => [numCodigo(e.codigo), e]))
      const nuevos = {}, sinMatch = []
      for (const f of filas.slice(hIdx + 1)) {
        const cod = f[cCod], h = f[cHor]
        if (cod == null || cod === '' || h == null || h === '') continue
        const eq = porNum[numCodigo(cod)]
        const horas = Number(String(h).replace(/,/g, ''))
        if (!eq || isNaN(horas)) { sinMatch.push(String(cod)); continue }
        nuevos[eq.id] = { horas: String(horas), fecha: cFec >= 0 ? aFecha(f[cFec]) : null }
      }
      setVals(v => ({ ...v, ...nuevos }))
      if (Object.keys(nuevos).some(id => equipos.find(e => e.id === id)?.estado !== 'operativo')) setSoloOp(false)
      setMsg({ ok: true, text: `Se cargaron ${Object.keys(nuevos).length} horómetros del Excel. Revísalos y pulsa Guardar.` +
        (sinMatch.length ? ` No reconocí: ${sinMatch.join(', ')}.` : '') })
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  const guardar = async () => {
    if (!cambios.length) return
    if (bajan.length && !confirm(`Estos equipos quedarían con un horómetro MENOR al actual:\n${bajan.map(e => `${e.codigo}: ${fmt(e.horas_uso)} → ${fmt(vals[e.id].horas)}`).join('\n')}\n\n¿Guardar igual?`)) return
    const viejas = cambios.filter(e => e.fecha_horometro && (vals[e.id].fecha || fecha) < e.fecha_horometro.slice(0, 10))
    if (viejas.length && !confirm(`Estos equipos quedarían con una FECHA anterior a la que ya tienen (revisa la columna Fecha del Excel):\n${viejas.map(e => `${e.codigo}: ${e.fecha_horometro.slice(0, 10)} → ${vals[e.id].fecha || fecha}`).join('\n')}\n\n¿Guardar igual?`)) return
    setGuardando(true); setMsg(null)
    const fallos = []
    for (const e of cambios) {
      try { await updateH.mutateAsync({ equipoId: e.id, horas: vals[e.id].horas, fecha: vals[e.id].fecha || fecha }) }
      catch (err) { fallos.push({ id: e.id, txt: `${e.codigo} (${err.message})` }) }
    }
    setGuardando(false)
    setVals(v => Object.fromEntries(Object.entries(v).filter(([id]) => fallos.some(f => f.id === id))))  // deja solo los que fallaron
    setMsg(fallos.length
      ? { ok: false, text: `No se guardaron: ${fallos.map(f => f.txt).join(', ')}` }
      : { ok: true, text: `Se guardaron ${cambios.length} horómetros. Ya se actualizó en todas las pestañas.` })
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Horómetros" subtitle="Carga los horómetros a mano o desde Excel. Se actualiza en Plan de Mantenimiento, Dashboard, Neumáticos y Mantenimiento Taller." />

      <div className={`${SURFACE} p-4 flex flex-wrap items-end gap-3`}>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Fecha de lectura
          <input type="date" value={fecha} max={hoy()} onChange={e => setFecha(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        </label>
        <div className="flex rounded-lg border border-slate-200 overflow-hidden text-sm">
          {[[true, 'En servicio'], [false, 'Todos']].map(([v, l]) => (
            <button key={l} onClick={() => setSoloOp(v)}
              className={`px-3 py-2 ${soloOp === v ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{l}</button>
          ))}
        </div>
        <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={e => e.target.files[0] && importar(e.target.files[0])} />
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          <FileSpreadsheet size={16} /> Cargar Excel
        </Button>
        <div className="ml-auto">
          <Button onClick={guardar} disabled={!cambios.length || guardando}>
            <Save size={16} /> {guardando ? 'Guardando…' : `Guardar${cambios.length ? ` (${cambios.length})` : ''}`}
          </Button>
        </div>
        <p className="w-full text-xs text-slate-500">
          Excel: una fila de títulos con columnas <b>Código</b> (ej. ARC-001) y <b>Horómetro</b>; <b>Fecha</b> es opcional. Escribe y pulsa Enter para pasar al siguiente equipo.
        </p>
      </div>

      {msg && (
        <div role="status" className={`flex items-start gap-2 rounded-lg px-4 py-3 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>
          {msg.ok ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertTriangle size={18} className="shrink-0" />} {msg.text}
        </div>
      )}

      {isLoading ? <p className="text-sm text-slate-500">Cargando equipos…</p> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((e, i) => {
            const v = vals[e.id]?.horas ?? ''
            const dif = v !== '' && e.horas_uso != null ? Number(v) - Number(e.horas_uso) : null
            const baja = dif != null && dif < 0
            return (
              <div key={e.id} className={`${SURFACE} p-4 ${baja ? 'ring-2 ring-red-400' : v !== '' ? 'ring-2 ring-emerald-400' : ''}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-lg font-bold text-slate-900">{e.codigo}</span>
                  <span className="text-xs text-slate-500 truncate">{e.tipo}{e.placa ? ` · ${e.placa}` : ''} · {e.linea === 'amarilla' ? 'L. Amarilla' : 'L. Blanca'}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Actual: <b className="text-slate-700">{fmt(e.horas_uso)} h</b>
                  {e.fecha_horometro && ` · ${e.fecha_horometro.split('-').reverse().join('/')}`}
                  {e.estado !== 'operativo' && <span className="ml-1 text-amber-700">· {e.estado.replace('_', ' ')}</span>}
                </p>
                <input
                  ref={el => { refs.current[e.id] = el }}
                  inputMode="decimal" placeholder="Nuevo horómetro" aria-label={`Nuevo horómetro ${e.codigo}`}
                  value={v} onChange={ev => setH(e.id, ev.target.value.replace(',', '.'))}
                  onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); siguiente(i) } }}
                  className="mt-3 w-full rounded-lg border border-slate-300 px-4 py-3 text-2xl font-semibold tabular-nums text-slate-900 placeholder:text-slate-300 placeholder:font-normal placeholder:text-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className={`mt-1 h-4 text-xs font-medium ${baja ? 'text-red-600' : 'text-emerald-700'}`}>
                  {dif != null && (baja ? `⚠ Menor al actual (${fmt(dif)} h)` : `+${fmt(dif)} h`)}
                  {vals[e.id]?.fecha && ` · fecha ${vals[e.id].fecha.split('-').reverse().join('/')}`}
                </p>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
