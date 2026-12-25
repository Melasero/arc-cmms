import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Tras un deploy, una pestaña vieja pide chunks que ya no existen (ej. Visor3D) → pantalla en blanco.
// Recarga una vez para traer la versión nueva; el flag evita un bucle si el fallo es otro.
window.addEventListener('vite:preloadError', (e) => {
  // Con una ventana abierta, recargar borraría lo escrito: se deja fallar y quien importa muestra este aviso.
  if (document.querySelector('.fixed.inset-0')) {
    try { e.payload.message = 'Salió una versión nueva de la página y esta quedó antigua. Anota lo que tengas escrito y recarga la página.' } catch { /* error sin mensaje editable */ }
    return
  }
  try { if (sessionStorage.getItem('recargado-por-deploy')) return; sessionStorage.setItem('recargado-por-deploy', '1') } catch { /* sin storage: recarga igual */ }
  e.preventDefault()
  location.reload()
})
window.addEventListener('load', () => setTimeout(() => { try { sessionStorage.removeItem('recargado-por-deploy') } catch { /* nada */ } }, 10000))

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
