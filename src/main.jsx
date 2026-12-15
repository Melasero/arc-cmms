import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Tras un deploy, una pestaña vieja pide chunks que ya no existen (ej. Visor3D) → pantalla en blanco.
// Recarga una vez para traer la versión nueva; el flag evita un bucle si el fallo es otro.
window.addEventListener('vite:preloadError', (e) => {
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
