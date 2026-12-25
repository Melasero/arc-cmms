import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'

// Cualquier guardado que falle avisa aquí, aunque la pantalla que lo pidió no muestre el error
export function AvisoError() {
  const qc = useQueryClient()
  const [aviso, setAviso] = useState(null)

  useEffect(() => qc.getMutationCache().subscribe((ev) => {
    if (ev.type === 'updated' && ev.action.type === 'error') setAviso({ texto: ev.action.error?.message || 'revisa la conexión' })
  }), [qc])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 10000)
    return () => clearTimeout(t)
  }, [aviso])

  return (
    <div role="alert" className="fixed inset-x-0 top-4 z-[70] flex justify-center px-4 pointer-events-none print:hidden">
      {aviso && (
        <p className="pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl bg-red-700 py-2 pl-4 pr-2 text-sm font-medium text-white shadow-lg">
          No se guardó: {aviso.texto}
          <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)} className="shrink-0 rounded-lg p-2 hover:bg-red-800"><X size={16} /></button>
        </p>
      )}
    </div>
  )
}
