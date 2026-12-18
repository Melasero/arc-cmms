export const ESTADOS_OT = {
  ABIERTA: 'abierta',
  EN_PROCESO: 'en_proceso',
  PENDIENTE: 'pendiente',
  CERRADA: 'cerrada',
  CANCELADA: 'cancelada',
}

export const TIPOS_MANTENIMIENTO = {
  PREVENTIVO: 'preventivo',
  CORRECTIVO: 'correctivo',
  PREDICTIVO: 'predictivo',
  EMERGENCIA: 'emergencia',
  INSPECCION: 'inspeccion',
}

export const PRIORIDADES = {
  BAJA: 'baja',
  MEDIA: 'media',
  ALTA: 'alta',
  CRITICA: 'critica',
}

export const LINEAS = {
  BLANCA: 'blanca',
  AMARILLA: 'amarilla',
}

export const TIPOS_EQUIPO_BLANCA = [
  'Volquete', 'Camioneta', 'Equipo Electrógeno', 'Luminaria', 'Ambulancia', 'Bus'
]

export const TIPOS_EQUIPO_AMARILLA = [
  'Excavadora', 'Cargador Frontal', 'Minicargador', 'Motoniveladora', 'Compactadora',
  'Bulldozer', 'Grúa', 'Retroexcavadora', 'Perforadora', 'Camión Volvo'
]

export const ESTADO_EQUIPO = {
  OPERATIVO: 'operativo',
  EN_MANTENIMIENTO: 'en_mantenimiento',
  INOPERATIVO: 'inoperativo',
  FUERA_SERVICIO: 'fuera_servicio',
  STAND_BY: 'stand_by',
}

export const BADGE_COLORS = {
  operativo:        'bg-emerald-100 text-emerald-700 border-emerald-200',
  en_mantenimiento: 'bg-amber-100 text-amber-700 border-amber-200',
  fuera_servicio:   'bg-red-100 text-red-700 border-red-200',
  inoperativo:      'bg-red-100 text-red-700 border-red-200',
  stand_by:         'bg-slate-100 text-slate-600 border-slate-200',
  abierta:          'bg-blue-100 text-blue-700 border-blue-200',
  en_proceso:       'bg-amber-100 text-amber-700 border-amber-200',
  pendiente:        'bg-orange-100 text-orange-700 border-orange-200',
  cerrada:          'bg-emerald-100 text-emerald-700 border-emerald-200',
  cancelada:        'bg-slate-100 text-slate-500 border-slate-200',
  baja:             'bg-slate-100 text-slate-500 border-slate-200',
  media:            'bg-blue-100 text-blue-700 border-blue-200',
  alta:             'bg-orange-100 text-orange-700 border-orange-200',
  critica:          'bg-red-100 text-red-700 border-red-200',
  preventivo:       'bg-violet-100 text-violet-700 border-violet-200',
  correctivo:       'bg-orange-100 text-orange-700 border-orange-200',
  predictivo:       'bg-purple-100 text-purple-700 border-purple-200',
  emergencia:       'bg-red-100 text-red-700 border-red-200',
  inspeccion:       'bg-cyan-100 text-cyan-700 border-cyan-200',
}
