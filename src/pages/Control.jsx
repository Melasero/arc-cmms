import { PageHeader } from '../components/layout/PageHeader'
import PedidosAlmacen from '../components/control/PedidosAlmacen'
import MecanicaBacklogs from '../components/control/MecanicaBacklogs'
import NeumaticosCobertura from '../components/control/NeumaticosCobertura'
import Soldadura from '../components/control/Soldadura'

// Todo contra todo en una sola pantalla: almacén, SOLPED, backlogs, PM, neumáticos y soldadura. Solo lee.
export default function Control() {
  return (
    <div className="space-y-6">
      <PageHeader title="Centro de Control" subtitle="Qué falta, qué pedir y qué ya se puede ejecutar · todo cruzado" />
      <PedidosAlmacen />
      <MecanicaBacklogs />
      <NeumaticosCobertura />
      <Soldadura />
    </div>
  )
}
