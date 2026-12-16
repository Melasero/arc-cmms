import { X } from 'lucide-react'

// safeClose=true → no cierra al hacer clic fuera, y el X pide confirmación antes de cerrar
export function Modal({ open, onClose, title, children, size = 'md', safeClose = false }) {
  if (!open) return null
  const widths = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', '5xl': 'max-w-5xl', xl: 'max-w-6xl' }
  const handleClose = safeClose
    ? () => { if (window.confirm('¿Deseas cerrar? Se perderá el avance no guardado.')) onClose() }
    : onClose
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
      onClick={safeClose ? undefined : onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className={`relative bg-white border border-slate-200 rounded-2xl w-full ${widths[size]} max-h-[92dvh] flex flex-col shadow-xl`}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button onClick={handleClose}
            className="flex items-center justify-center w-9 h-9 rounded-xl bg-red-50 hover:bg-red-100 cursor-pointer text-red-500 hover:text-red-700 border border-red-200 transition-colors"
            title="Cerrar">
            <X size={20} strokeWidth={2.5} />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 p-4 sm:p-5">{children}</div>
      </div>
    </div>
  )
}
