// Borrador del informe técnico guardado en este equipo (IndexedDB: con las fotos no entra en localStorage).
const DIAS = 15

async function operar(fn) {
  const db = await new Promise((ok, mal) => {
    const r = indexedDB.open('arc-borradores', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('rt')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => mal(r.error)
  })
  try {
    await new Promise((ok, mal) => {
      const t = db.transaction('rt', 'readwrite')
      fn(t.objectStore('rt'))
      t.oncomplete = ok
      t.onabort = () => mal(t.error)
    })
  } finally { db.close() }
}

const porFoto = (d, fn) => {
  const una = f => (f.foto ? { ...f, foto: fn(f.foto) } : f)
  return { ...d, principal: una(d.principal), fotos: d.fotos.map(una), pruebas: d.pruebas.map(una) }
}

// La url de cada foto solo vive en la pestaña que la creó: no se guarda, se recrea al leer.
export const guardarBorrador = async (clave, d) => {
  const limpio = porFoto(d, ({ bytes, fecha }) => ({ bytes, fecha }))
  await operar(s => s.put({ d: limpio, hora: Date.now() }, clave))
}

export const borrarBorrador = clave => operar(s => s.delete(clave))

// Devuelve { d, hora } o undefined, y de paso borra los borradores viejos.
export async function leerBorrador(clave) {
  let b
  await operar(s => {
    const limite = Date.now() - DIAS * 86400000
    s.openCursor().onsuccess = e => {
      const c = e.target.result
      if (!c) return
      if (c.value.hora < limite) c.delete()
      else if (c.key === clave) b = c.value
      c.continue()
    }
  })
  return b && { hora: b.hora, d: porFoto(b.d, f => ({ ...f, url: URL.createObjectURL(new Blob([f.bytes], { type: 'image/jpeg' })) })) }
}
