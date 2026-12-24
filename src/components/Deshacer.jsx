import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { TABLAS, deshacer, ultimaAccion } from '../lib/deshacer'

// En un campo de texto Ctrl+Z sigue borrando lo escrito, como siempre
const escribiendo = (el) => el.isContentEditable || el.tagName === 'TEXTAREA' ||
  (el.tagName === 'INPUT' && !['date', 'checkbox', 'radio', 'button', 'submit', 'file', 'range'].includes(el.type))

// Sin botón: solo Ctrl+Z, y un aviso breve de qué se deshizo
export function Deshacer() {
  const qc = useQueryClient()
  const [aviso, setAviso] = useState(null)

  useEffect(() => {
    const tecla = async (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key?.toLowerCase() !== 'z' || escribiendo(e.target)) return
      e.preventDefault()
      if (e.repeat) return
      const accion = ultimaAccion()
      if (!accion) return setAviso({ texto: 'Nada que deshacer: solo tu último cambio, hasta 30 segundos después' })
      const que = [...new Set(accion.ops.map((o) => TABLAS[o.tabla]))].join(' + ')
      try {
        if (await deshacer()) setAviso({ texto: `Cambio deshecho: ${que}`, ok: true })
      } catch (err) { setAviso({ texto: err.message, error: true }) }
      qc.invalidateQueries()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [qc])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 5000)
    return () => clearTimeout(t)
  }, [aviso])

  return (
    <div role="status" className="fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4 pointer-events-none print:hidden">
      {aviso && <p className={`rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${aviso.error ? 'bg-red-700' : aviso.ok ? 'bg-emerald-700' : 'bg-slate-800'}`}>{aviso.texto}</p>}
    </div>
  )
}
