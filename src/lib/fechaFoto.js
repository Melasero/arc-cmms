// Fecha y hora REAL de captura de una foto, como 'AAAA-MM-DDTHH:mm'. Si no se sabe, '': nunca se inventa
// (file.lastModified, DateTime 0x0132 y el nombre de WhatsApp no son la hora de la toma).

const armar = (a, m, d, h, min) => {
  const dia = new Date(Date.UTC(+a, m - 1, +d))
  const existe = +a > 0 && dia.getUTCMonth() === m - 1 && dia.getUTCDate() === +d && h < 24 && min < 60
  return existe ? `${a}-${m}-${d}T${h}:${min}` : ''
}

// EXIF DateTimeOriginal (0x9003, dentro del ExifIFD 0x8769) de un JPEG.
export function fechaDeBytes(u8) {
  try {
    const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
    if (v.getUint16(0) !== 0xffd8) return ''
    for (let p = 2; v.getUint8(p) === 0xff; p += 2 + v.getUint16(p + 2)) {
      if (v.getUint8(p + 1) === 0xda) return '' // empieza la imagen: ya no hay cabeceras
      if (v.getUint8(p + 1) !== 0xe1 || v.getUint32(p + 4) !== 0x45786966) continue // APP1 "Exif"
      const tiff = p + 10, orden = v.getUint16(tiff)
      if (orden !== 0x4949 && orden !== 0x4d4d) return ''
      const le = orden === 0x4949, n16 = o => v.getUint16(tiff + o, le), n32 = o => v.getUint32(tiff + o, le)
      // Posición del valor (4 bytes) de la etiqueta dentro del directorio que empieza en ifd.
      const buscar = (ifd, tag) => {
        for (let i = 0, n = n16(ifd); i < n; i++) if (n16(ifd + 2 + i * 12) === tag) return ifd + 10 + i * 12
      }
      const exif = buscar(n32(4), 0x8769), original = exif && buscar(n32(exif), 0x9003)
      if (!original) return ''
      const txt = String.fromCharCode(...u8.subarray(tiff + n32(original), tiff + n32(original) + 19))
      const f = txt.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):\d\d$/)
      return f ? armar(...f.slice(1)) : ''
    }
    return ''
  } catch { return '' } // datos cortados o corruptos
}

// Nombre que pone la cámara: 20261224_155712.jpg (o con IMG_).
export function fechaDeNombre(nombre) {
  const f = nombre.match(/^(?:IMG_)?(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)\d\d(?!\d)/i)
  return f ? armar(...f.slice(1)) : ''
}

export async function fechaFoto(file) {
  const cabecera = await file.slice(0, 256 * 1024).arrayBuffer().catch(() => new ArrayBuffer(0))
  return fechaDeBytes(new Uint8Array(cabecera)) || fechaDeNombre(file.name ?? '')
}
