import { PageHeader } from '../components/layout/PageHeader'
import OperativosEnVivo from '../components/OperativosEnVivo'

export default function EnVivo() {
  return (
    <div className="space-y-4">
      <PageHeader title="Operativos en vivo" subtitle="Marca si cada equipo está o no operativo y desde qué hora. Cuenta en la Disponibilidad." />
      <OperativosEnVivo puedeMarcar />
    </div>
  )
}
