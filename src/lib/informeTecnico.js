// Informe técnico de RT en PDF: mismo formato que melasero.github.io/informe-tecnico-arc
export const MAX = { intro: 280, foto: 115, prueba: 260, lista: 1500 }

const INTRO = 'El siguiente informe contiene imágenes descriptivas del servicio realizado. Al final del documento podrá encontrar algunas conclusiones y recomendaciones que debe tener en consideración.'
const fechaPe = iso => iso.split('-').reverse().join('/')
const masDias = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }

const AMARILLA = [
  ['Horómetro', 'Horómetro: registra {horas} horas de trabajo.'],
  ['Tablero', 'Tablero de instrumentos operativo y testigos legibles.'],
  ['Mandos', 'Mandos y consola en buen estado físico, sin roturas.'],
  ['Pedales', 'Pedales en el piso de la cabina operativos.'],
  ['Luces', 'Luces y circulina operativas.'],
  ['Rotulado', 'Placa o rótulo lateral legible con el código {codigo}.'],
  ['Extintor', 'Cuenta con extintor portátil montado en su soporte.'],
  ['Cono y cintas', 'Porta cono de seguridad con cinta reflectiva y rombo NFPA.'],
]
const NEUMATICOS = ['Neumáticos', 'Neumáticos con cocada operativa, sin cortes ni deformaciones.']

// Casilleros de foto por tipo, con las frases de los informes de RT ya emitidos por el taller.
const TIPOS = {
  volquete: {
    modelo: 'FMX 540', config: '6X4',
    lavado: 'Realizar lavado a presión en bajos, suspensión, diferenciales y motor para eliminar el polvo mineral acumulado y facilitar la inspección visual.',
    zonas: [
      ['Frente y placa', 'Placa {placa} legible, parabrisas íntegro, luces principales, neblineros y circulina operativos.'],
      ['Luces posteriores', 'Luces posteriores OK, encienden en su totalidad.'],
      ['Tablero', 'Tablero operativo. Horómetro: {horas} h.'],
      ['Cámara de retroceso', 'Pantalla multimedia y cámara de retroceso operativas con imagen nítida.'],
      ['Jaula antivuelco', 'Jaula antivuelco (ROPS) acolchada, en buen estado.'],
      ['Sistema contra incendios', 'Sistema contra incendios: panel de control y actuador manual operativos.'],
      ['Neumático delantero', 'Neumático delantero: cocada con buena profundidad y flanco íntegro, sin cortes ni deformaciones.'],
      ['Neumáticos posteriores', 'Neumáticos posteriores: cocada operativa en ejes de tracción, sin cortes estructurales.'],
      ['Suspensión', 'Suspensión: muelles posteriores y buggie íntegros, sin fisuras ni hojas rotas.'],
      ['Eje posterior', 'Diferencial posterior, barra en V, pulmones de freno y cardán íntegros, sin fugas.'],
      ['Hidráulico', 'Tanque hidráulico, cilindro telescópico y mangueras íntegros, sin fugas.'],
      ['Tolva', 'Tolva íntegra, sin fisuras.'],
      ['Tanques de aire', 'Tanques de aire, válvulas y secador sin fugas ni daños.'],
      ['Baterías', 'Sistema de protección de baterías OK.'],
      ['Extintor, conos y pala', 'Extintor PQS, conos, pala, pico y cintas reflectivas completos.'],
    ],
  },
  tractor: {
    modelo: 'TRACTOR D5K', config: 'ORUGAS',
    lavado: 'Lavar el tren de rodaje, los cilindros hidráulicos y limpiar los vidrios de la cabina.',
    zonas: [
      ['Hoja topadora', 'Hoja topadora (cuchilla) y cilindros hidráulicos con buen funcionamiento.'],
      ['Orugas', 'Zapatas de las orugas, rueda cabilla (sprocket) y bastidores de rodillos OK.'],
      ...AMARILLA,
    ],
  },
  motoniveladora: {
    modelo: 'MOTONIVELADORA 140K', config: '',
    lavado: 'Lavar los bajos, los cilindros hidráulicos y limpiar los vidrios de la cabina.',
    zonas: [
      ['Hoja y tornamesa', 'Hoja vertedera, tornamesa y cilindros hidráulicos con buen funcionamiento.'],
      NEUMATICOS, ...AMARILLA,
    ],
  },
  minicargador: {
    modelo: 'MINICARGADOR', config: '',
    lavado: 'Lavar los bajos, los cilindros hidráulicos y limpiar los vidrios de la cabina.',
    zonas: [
      ['Cucharón y brazos', 'Cucharón, brazos y cilindros hidráulicos con buen funcionamiento.'],
      NEUMATICOS, ...AMARILLA,
    ],
  },
  camioneta: {
    modelo: 'CAMIONETA', config: '',
    lavado: 'Lavar los bajos y la suspensión para facilitar la inspección visual.',
    zonas: [
      ['Frente y placa', 'Placa {placa} legible, parabrisas íntegro y luces delanteras operativas.'],
      ['Luces posteriores', 'Luces posteriores OK, encienden en su totalidad.'],
      ['Tablero', 'Tablero operativo, sin testigos de falla encendidos.'],
      ['Cabina', 'Asientos y cinturones de seguridad en buen estado.'],
      ['Jaula antivuelco', 'Jaula antivuelco en buen estado, sin fisuras.'],
      NEUMATICOS,
      ['Neumático de repuesto', 'Neumático de repuesto, gata y llave de ruedas completos.'],
      ['Suspensión', 'Suspensión íntegra, sin fisuras ni fugas.'],
      ['Motor', 'Motor sin fugas y niveles de fluidos correctos.'],
      ['Batería', 'Batería fija, con bornes limpios y protegidos.'],
      ['Extintor, conos y botiquín', 'Extintor, conos y botiquín completos.'],
    ],
  },
}

// Todo lo que se puede llenar solo a partir del equipo y de la RT registrada (rt.fecha 'AAAA-MM-DD…').
export function borradorInforme(eq, rt, intervalo) {
  const tipo = (eq.tipo ?? '').toLowerCase()
  const T = TIPOS[tipo] ?? { modelo: eq.modelo ?? '', config: '', zonas: AMARILLA }
  const fecha = rt.fecha.slice(0, 10)
  const horas = eq.horas_uso != null ? String(Math.round(eq.horas_uso)) : ''
  const v = { placa: eq.placa ?? '', horas: horas || '____', codigo: eq.codigo }
  const unidad = `La unidad ${T.modelo} (${eq.placa ? `placa ${eq.placa} / ` : ''}código ${eq.codigo})`
  const f = fechaPe(fecha)
  const obs = (rt.observaciones ?? '').split('\n').map(s => s.trim()).filter(Boolean)
  const conclusion = {
    observado: `${unidad} quedó OBSERVADA en la revisión técnica del ${f}.`,
    rechazado: `${unidad} NO aprobó la revisión técnica del ${f}.`,
  }[rt.resultado] ?? `${unidad} se encuentra operativamente apta y aprobó la revisión técnica del ${f}.`
  const recomendacion = rt.resultado === 'aprobado'
    ? `Programar la próxima revisión técnica antes del ${fechaPe(masDias(fecha, intervalo))}.`
    : 'Levantar las observaciones y volver a presentar la unidad a revisión técnica.'
  return {
    fecha, codigo: eq.codigo, cliente: 'AMERICAN RENT A CAR', placa: eq.placa || 'N/A', chasis: eq.serie ?? '',
    modelo: T.modelo, config: T.config, horas, km: '', trabajo: 'REVISIÓN TÉCNICA MENSUAL', tecnico: (rt.tecnico ?? '').toUpperCase(),
    intro: INTRO,
    conclusiones: [conclusion, ...obs].join('\n'),
    recomendaciones: [recomendacion, T.lavado].filter(Boolean).join('\n'),
    zonas: T.zonas.map(([label, txt]) => ({ label, comentario: txt.replace(/\{(\w+)\}/g, (_, k) => v[k]) })),
  }
}

export const FILAS = [
  ['fecha', 'FECHA:'], ['codigo', 'DATOS DE LA UNIDAD:'], ['cliente', '*CLIENTE:'], ['placa', '*PLACA:'], ['chasis', '*CHASIS:'],
  ['modelo', '*MODELO:'], ['config', '*CONFIGURACIÓN:'], ['horas', '*HORAS:'], ['km', '*KILOMETRAJE:'],
  ['trabajo', '*TIPO DE TRABAJO:'], ['tecnico', '*TECNICO:'],
]

// shortcut: estima el ancho (4.3 pt por letra, 6.2 las mayúsculas, líneas de 460 pt) sin medir la fuente; si falla el tope, medir con jsPDF.
const lineasDe = t => Math.ceil((t.trim().length * 4.3 + (t.match(/\p{Lu}/gu)?.length ?? 0) * 1.9) / 460) || 1
export const altoLista = items => items.reduce((h, t) => h + lineasDe(t) * 11.9 + 4, 0)
export const ALTO_LISTA = 298 // caja de 314 pt menos su padding de 8

// Proporción ancho/alto de cada casillero: al subirlas, las fotos se ajustan a ella sin perder la marca de agua (fotoJpeg).
const X0 = 38.5, ANCHO = 518.28, COL = ANCHO * 0.475
export const RATIO = { principal: (ANCHO * 0.75) / 280, foto: COL / 164, prueba: ANCHO / 250 }

// d: borrador + { principal?: { bytes, comentario?, fecha? 'AAAA-MM-DDTHH:mm' }, fotos: [{ bytes, comentario, fecha? }], pruebas: [igual] }; logos: { arc, marca? } en bytes PNG
export function pdfInformeTecnico(jsPDF, logos, d) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight()
  const AZUL = '#1e3a8a', ARRIBA = 82
  let pag = 0
  const letra = (size, bold, color = '#000000') => pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color)
  const centrado = (txt, y, size, raya = true, x = W / 2) => {
    letra(size, true); pdf.text(txt, x, y, { align: 'center' })
    const w = pdf.getTextWidth(txt)
    if (raya) pdf.setDrawColor('#000000').setLineWidth(0.8).line(x - w / 2, y + 2, x + w / 2, y + 2)
  }
  const caja = (x, y, w, h) => pdf.setDrawColor('#000000').setLineWidth(1).rect(x, y, w, h)
  // Fecha y hora de la toma, abajo a la derecha: la marca de agua del celular va a la izquierda.
  const sello = (fecha, derecha, abajo) => {
    const m = fecha?.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/)
    if (!m) return
    const [, a, mes, dia, h, min] = m
    const txt = `${dia}/${mes}/${a} ${h % 12 || 12}:${min} ${h < 12 ? 'a.m.' : 'p.m.'}`
    letra(8, true, '#ffffff')
    const w = pdf.getTextWidth(txt) + 8
    pdf.setFillColor('#000000').rect(derecha - w - 3, abajo - 16, w, 13, 'F')
    pdf.text(txt, derecha - 7, abajo - 6.5, { align: 'right' })
  }
  const imagen = ({ bytes, fecha }, x, y, w, h) => { pdf.addImage(bytes, 'JPEG', x, y, w, h); caja(x, y, w, h); sello(fecha, x + w, y + h) }
  const logo = (bytes, alias, x, y, w, h, derecha) => {
    const p = pdf.getImageProperties(bytes), k = Math.min(w / p.width, h / p.height)
    pdf.addImage(bytes, 'PNG', derecha ? x + w - p.width * k : x, y + (h - p.height * k) / 2, p.width * k, p.height * k, alias)
  }

  const pagina = () => {
    if (pag++) pdf.addPage()
    pdf.setDrawColor(AZUL).setLineWidth(2.5).roundedRect(17.25, 17.25, W - 34.5, H - 34.5, 10, 10)
    logo(logos.arc, 'arc', X0, 30.5, 88, 36)
    if (logos.marca) logo(logos.marca, 'marca', X0 + ANCHO - 60, 30.5, 60, 36, true)
    pdf.setDrawColor(AZUL).setLineWidth(1.5).line(X0, 73, X0 + ANCHO, 73)
    const y = H - 70
    pdf.line(X0, y, X0 + ANCHO, y)
    letra(6)
    pdf.text(['Av. Nicolás Arriola 565 Int. 201, La Victoria - Lima, Perú', 'Central: (01) 631 1060 - ventas@american-rentacar.com',
      'Servicios: Transporte de mineral y desmonte - Movimiento de tierras - Alquiler 4x4 - Transporte de personal'], X0, y + 13, { lineHeightFactor: 1.4 })
    // Como el original: badge ajustado a su texto y el número a 8 pt a su derecha.
    letra(8, true)
    const nw = pdf.getTextWidth(String(pag))
    letra(9, true)
    const bw = pdf.getTextWidth('VENTAS') + 18, bx = X0 + ANCHO - nw - 8 - bw, cx = bx + bw / 2
    pdf.setLineWidth(1).roundedRect(bx, y + 6, bw, 32, 4, 4)
    letra(7, true, AZUL); pdf.text('ARC', cx, y + 15, { align: 'center' })
    letra(9, true); pdf.text('VENTAS', cx, y + 25, { align: 'center' })
    letra(6.5); pdf.text('993 573 011', cx, y + 34, { align: 'center' })
    letra(8, true); pdf.text(String(pag), X0 + ANCHO, y + 25, { align: 'right' })
  }

  const comentario = (txt, x, y, w, h) => {
    caja(x, y, w, h)
    letra(8, true); pdf.text('COMENTARIO:', x + 4, y + 11)
    const sangria = pdf.getTextWidth('COMENTARIO: ')
    letra(8)
    let linea = '', yy = y + 11, x1 = x + 4 + sangria
    // Una palabra más ancha que la caja se parte, y lo que no entra en alto se oculta (como el original).
    const escribir = () => yy <= y + h - 4 && pdf.text(linea, x1, yy)
    for (const p of (txt ?? '').split(/\s+/).filter(Boolean).flatMap(p => pdf.splitTextToSize(p, w - 8 - sangria))) {
      const prueba = linea ? `${linea} ${p}` : p
      if (linea && pdf.getTextWidth(prueba) > x + w - 4 - x1) { escribir(); linea = p; yy += 10.8; x1 = x + 4 }
      else linea = prueba
    }
    if (linea) escribir()
  }

  // Portada
  pagina()
  centrado('INFORME TECNICO', ARRIBA + 14, 15)
  let y = ARRIBA + 28
  for (const [k, label] of FILAS) {
    caja(X0, y, ANCHO * 0.35, 19.5); caja(X0 + ANCHO * 0.35, y, ANCHO * 0.65, 19.5)
    letra(9, true); pdf.text(label, X0 + 4.5, y + 13)
    letra(9); pdf.text(k === 'fecha' ? fechaPe(d.fecha) : String(d[k] ?? ''), X0 + ANCHO * 0.35 + 4.5, y + 13)
    y += 19.5
  }
  letra(9, false, '#111111')
  const intro = pdf.splitTextToSize(d.intro, ANCHO)
  pdf.text(d.intro, X0, y + 18, { maxWidth: ANCHO, align: 'justify', lineHeightFactor: 1.45 })
  y += 18 + intro.length * 13 + 12
  if (d.principal) {
    centrado('UNIDAD INVOLUCRADA', y, 11)
    const w = ANCHO * 0.75, x = (W - w) / 2
    imagen(d.principal, x, y + 12, w, 280)
    if (d.principal.comentario?.trim()) comentario(d.principal.comentario, x, y + 296, w, 40)
  }

  // Fotos del servicio: 6 por hoja
  d.fotos.forEach((f, i) => {
    if (i % 6 === 0) pagina()
    const x = X0 + (i % 2) * (ANCHO - COL), yy = ARRIBA + Math.floor((i % 6) / 2) * 220
    imagen(f, x, yy, COL, 164)
    comentario(f.comentario, x, yy + 168, COL, 40)
  })

  // Pruebas electrónicas: 2 por hoja
  d.pruebas.forEach((f, i) => {
    if (i % 2 === 0) {
      pagina()
      letra(10, true); pdf.text('PRUEBAS ELECTRONICAS', X0, ARRIBA + 10)
      pdf.setDrawColor('#000000').setLineWidth(0.8).line(X0, ARRIBA + 12, X0 + pdf.getTextWidth('PRUEBAS ELECTRONICAS'), ARRIBA + 12)
    }
    const yy = ARRIBA + 24 + (i % 2) * 318
    imagen(f, X0, yy, ANCHO, 250)
    comentario(f.comentario, X0, yy + 254, ANCHO, 52)
  })

  // Cierre
  pagina()
  const lista = (titulo, txt, y0, marca) => {
    letra(10, true); pdf.text(titulo, X0, y0)
    pdf.setDrawColor('#000000').setLineWidth(0.8).line(X0, y0 + 2, X0 + pdf.getTextWidth(titulo), y0 + 2)
    caja(X0, y0 + 10, ANCHO, 314)
    let yy = y0 + 27
    txt.split('\n').map(s => s.trim()).filter(Boolean).forEach((item, i) => {
      letra(8.5, true); pdf.text(marca(i), X0 + 9, yy)
      letra(8.5)
      const lineas = pdf.splitTextToSize(item, ANCHO - 36)
      pdf.text(lineas, X0 + 27, yy, { lineHeightFactor: 1.4 })
      yy += lineas.length * 11.9 + 4
    })
  }
  lista('CONCLUSIONES:', d.conclusiones, ARRIBA + 9, i => `${i + 1}.-`)
  lista('RECOMENDACIONES', d.recomendaciones, ARRIBA + 357, i => `${String.fromCharCode(65 + i)}.`)
  return pdf.output('arraybuffer')
}
