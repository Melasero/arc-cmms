// Contenido del plan de acción. Lo que sale de los datos (cuántas veces, dónde, stock) lo calcula la página;
// aquí van los criterios técnicos. Torques, presiones y límites: los del manual Volvo / CAT del equipo.
export const INICIO = '2026-12-23'
export const BASE = ['2026-11-01', '2026-12-22'] // periodo "antes del plan"; antes de noviembre casi no hay OT

export const FAMILIAS = {
  faros: {
    nombre: 'Faros y luces', corto: 'Faros', responsable: 'Electricista',
    causa: 'Casi todo se cierra como "circuito abierto" o cableado: se cambia el foco, pero el conector sulfatado, el cable suelto o la vibración siguen ahí y lo vuelven a quemar.',
    definitiva: [
      'Medir voltaje en el conector con motor encendido. Si pasa de 28.8 V, revisar alternador y regulador antes de poner más focos.',
      'Cambiar el conector completo por uno sellado, con grasa dieléctrica. No más empalmes con cinta.',
      'Pasar el cable por tubo corrugado y fijarlo cada 20–30 cm, lejos de la tolva y del escape.',
      'Montar el faro sobre jebe y ponerle rejilla de protección.',
      'Probar luminarias LED selladas en un volquete durante 30 días; si no fallan, pasar al resto.',
    ],
    regla: 'Si el mismo faro falla 2 veces en 14 días, no se cambia el foco: se renueva el tramo de cable y el conector.',
    repuestos: [
      ['Foco R5W 24V', ['FONAR5W'], 40], ['Foco H7 24V', ['FONAH7'], 16], ['Faro posterior combinado LH', ['82483074'], 2],
      ['Conector de faro combinado', ['CFE321827'], 8], ['Faro pirata', ['FAPI'], 6],
    ],
  },
  camara: {
    nombre: 'Cámara de retroceso', corto: 'Cámara', responsable: 'Electricista',
    causa: 'Se repara el mismo cable una y otra vez. Cada empalme nuevo es otro punto por donde entra agua y barro.',
    definitiva: [
      'Cambiar el juego completo: cámara, cable de una sola pieza y conector. No reparar por tramos.',
      'Pedir cámara IP69K para 24 V, que resista lavado a presión.',
      'Llevar el cable por dentro del chasís, en corrugado y con holgura donde se mueve.',
      'Ponerle una visera metálica y no apuntarle la hidrolavadora.',
      'La cámara que se saca se prueba en banco; si sirve, queda como repuesto de auxilio.',
    ],
    regla: 'A la 2.ª falla en 14 días se cambia el juego completo. Prohibido otro empalme.',
    repuestos: [['Cámara de retroceso completa', ['CARE001'], 2]],
  },
  abs: {
    nombre: 'ABS', corto: 'ABS', responsable: 'Mecánico de frenos y electricista',
    causa: 'Primero se limpia, luego se cambia el sensor y al final se termina cambiando rodaje y aro dentado. El juego del rodaje separa el sensor del aro y la falla regresa.',
    definitiva: [
      'Leer el código con el escáner y anotar la posición (P1 a P6) en la OT.',
      'Medir la resistencia del sensor y revisar su cable desde la rueda hasta el módulo.',
      'Levantar la rueda y medir el juego del rodaje. Si está fuera del manual, el sensor nuevo no va a durar.',
      'Revisar el aro dentado: dientes golpeados, óxido o barro pegado.',
      'Cambiar juntos lo que esté mal, empujar el sensor hasta el tope, borrar el código y probar en ruta.',
    ],
    regla: 'A la 2.ª falla en la misma posición se desarma la bocamasa y se revisan juntos rodaje, aro dentado y sensor. No se acepta "se limpió".',
    repuestos: [
      ['Sensor ABS posterior (todas las posiciones)', ['23389994', '23389995', '23389996', '23389997'], 4], ['Sensor ABS delantero', ['23872083'], 2],
      ['Aro dentado posterior', ['22537018'], 4], ['Aro dentado delantero', ['21210537'], 2],
      ['Rodaje posterior', ['21036050'], 2], ['Kit rodaje delantero', ['FE631903.05.AM'], 1],
    ],
  },
  potencia: {
    nombre: 'Pérdida de potencia y temperatura', corto: 'Potencia', responsable: 'Mecánico de motor',
    causa: 'Se cambia el turbo o se limpia una pieza sin encontrar por qué falló. En altura el turbo trabaja más exigido: un filtro tapado, una fuga de aire o un escape obstruido lo malogra de nuevo.',
    definitiva: [
      '1. Leer códigos. Si hay código de AdBlue o NOx, el motor se limita solo: resolver eso primero.',
      '2. Filtro de aire: revisar el indicador de restricción. Cambiarlo; sopletearlo daña el papel y deja pasar polvo.',
      '3. Probar con presión el circuito del turbo al motor: intercooler, mangueras y abrazaderas.',
      '4. Medir contrapresión del escape. Si el catalizador está tapado, se cambia o se limpia fuera del equipo.',
      '5. Combustible: filtros, agua en el separador y presión de alimentación.',
      '6. Radiador e intercooler: lavar por fuera y revisar ventilador, termostato y nivel.',
      '7. Recién aquí medir el juego del turbo y revisar su entrada y retorno de aceite.',
    ],
    regla: 'Ningún turbo se cambia sin los 7 pasos llenos en la OT. Con turbo nuevo: cambiar aceite y filtro, limpiar la línea de aceite y retirar restos del intercooler.',
    aviso: 'No perforar catalizadores: sube los gases dentro de la mina. Después de tocar motor o escape, medir CO y registrarlo en Monóxido CO.',
    repuestos: [
      ['Turbocompresor', ['23005661'], 1], ['Kit filtro de aire', ['21693755', 'X773026', 'DO21693765'], 8],
      ['Intercooler', ['IS20122762'], 1], ['Manguera de intercooler', ['21259899'], 2],
      ['Filtro de combustible', ['21380475'], 6], ['Filtro separador', ['P550529', '20976003'], 6], ['Sensor NOx', ['22827993', 'FE2269003'], 1],
    ],
  },
}
export const OTRAS = { llantas: 'Llantas', suspension: 'Muelles y suspensión', estructura: 'Fisuras' }

export const RUTINA = [
  ['Cada guardia, antes de bajar', 'Operador y mecánico de guardia · 10 min por equipo', [
    'Prender todas las luces, faro pirata y circulina; mirar la cámara en reversa.',
    'Contacto puesto: ver si queda prendido ABS, motor o AdBlue. Foto al tablero si hay código.',
    'Presión y daños de llantas; tuercas de rueda.',
    'Fugas de aceite, refrigerante y aire. Drenar tanques de aire.',
    'Si falla luces, frenos, dirección o cámara, el equipo no baja hasta corregirlo.',
  ]],
  ['Cada semana, en la parada programada', 'Mecánico y electricista · 2 a 3 h, junto al engrase', [
    'Cerrar los problemas que se repiten en ese equipo (ver agenda).',
    'Revisar conectores de faros, cámara y ABS; limpiar aros dentados.',
    'Indicador de filtro de aire, mangueras y abrazaderas del turbo.',
    'Lavar radiador e intercooler por fuera, sin apuntar a conectores.',
    'Muelles, abrazaderas, tolva y chasís: buscar fisuras cuando son chicas.',
  ]],
  ['En cada PM', 'Taller · 300 h volquetes, 250 h línea amarilla', [
    'Leer y guardar códigos con escáner.',
    'Medir juego de rodajes en las 6 posiciones y resistencia de los 6 sensores ABS.',
    'Prueba de presión de admisión y medición de carga del alternador.',
    'Medir juego del turbo y anotarlo para ver si crece.',
    'Medir CO y compararlo con el PM anterior.',
  ]],
  ['Cada lunes, 20 minutos', 'Jefe de taller, planner y almacén', [
    'Abrir esta pestaña y revisar la agenda de 7 días.',
    'Definir qué volquete para cada día y separar sus repuestos la tarde anterior.',
    'Pedir lo que está bajo el mínimo.',
    'Revisar por qué volvió cada falla repetida.',
  ]],
]
