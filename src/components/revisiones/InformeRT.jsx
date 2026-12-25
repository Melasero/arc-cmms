import { useState } from 'react'
import { Camera, Eye, FileText, Plus, X } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { RT_INTERVALO } from '../../hooks/useMonoxidoRT'
import { fotoJpeg } from '../../lib/formatoFrenos'
import { fechaFoto } from '../../lib/fechaFoto'
import { borradorInforme, pdfInformeTecnico, altoLista, ALTO_LISTA, FILAS, MAX, RATIO } from '../../lib/informeTecnico'
import logoArc from '../../assets/logo-arc.png'
import logoVolvo from '../../assets/logo-volvo.png'
import logoCat from '../../assets/logo-cat.png'

const inp = 'w-full min-h-11 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500'
// Etiqueta y ejemplo de cada campo, como en el generador original.
const CAMPOS = {
  fecha: ['Fecha'], codigo: ['Datos de la unidad (código)', 'CV-00444'], cliente: ['Cliente', 'AMERICAN RENT A CAR'],
  placa: ['Placa', 'BWB-885'], chasis: ['Chasis / VIN', '3KXG40GXRE938602'], modelo: ['Modelo', 'FMX MAX 540'],
  config: ['Configuración', '8x4'], horas: ['Horas', '12,655 h'], km: ['Kilometraje', '152,060 km'],
  trabajo: ['Tipo de trabajo', 'CAMBIO DE TURBOCOMPRESOR...'], tecnico: ['Técnico asignado', 'Luis Paico'],
}
const LISTAS = [
  ['conclusiones', 'Conclusiones (numeradas)', 'conclusión', i => `${i + 1}.-`, 'Ej. Se realizó cambio de turbocompresor por fractura de turbina.'],
  ['recomendaciones', 'Recomendaciones (con letras)', 'recomendación', i => `${String.fromCharCode(65 + i)}.`, 'Ej. Se recomienda cambio de turbocompresor cada 10,000 horas.'],
]
const LOGO_MARCA = { Volvo: logoVolvo, Caterpillar: logoCat }
const png = url => fetch(url).then(r => { if (!r.ok) throw new Error('No se pudo cargar el logo'); return r.arrayBuffer() }).then(b => new Uint8Array(b))

async function leerFoto(file, ratio) {
  // La principal y las pruebas van en recuadros más grandes.
  const foto = await fotoJpeg(file, ratio === RATIO.foto ? 1000 : 1400, ratio)
  return { ...foto, fecha: await fechaFoto(file), url: URL.createObjectURL(new Blob([foto.bytes], { type: 'image/jpeg' })) }
}

function Casillero({ label, foto, onFoto, onFecha, onQuitar, comentario, onComentario, max }) {
  return (
    <div className="relative border border-slate-200 rounded-xl p-2 flex flex-col gap-2">
      <label className={`cursor-pointer rounded-lg flex flex-col items-center justify-center gap-1 h-32 text-center overflow-hidden focus-within:ring-2 focus-within:ring-sky-500 ${foto ? '' : 'border-2 border-dashed border-slate-300 hover:border-sky-400'}`}>
        {foto ? <img src={foto.url} alt={label} className="h-full w-full object-contain" /> : <>
          <Camera size={24} className="text-slate-400" />
          <span className="text-sm text-slate-700 font-medium leading-tight px-1">{label}</span>
        </>}
        <input type="file" accept="image/*" aria-label={`Foto: ${label}`} className="sr-only" onChange={e => { onFoto(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {foto && (
        <button type="button" onClick={onQuitar} aria-label={`Quitar foto: ${label}`}
          className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-lg bg-white/90 text-red-600 border border-red-200 cursor-pointer"><X size={16} /></button>
      )}
      {foto && (
        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-600">Fecha y hora de la foto
            <input type="datetime-local" value={foto.fecha} onChange={e => onFecha(e.target.value)}
              className={`${inp} mt-1 min-w-0 px-1! text-xs`} />
          </label>
          {!foto.fecha && <p className="mt-1 text-xs text-amber-700">Esta foto no trae la fecha. Escríbela como sale en su marca de agua.</p>}
        </div>
      )}
      <textarea rows={5} maxLength={max} value={comentario} onChange={e => onComentario(e.target.value)}
        aria-label={`Comentario: ${label}`} placeholder="Comentario…" className={`${inp} resize-none text-xs`} />
      <p className="text-right text-xs text-slate-500">{comentario.length}/{max}</p>
    </div>
  )
}

// Informe técnico de una RT ya registrada: los datos salen del equipo y de la RT, solo faltan las fotos.
export function InformeRT({ equipo, rt, onClose }) {
  const [d, setD] = useState(() => {
    const { zonas, ...b } = borradorInforme(equipo, rt, RT_INTERVALO)
    return { ...b, conclusiones: b.conclusiones.split('\n'), recomendaciones: b.recomendaciones.split('\n'), principal: { foto: null, comentario: '' }, fotos: zonas.map((z, i) => ({ ...z, id: i })), pruebas: [] }
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [tope, setTope] = useState('')
  const setPrincipal = c => setD(p => ({ ...p, principal: { ...p.principal, ...c } }))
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

  const paraPdf = ({ foto, comentario }) => ({ bytes: foto.bytes, fecha: foto.fecha, comentario })
  const conFoto = k => d[k].filter(f => f.foto).map(paraPdf)
  const total = conFoto('fotos').length + conFoto('pruebas').length + (d.principal.foto ? 1 : 0)
  const excede = LISTAS.some(([k]) => altoLista(d[k]) > ALTO_LISTA)
  // Solo se rechaza el cambio que agranda una lista que ya no entra: acortar siempre se puede.
  const ponerLista = (k, items) => {
    if (altoLista(items) > ALTO_LISTA && altoLista(items) > altoLista(d[k])) return setTope(k)
    setTope(''); set({ [k]: items })
  }

  const generar = async () => {
    const [{ jsPDF }, arc, marca] = await Promise.all([import('jspdf'), png(logoArc), LOGO_MARCA[equipo.marca] ? png(LOGO_MARCA[equipo.marca]) : null])
    const pdf = pdfInformeTecnico(jsPDF, { arc, marca }, { ...d, conclusiones: d.conclusiones.join('\n'), recomendaciones: d.recomendaciones.join('\n'), principal: d.principal.foto && paraPdf(d.principal), fotos: conFoto('fotos'), pruebas: conFoto('pruebas') })
    return URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }))
  }
  const descargar = () => conAviso(async () => {
    const url = await generar()
    Object.assign(document.createElement('a'), { href: url, download: `Informe-Tecnico-${equipo.codigo}-${d.fecha}.pdf` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  })
  const verPrevia = () => {
    // La pestaña se abre antes del await para que el navegador no la bloquee.
    const w = window.open('', '_blank')
    if (!w) return setError('El navegador bloqueó la pestaña nueva. Permite las ventanas emergentes de este sitio o usa Descargar PDF.')
    w.opener = null
    conAviso(async () => {
      try {
        const url = await generar()
        w.location.href = url
        setTimeout(() => URL.revokeObjectURL(url), 60000)
      } catch (e) { w.close(); throw e }
    })
  }

  const casilla = (k, f, max, ratio) => (
    <Casillero key={f.id} label={f.label} foto={f.foto} max={max} comentario={f.comentario}
      onFoto={file => poner(file, ratio, foto => cambiar(k, f.id, { foto }))}
      onFecha={fecha => cambiar(k, f.id, { foto: { ...f.foto, fecha } })}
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
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Datos generales</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FILAS.map(([k]) => (
              <label key={k} className="text-xs font-medium text-slate-600">{CAMPOS[k][0]}
                <input type={k === 'fecha' ? 'date' : 'text'} maxLength={70} placeholder={CAMPOS[k][1]} value={d[k]} onChange={e => (k !== 'fecha' || e.target.value) && set({ [k]: e.target.value })} className={`${inp} mt-1`} />
                {k === 'horas' && fechaHor && <span className="font-normal text-slate-500">Último horómetro, del {fechaHor}</span>}
              </label>
            ))}
          </div>
          <label className="block text-xs font-medium text-slate-600 mt-3">Texto introductorio del informe
            <textarea rows={3} maxLength={MAX.intro} value={d.intro} onChange={e => set({ intro: e.target.value })} className={`${inp} mt-1`} />
          </label>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Fotos del servicio</h3>
          <p className="text-xs text-slate-500 mb-2">Cada foto se muestra en el PDF con su recuadro de COMENTARIO debajo (6 fotos por página). El comentario ya viene escrito: corrígelo si no es lo que se ve. Lo que quede sin foto no sale en el informe.</p>
          <div className={grilla}>
            <Casillero label="Foto principal de la unidad" foto={d.principal.foto} max={MAX.foto}
              comentario={d.principal.comentario} onComentario={comentario => setPrincipal({ comentario })}
              onFecha={fecha => setPrincipal({ foto: { ...d.principal.foto, fecha } })}
              onQuitar={() => setPrincipal({ foto: null })} onFoto={file => poner(file, RATIO.principal, foto => setPrincipal({ foto }))} />
            {d.fotos.map(f => casilla('fotos', f, MAX.foto, RATIO.foto))}
            {masFotos('fotos', 'Otras fotos (puedes elegir varias)', RATIO.foto)}
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Pruebas electrónicas</h3>
          <p className="text-xs text-slate-500 mb-2">Presión de colector, compresión de cilindros, desgaste de embrague, etc. (2 por página).</p>
          <div className={grilla}>
            {d.pruebas.map(f => casilla('pruebas', f, MAX.prueba, RATIO.prueba))}
            {masFotos('pruebas', 'Capturas del scanner', RATIO.prueba)}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-slate-900">Conclusiones</h3>
          {LISTAS.map(([k, titulo, punto, marca, ejemplo]) => (
            <div key={k} className="flex flex-col gap-2">
              <h4 className="text-xs font-semibold text-slate-700">{titulo}</h4>
              {!d[k].length && <p className="text-xs text-slate-500">Sin puntos agregados.</p>}
              {d[k].map((t, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span aria-hidden="true" className="w-7 shrink-0 pt-2 text-sm font-semibold text-slate-500">{marca(i)}</span>
                  <textarea rows={3} value={t} placeholder={ejemplo} aria-label={`${punto[0].toUpperCase()}${punto.slice(1)} ${i + 1}`}
                    onChange={e => ponerLista(k, d[k].map((x, j) => (j === i ? e.target.value.replace(/\n/g, ' ') : x)))} className={`${inp} min-w-0`} />
                  <button type="button" aria-label={`Borrar ${punto} ${i + 1}`} onClick={() => ponerLista(k, d[k].filter((_, j) => j !== i))}
                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-red-600 border border-red-200 hover:bg-red-50 cursor-pointer"><X size={16} /></button>
                </div>
              ))}
              <Button variant="outline" onClick={() => ponerLista(k, [...d[k], ''])} className="self-start min-h-11"><Plus size={16} /> Agregar punto</Button>
              {(tope === k || altoLista(d[k]) > ALTO_LISTA) && <p role="alert" className="text-xs text-red-600">Se llegó al tope de la hoja: acorta o borra un punto de {titulo.split(' ')[0].toLowerCase()}.</p>}
            </div>
          ))}
        </section>

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="sticky -bottom-4 sm:-bottom-5 bg-white border-t border-slate-200 py-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">{total} foto{total !== 1 ? 's' : ''}. Las fotos no se guardan en el sistema: descarga el PDF antes de cerrar.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={verPrevia} disabled={ocupado || excede} className="min-h-11"><Eye size={16} /> Vista previa PDF</Button>
            <Button onClick={descargar} disabled={ocupado || excede} className="min-h-11"><FileText size={16} /> {ocupado ? 'Procesando…' : 'Descargar PDF'}</Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
