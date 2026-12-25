import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Layout } from './components/layout/Layout'
import { AuthGate } from './components/AuthGate'
import { ErrorPantalla } from './components/ErrorPantalla'
import { Deshacer } from './components/Deshacer'
import { AvisoError } from './components/AvisoError'
import Dashboard from './pages/Dashboard'
import { Equipos } from './pages/Equipos'
import { OrdenesTrabajo } from './pages/OrdenesTrabajo'
import Mantenimiento from './pages/Mantenimiento'
import Backlogs from './pages/Backlogs'
import Almacen from './pages/Almacen'
import Pedidos from './pages/Pedidos'
import Horometros from './pages/Horometros'
import Neumaticos from './pages/Neumaticos'
import Monoxido from './pages/Monoxido'
import Frenos from './pages/Frenos'
import RevisionesTecnicas from './pages/RevisionesTecnicas'
import Campo from './pages/Campo'
import AlmacenMovil from './pages/AlmacenMovil'
import Observaciones from './pages/Observaciones'
import EnVivo from './pages/EnVivo'
import Control from './pages/Control'
import PlanAccion from './pages/PlanAccion'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 1000 * 60 * 2, retry: 1 } },
})

export default function App() {
  return (
    <ErrorPantalla>
    <QueryClientProvider client={queryClient}>
      <AuthGate>
      <BrowserRouter basename="/arc-cmms">
        <Routes>
          <Route path="campo" element={<Campo />} />
          <Route path="almacen-movil" element={<AlmacenMovil />} />
          <Route path="operaciones-movil" element={<Campo perfil="operaciones" />} />
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="equipos" element={<Equipos />} />
            <Route path="ordenes" element={<OrdenesTrabajo />} />
            <Route path="mantenimiento" element={<Mantenimiento />} />
            <Route path="neumaticos" element={<Neumaticos />} />
            <Route path="backlogs" element={<Backlogs />} />
            <Route path="almacen" element={<Almacen />} />
            <Route path="pedidos" element={<Pedidos />} />
            <Route path="horometros" element={<Horometros />} />
            <Route path="monoxido" element={<Monoxido />} />
            <Route path="frenos" element={<Frenos />} />
            <Route path="revisiones-tecnicas" element={<RevisionesTecnicas />} />
            <Route path="observaciones" element={<Observaciones />} />
            <Route path="en-vivo" element={<EnVivo />} />
            <Route path="control" element={<Control />} />
            <Route path="plan-accion" element={<PlanAccion />} />
            <Route path="reportes" element={<Navigate to="/" replace />} />
            <Route path="disponibilidad" element={<Navigate to="/" replace />} />
            <Route path="repuestos" element={<Navigate to="/backlogs" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Deshacer />
      <AvisoError />
      </AuthGate>
    </QueryClientProvider>
    </ErrorPantalla>
  )
}
