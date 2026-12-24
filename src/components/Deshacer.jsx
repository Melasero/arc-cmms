import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Undo2 } from 'lucide-react'
import { TABLAS, VENTANA, deshacer, leerVersion, suscribir, ultimaAccion } from '../lib/deshacer'

// En un campo de texto Ctrl+Z sigue borrando lo escrito, como siempre
const escribiendo = (el) => el.isContentEditable || el.tagName === 'TEXTAREA' ||
  (el.tagName === 'INPUT' && !['date', 'checkbox', 'radio', 'button', 'submit', 'file', 'range'].includes(el.type))

export function Deshacer() {
  const qc = useQueryClient()
  useSyncExternalStore(suscribir, leerVersion)
  const [, tic] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState(null)
  const accion = ultimaAccion()
  const hay = !!accion

  const ejecutar = useCallback(async () => {
    setOcupado(true)
    try {
      if (await deshacer()) setAviso({ texto: 'Cambio deshecho' })
    } catch (e) { setAviso({ texto: e.message, error: true }) }
    qc.invalidateQueries()
    setOcupado(false)
  }, [qc])

  useEffect(() => {
    if (!hay) return
    const t = setInterval(() => tic((n) => n + 1), 1000)
    const tecla = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z' || escribiendo(e.target)) return
      e.preventDefault()
      if (!e.repeat) ejecutar()
    }
    window.addEventListener('keydown', tecla)
    return () => { clearInterval(t); window.removeEventListener('keydown', tecla) }
  }, [hay, ejecutar])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 5000)
    return () => clearTimeout(t)
  }, [aviso])

  return (
    <div className="fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 pointer-events-none print:hidden">
      <div role="status">
        {aviso && <p className={`rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${aviso.error ? 'bg-red-700' : 'bg-emerald-700'}`}>{aviso.texto}</p>}
      </div>
      {hay && (
        <button type="button" onClick={ejecutar} disabled={ocupado}
          className="pointer-events-auto flex min-h-12 items-center gap-2 rounded-xl bg-slate-900 px-5 text-base font-semibold text-white shadow-lg hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-60 cursor-pointer">
          <Undo2 size={20} className="shrink-0" aria-hidden="true" />
          {ocupado ? 'Deshaciendo…' : `Deshacer: ${[...new Set(accion.ops.map((o) => TABLAS[o.tabla]))].join(' + ')}`}
          <span aria-hidden="true" className="shrink-0 whitespace-nowrap text-sm font-normal text-slate-300 tabular-nums">
            <span className="hidden lg:inline">Ctrl+Z · </span>{Math.max(1, Math.ceil((VENTANA - (Date.now() - accion.fin)) / 1000))} s
          </span>
        </button>
      )}
    </div>
  )
}
