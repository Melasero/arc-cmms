import { useState } from 'react'
import { Camera, FileText, Plus, X } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { RT_INTERVALO } from '../../hooks/useMonoxidoRT'
import { fotoJpeg } from '../../lib/formatoFrenos'
import { borradorInforme, pdfInformeTecnico, FILAS, MAX, RATIO } from '../../lib/informeTecnico'
import logoArc from '../../assets/logo-arc.png'
import logoVolvo from '../../assets/logo-volvo.png'

const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500'
const png = url => fetch(url).then(r => { if (!r.ok) throw new Error('No se pudo cargar el logo'); return r.arrayBuffer() }).then(b => new Uint8Array(b))

async function leerFoto(file, ratio) {
  const foto = await fotoJpeg(file, 1000, ratio)
  return { ...foto, url: URL.createObjectURL(new Blob([foto.bytes], { type: 'image/jpeg' })) }
}

function Casillero({ label, foto, onFoto, onQuitar, comentario, onComentario, max }) {
  return (
    <div className="relative border border-slate-200 rounded-xl p-2 flex flex-col gap-2">
      <label className={`cursor-pointer rounded-lg flex flex-col items-center justify-center gap-1 h-32 text-center overflow-hidden focus-within:ring-2 focus-within:ring-sky-500 ${foto ? '' : 'border-2 border-dashed border-slate-300 hover:border-sky-400'}`}>
        {foto ? <img src={foto.url} alt={label} className="h-full w-full object-cover" /> : <>
          <Camera size={24} className="text-slate-400" />
          <span className="text-sm text-slate-700 font-medium leading-tight px-1">{label}</span>
        </>}
        <input type="file" accept="image/*" aria-label={`Foto: ${label}`} className="sr-only" onChange={e => { onFoto(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {foto && (
        <button type="button" onClick={onQuitar} aria-label={`Quitar foto: ${label}`}
          className="absolute top-3 right-3 w-9 h-9 flex items-center justify-center rounded-lg bg-white/90 text-red-600 border border-red-200 cursor-pointer"><X size={16} /></button>
      )}
      {foto && onComentario && (
        <textarea rows={5} maxLength={max} value={comentario} onChange={e => onComentario(e.target.value)}
          aria-label={`Comentario: ${label}`} placeholder="Comentario…" className={`${inp} resize-none text-xs`} />
      )}
    </div>
  )
}

// Informe técnico de una RT ya registrada: los datos salen del equipo y de la RT, solo faltan las fotos.
export function InformeRT({ equipo, rt, onClose }) {
  const [d, setD] = useState(() => {
    const { zonas, ...b } = borradorInforme(equipo, rt, RT_INTERVALO)
    return { ...b, principal: null, fotos: zonas.map((z, i) => ({ ...z, id: i })), pruebas: [] }
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const set = c => setD(p => ({ ...p, ...c }))
  const cambiar = (k, id, c) => setD(p => ({ ...p, [k]: p[k].map(f => (f.id === id ? { ...f, ...c } : f)) }))
  const quitar = (k, f) => (f.extra ? setD(p => ({ ...p, [k]: p[k].filter(x => x.id !== f.id) })) : cambiar(k, f.id, { foto: null }))

  const conAviso = async fn => {
    setOcupado(true); setError('')
    try { await fn() } catch (e) { setError(e.name === 'InvalidStateError' ? 'Esa imagen no se pudo leer. Prueba con JPG o PNG.' : e.message) } finally { setOcupado(false) }
  }
  const poner = (file, ratio, guardar) => file && conAviso(async () => guardar(await leerFoto(file, ratio)))
  const agregar = (k, files, ratio) => conAviso(async () => {
    for (const file of files) {
      const foto = await leerFoto(file, ratio)
      setD(p => ({ ...p, [k]: [...p[k], { id: crypto.randomUUID(), extra: true, label: 'Otra foto', comentario: '', foto }] }))
    }
  })

  const conFoto = k => d[k].filter(f => f.foto).map(f => ({ bytes: f.foto.bytes, comentario: f.comentario }))
  const total = conFoto('fotos').length + conFoto('pruebas').length + (d.principal ? 1 : 0)
  const descargar = () => conAviso(async () => {
    const [{ jsPDF }, arc, volvo] = await Promise.all([import('jspdf'), png(logoArc), equipo.marca === 'Volvo' ? png(logoVolvo) : null])
    const pdf = pdfInformeTecnico(jsPDF, { arc, volvo }, { ...d, fotos: conFoto('fotos'), pruebas: conFoto('pruebas') })
    const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }))
    Object.assign(document.createElement('a'), { href: url, download: `Informe-Tecnico-${equipo.codigo}-${d.fecha}.pdf` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  })

  const casilla = (k, f, max, ratio) => (
    <Casillero key={f.id} label={f.label} foto={f.foto} max={max} comentario={f.comentario}
      onFoto={file => poner(file, ratio, foto => cambiar(k, f.id, { foto }))}
      onQuitar={() => quitar(k, f)} onComentario={comentario => cambiar(k, f.id, { comentario })} />
  )
  const masFotos = (k, texto, ratio) => (
    <label className="cursor-pointer border-2 border-dashed border-slate-300 hover:border-sky-400 focus-within:ring-2 focus-within:ring-sky-500 rounded-xl min-h-32 flex flex-col items-center justify-center gap-1 text-sm font-medium text-slate-600 text-center p-2">
      <Plus size={22} className="text-slate-400" /> {texto}
      <input type="file" accept="image/*" multiple className="sr-only" onChange={e => { agregar(k, [...e.target.files], ratio); e.target.value = '' }} />
    </label>
  )
  const grilla = 'grid grid-cols-2 md:grid-cols-4 gap-3'
  const fechaHor = equipo.fecha_horometro && new Date(equipo.fecha_horometro).toLocaleDateString('es-PE')

  return (
    <Modal open onClose={onClose} title={`Informe técnico — ${equipo.codigo}`} size="xl" safeClose>
      <div className="flex flex-col gap-5">
        <section>
          <h3 className="text-sm font-semibold text-slate-900">Fotos</h3>
          <p className="text-xs text-slate-500 mb-2">Toca un casillero y sube la foto. El comentario ya viene escrito: léelo y corrígelo si no es lo que se ve. Lo que quede sin foto no sale en el informe.</p>
          <div className={grilla}>
            <Casillero label="Foto principal de la unidad" foto={d.principal} onQuitar={() => set({ principal: null })}
              onFoto={file => poner(file, RATIO.principal, principal => set({ principal }))} />
            {d.fotos.map(f => casilla('fotos', f, MAX.foto, RATIO.foto))}
            {masFotos('fotos', 'Otras fotos (puedes elegir varias)', RATIO.foto)}
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Pruebas electrónicas (opcional)</h3>
          <div className={grilla}>
            {d.pruebas.map(f => casilla('pruebas', f, MAX.prueba, RATIO.prueba))}
            {masFotos('pruebas', 'Capturas del scanner', RATIO.prueba)}
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Datos</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FILAS.map(([k, label]) => (
              <label key={k} className="text-xs font-medium text-slate-600">{label.replace(/[*:]/g, '')}
                <input type={k === 'fecha' ? 'date' : 'text'} maxLength={70} value={d[k]} onChange={e => (k !== 'fecha' || e.target.value) && set({ [k]: e.target.value })} className={`${inp} mt-1`} />
                {k === 'horas' && fechaHor && <span className="font-normal text-slate-500">Último horómetro, del {fechaHor}</span>}
              </label>
            ))}
          </div>
          <label className="block text-xs font-medium text-slate-600 mt-3">Texto de presentación
            <textarea rows={2} maxLength={MAX.intro} value={d.intro} onChange={e => set({ intro: e.target.value })} className={`${inp} mt-1`} />
          </label>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[['conclusiones', 'Conclusiones'], ['recomendaciones', 'Recomendaciones']].map(([k, t]) => (
            <label key={k} className="text-sm font-semibold text-slate-900">{t} <span className="text-xs font-normal text-slate-500">(una por línea)</span>
              <textarea rows={5} maxLength={MAX.lista} value={d[k]} onChange={e => set({ [k]: e.target.value })} className={`${inp} mt-1 font-normal`} />
            </label>
          ))}
        </section>

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="sticky -bottom-4 sm:-bottom-5 bg-white border-t border-slate-200 py-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">{total} foto{total !== 1 ? 's' : ''}. Las fotos no se guardan en el sistema: descarga el PDF antes de cerrar.</p>
          <Button onClick={descargar} disabled={ocupado || !total}><FileText size={16} /> {ocupado ? 'Procesando…' : 'Descargar PDF'}</Button>
        </div>
      </div>
    </Modal>
  )
}
