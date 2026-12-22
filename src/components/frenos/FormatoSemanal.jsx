import { useState } from 'react'
import { Download, Camera, Check, FileText } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { useEquipos } from '../../hooks/useEquipos'
import { useNeuCocada } from '../../hooks/useNeumaticos'
import { llenarFormatoFrenos, pdfFormatoFrenos, cocadaDe, fotoJpeg, FOTOS } from '../../lib/formatoFrenos'

const hoy = () => new Date().toLocaleDateString('en-CA') // AAAA-MM-DD en hora local
const ZAPATAS_TPL = [11, 10, 12, 12, 11, 10] // valores que trae el formato de siempre
const POS_ZAP = ['Del. Izq.', 'Del. Der.', 'Post. 1', 'Post. 2', 'Post. 3', 'Post. 4']
const inp = 'w-full px-2 py-2 border border-slate-300 rounded-lg text-sm text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500'

let plantillaCache
async function plantilla() {
  plantillaCache ??= fetch(`${import.meta.env.BASE_URL}plantillas/frenos_semanal.xlsx`)
    .then(r => { if (!r.ok) throw new Error('No se encontró la plantilla de frenos'); return r.arrayBuffer() })
    .then(b => new Uint8Array(b))
  return plantillaCache
}
let fondosCache // fondos JPG de las 2 hojas para el PDF
const fondos = () => (fondosCache ??= Promise.all(['frenos_p1.jpg', 'frenos_p2.jpg'].map(f =>
  fetch(`${import.meta.env.BASE_URL}plantillas/${f}`)
    .then(r => { if (!r.ok) throw new Error('No se encontró el fondo del PDF de frenos'); return r.arrayBuffer() })
    .then(b => new Uint8Array(b)))).catch(e => { fondosCache = null; throw e }))

function descargar(bytes, nombre) {
  const url = URL.createObjectURL(new Blob([bytes], { type: nombre.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function TarjetaEquipo({ eq, d, set }) {
  const subirFoto = async (rid, file) => {
    if (!file) return
    const foto = await fotoJpeg(file)
    set({ fotos: { ...d.fotos, [rid]: { ...foto, url: URL.createObjectURL(new Blob([foto.bytes], { type: 'image/jpeg' })) } } })
  }
  const arr = (k, i, v) => set({ [k]: d[k].map((x, j) => (j === i ? v : x)) })
  return (
    <div className="border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-mono font-bold text-lg text-slate-900">{eq.codigo}</span>
        <span className="text-sm text-slate-500">Placa {eq.placa || '—'}</span>
        <label className="flex items-center gap-2 text-sm text-slate-600">Horómetro
          <input type="number" value={d.horometro} onChange={e => set({ horometro: e.target.value })} className={inp.replace('w-full', 'w-28')} />
        </label>
        {eq.fecha_horometro && <span className="text-xs text-slate-400">último registro {new Date(eq.fecha_horometro).toLocaleDateString('es-PE')}</span>}
        <button type="button" title="Tocar para cambiar" onClick={() => set({ operativo: !d.operativo })}
          className={`ml-auto text-sm font-semibold px-3 py-2 rounded-lg border cursor-pointer ${d.operativo ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
          {d.operativo ? 'OPERATIVO' : 'INOPERATIVO'}
        </button>
      </div>

      <div>
        <p className="text-xs font-medium text-slate-600 mb-1">
          Cocada (mm) {d.fechaCocada ? `— medición del ${new Date(d.fechaCocada + 'T00:00').toLocaleDateString('es-PE')}` : '— sin medición en el histórico'}
        </p>
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-1">
          {d.cocada.map((v, i) => (
            <label key={i} className="text-[11px] text-slate-500 text-center">PS{i + 1}
              <input type="number" value={v ?? ''} onChange={e => arr('cocada', i, e.target.value)}
                className={`${inp} ${v !== '' && v != null && Number(v) <= 8 ? 'bg-red-50 border-red-300' : ''}`} />
            </label>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-slate-600 mb-1">Zapatas (mm)</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
          {d.zapatas.map((v, i) => (
            <label key={i} className="text-[11px] text-slate-500 text-center">{POS_ZAP[i]}
              <input type="number" value={v ?? ''} onChange={e => arr('zapatas', i, e.target.value)} className={inp} />
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {FOTOS.map(f => {
          const foto = d.fotos[f.rid]
          return (
            <label key={f.rid} className="cursor-pointer border-2 border-dashed border-slate-300 hover:border-sky-400 rounded-lg p-2 flex flex-col items-center justify-center gap-1 min-h-28 text-center">
              {foto ? <img src={foto.url} alt={f.label} className="h-16 object-contain" /> : <Camera size={22} className="text-slate-400" />}
              <span className="text-xs text-slate-600 leading-tight">{f.label}</span>
              {foto && <Check size={14} className="text-emerald-600" />}
              <input type="file" accept="image/*" className="hidden" onChange={e => subirFoto(f.rid, e.target.files?.[0])} />
            </label>
          )
        })}
      </div>
    </div>
  )
}

export function FormatoSemanal({ onClose }) {
  const { data: equipos = [] } = useEquipos()
  const { data: cocadas = [] } = useNeuCocada()
  const volquetes = equipos.filter(e => e.linea !== 'amarilla' && e.estado !== 'fuera_servicio')
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
  const [fecha, setFecha] = useState(hoy())
  const [horaIni, setHoraIni] = useState('07:00')
  const [horaFin, setHoraFin] = useState('08:00')
  const [datos, setDatos] = useState({}) // id → datos editables del equipo elegido
  const [generando, setGenerando] = useState(false)
  const [error, setError] = useState('')

  const alternar = eq => setDatos(prev => {
    if (prev[eq.id]) { const { [eq.id]: _, ...resto } = prev; return resto }
    const med = cocadas.find(c => c.equipo_id === eq.id)
    return { ...prev, [eq.id]: {
      horometro: eq.horas_uso ?? '', cocada: cocadaDe(med), fechaCocada: med?.fecha,
      zapatas: [...ZAPATAS_TPL], operativo: eq.estado === 'operativo' || eq.estado === 'stand_by', fotos: {},
    } }
  })
  const elegidos = volquetes.filter(e => datos[e.id])

  const generarPdf = async lista => {
    setGenerando(true); setError('')
    try {
      const [{ jsPDF }, fs] = await Promise.all([import('jspdf'), fondos()])
      const bytes = pdfFormatoFrenos(jsPDF, fs, lista.map(eq => ({ ...datos[eq.id], codigo: eq.codigo, placa: eq.placa, fecha, horaIni, horaFin })))
      descargar(bytes, lista.length === 1 ? `FRENOS ${lista[0].codigo} ${fecha}.pdf` : `FRENOS ${fecha} (${lista.length} equipos).pdf`)
    } catch (e) { setError(e.message) } finally { setGenerando(false) }
  }

  const generar = async lista => {
    setGenerando(true); setError('')
    try {
      const tpl = await plantilla()
      for (const eq of lista) {
        const d = datos[eq.id]
        const bytes = llenarFormatoFrenos(tpl, { ...d, codigo: eq.codigo, placa: eq.placa, fecha, horaIni, horaFin })
        descargar(bytes, `FRENOS ${eq.codigo} ${fecha}.xlsx`)
      }
    } catch (e) { setError(e.message) } finally { setGenerando(false) }
  }

  return (
    <Modal open onClose={onClose} title="Formato semanal de frenos" size="xl" safeClose>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-slate-600">Fecha de ejecución
            <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className={`${inp.replace('w-full', 'w-44')} block mt-1`} />
          </label>
          <label className="text-xs font-medium text-slate-600">Hora inicio
            <input type="time" value={horaIni} onChange={e => setHoraIni(e.target.value)} className={`${inp.replace('w-full', 'w-32')} block mt-1`} />
          </label>
          <label className="text-xs font-medium text-slate-600">Hora final
            <input type="time" value={horaFin} onChange={e => setHoraFin(e.target.value)} className={`${inp.replace('w-full', 'w-32')} block mt-1`} />
          </label>
          <p className="text-xs text-slate-500 pb-2">Renovación: 7 días después (la calcula el Excel).</p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-600 mb-1">Equipos</p>
          <div className="flex flex-wrap gap-2">
            {volquetes.map(eq => (
              <button key={eq.id} onClick={() => alternar(eq)}
                className={`px-4 py-2.5 rounded-lg border text-sm font-mono font-semibold cursor-pointer ${
                  datos[eq.id] ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}>
                {eq.codigo}
              </button>
            ))}
          </div>
        </div>

        {elegidos.length === 0 && <p className="text-sm text-slate-500 text-center py-6">Toca uno o varios equipos para armar su formato.</p>}
        {elegidos.map(eq => (
          <div key={eq.id} className="flex flex-col gap-2">
            <TarjetaEquipo eq={eq} d={datos[eq.id]} set={c => setDatos(p => ({ ...p, [eq.id]: { ...p[eq.id], ...c } }))} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => generarPdf([eq])} disabled={generando}><FileText size={14} /> PDF {eq.codigo}</Button>
              <Button variant="secondary" onClick={() => generar([eq])} disabled={generando}><Download size={14} /> Excel {eq.codigo}</Button>
            </div>
          </div>
        ))}

        {error && <p className="text-sm text-red-600">{error}</p>}
        {elegidos.length > 1 && (
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button onClick={() => generarPdf(elegidos)} disabled={generando}><FileText size={14} /> PDF de todos ({elegidos.length})</Button>
            <Button variant="secondary" onClick={() => generar(elegidos)} disabled={generando}><Download size={14} /> Excel de todos ({elegidos.length})</Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
