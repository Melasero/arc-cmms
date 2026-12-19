// "KIT DE MANTENIMIENTO PM1 ARC-06" → ARC-006 PM1; línea amarilla por tipo de máquina ("...DE TRACTOR PM1")
export function esKitDe(desc, e, tipo) {
  const d = (desc || '').toUpperCase().replace(/\s+/g, '')
  if (tipo && !d.includes(tipo.toUpperCase())) return false
  const n = d.match(/ARC-?0*(\d+)/)
  if (n) return Number(n[1]) === Number((e.codigo || '').replace(/\D/g, ''))
  const maq = ['MOTONIVELADORA', 'TRACTOR', 'MINICARGADOR'].find(w => (e.nombre || '').toUpperCase().replace(/\s+/g, '').includes(w))
  return !!maq && d.includes(maq)
}
