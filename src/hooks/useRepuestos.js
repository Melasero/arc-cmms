import { useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fetchAll } from './useKpis'
import { normCodigo, cruzarCriticos } from '../lib/repuestos'
import { leerArchivo, juntar, planificar, claveAlterna, claveCodigo, datosGuia } from '../lib/stockAlmacen'
import { comprimirImagen } from '../lib/imagen'
import { textoAlias } from '../lib/salidas'

const BUCKET = 'repuestos'
const MAX_IMG = 500 * 1024

export function useCriticos() {
  return useQuery({
    queryKey: ['repuestos', 'criticos'],
    queryFn: () => fetchAll(() => supabase.from('repuestos_criticos').select('*').order('part_number')),
    staleTime: 30 * 60 * 1000,
  })
}

// Kits de mantenimiento armados por almacén ("KIT DE MANTENIMIENTO PM1 ARC-06", "...DE TRACTOR PM1")
export function useKitsPM() {
  return useQuery({
    queryKey: ['repuestos', 'kits-pm'],
    queryFn: async () => {
      const { data, error } = await supabase.from('repuestos_gds')
        .select('codigo,descripcion,stock_gds,ubicacion').ilike('descripcion', '%kit de mantenimiento%').gt('stock_gds', 0)
      if (error) throw error
      return data
    },
    staleTime: 5 * 60 * 1000,
  })
}

// Solo las filas GDS de los part numbers críticos (no se baja el catálogo completo)
export function useGdsDe(codigos) {
  const unicos = [...new Set(codigos)].sort()
  return useQuery({
    queryKey: ['repuestos', 'gds-de', unicos],
    enabled: unicos.length > 0,
    queryFn: async () => {
      const out = []
      for (let i = 0; i < unicos.length; i += 100) {
        const { data, error } = await supabase.from('repuestos_gds')
          .select('codigo_norm,stock_gds,precio_usd,ubicacion').in('codigo_norm', unicos.slice(i, i + 100))
        if (error) throw error
        out.push(...data)
      }
      return out
    },
    staleTime: 30 * 60 * 1000,
  })
}

// Autocompletar en OTs y backlogs: búsqueda en el servidor
export function useBuscarRepuesto(q) {
  const limpio = q.replace(/[,()%*\\]/g, ' ').trim()
  return useQuery({
    queryKey: ['repuestos', 'buscar', limpio],
    enabled: limpio.length >= 2,
    queryFn: async () => {
      const cod = normCodigo(limpio)
      const { data, error } = await supabase.from('repuestos_gds')
        .select('codigo,codigo_norm,descripcion,stock_gds,precio_usd,franquicia,ubicacion,imagen,en_almacen')
        .or(`codigo_norm.ilike.%${cod}%,descripcion.ilike.%${limpio}%`)
        .order('stock_gds', { ascending: false })
        .limit(20)
      if (error) throw error
      return data
    },
    staleTime: 5 * 60 * 1000,
  })
}

// Edición manual desde la tabla de Almacén: campo = 'codigo' | 'descripcion' | 'stock'.
// item.fila = { franquicia, codigo } si ya está en almacén; los críticos sin fila solo existen en repuestos_criticos.
export function useEditarRepuesto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ item, campo, valor }) => {
      const num = campo === 'stock' || campo === 'stock_minimo'
      const txt = String(valor ?? '').trim()
      // el mínimo se puede borrar (queda sin mínimo); el resto no puede quedar vacío
      // el stock solo cambia con useAjustarStock (queda registro con responsable)
      if (campo === 'stock') throw new Error('El stock se cambia con un ajuste (pide responsable)')
      const v = campo === 'stock_minimo' && txt === '' ? null : num ? Math.max(0, Number(txt) || 0) : txt
      if (v === '') throw new Error('No puede quedar vacío')
      const pn = campo === 'codigo' ? normCodigo(v) : null
      let fila = item.fila
      if (!fila && num) {
        // crítico que aún no estaba en almacén: entra con este stock / mínimo
        const { data: hay, error } = await supabase.from('repuestos_gds').select('franquicia,codigo').eq('codigo_norm', item.codigo_norm).limit(1)
        if (error) throw error
        if (!hay.length) {
          const { error: e2 } = await supabase.from('repuestos_gds').insert({ franquicia: '', codigo: item.codigo, codigo_norm: item.codigo_norm, descripcion: item.descripcion, stock_gds: campo === 'stock' ? v : 0, stock_minimo: campo === 'stock_minimo' ? v : null, en_almacen: true })
          if (e2) throw e2
          return
        }
        fila = hay[0]
      }
      if (fila) {
        const cambio = campo === 'stock' ? { stock_gds: v, en_almacen: true } : campo === 'stock_minimo' ? { stock_minimo: v, en_almacen: true } : campo === 'codigo' ? { codigo: v, codigo_norm: pn } : { descripcion: v }
        const { error } = await supabase.from('repuestos_gds').update(cambio).eq('franquicia', fila.franquicia).eq('codigo', fila.codigo)
        if (error?.code === '23505') throw new Error(`Ya existe otro repuesto con el código ${v}`)
        if (error) throw error
      }
      // el crítico se enlaza por código: si cambia el código (o no hay fila de almacén) se actualiza también
      if (item.critico && !num && (campo === 'codigo' || !item.fila)) {
        const { error } = await supabase.from('repuestos_criticos').update(campo === 'codigo' ? { part_number: pn } : { descripcion: v }).eq('part_number', item.critico)
        if (error?.code === '23505') throw new Error(`${pn} ya está en la lista de críticos`)
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// Conteo físico / corrección manual: cambia el stock y deja el registro en ajustes_almacen.
// La función ajustar_stock lo hace todo o nada, y no pisa un stock que cambió desde que se contó.
// filas: [{ item, fisico }] con item de useItemsAlmacen (item.stock = lo que mostraba la pantalla)
export function useAjustarStock() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ filas, motivo, responsable }) => {
      const p_items = []
      for (const { item, fisico } of filas) {
        let fila = item.fila, anterior = item.stock ?? 0
        if (!fila) {
          // crítico sin fila de almacén: entra en 0 y el ajuste lo lleva al físico
          const { data: hay, error } = await supabase.from('repuestos_gds').select('franquicia,codigo,stock_gds')
            .eq('codigo_norm', item.codigo_norm).order('stock_gds', { ascending: false }).limit(1)
          if (error) throw error
          if (hay.length) { fila = hay[0]; anterior = hay[0].stock_gds ?? 0 }
          else {
            const { error: e2 } = await supabase.from('repuestos_gds').insert({ franquicia: '', codigo: item.codigo, codigo_norm: item.codigo_norm, descripcion: item.descripcion, stock_gds: 0, en_almacen: true })
            if (e2) throw e2
            fila = { franquicia: '', codigo: item.codigo }; anterior = 0
          }
        }
        p_items.push({ franquicia: fila.franquicia, codigo: fila.codigo, anterior, fisico: Math.max(0, Number(fisico) || 0) })
      }
      const { data, error } = await supabase.rpc('ajustar_stock', { p_items, p_motivo: motivo, p_responsable: responsable, p_conteo: new Date().toISOString() })
      if (error?.message?.startsWith('STOCK_CAMBIO')) throw new Error(`El stock de ${error.message.slice(14)} cambió mientras contabas (salió un vale o entró una guía). No se guardó nada: vuelve a contar esos.`)
      if (error) throw error
      return data
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

export function useAjustes() {
  return useQuery({
    queryKey: ['repuestos', 'ajustes'],
    queryFn: async () => {
      const { data, error } = await supabase.from('ajustes_almacen').select('*').order('created_at', { ascending: false }).limit(2000)
      if (error) throw error
      return data
    },
  })
}

// "Unir con…": el duplicado (ej. CINTAAISLANTENEGRO que creó una guía sin código) pasa su stock, imagen,
// ubicación y mínimo al repuesto correcto, sale del almacén y deja alias_de para que las próximas guías sumen al correcto.
export function useUnirRepuesto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ dup, destino, responsable }) => {
      if (!responsable?.trim()) throw new Error('Elige el responsable')
      const leer = async ({ franquicia, codigo }) => {
        const { data, error } = await supabase.from('repuestos_gds').select('franquicia,codigo,codigo_norm,stock_gds,stock_minimo,ubicacion,imagen')
          .eq('franquicia', franquicia).eq('codigo', codigo).single()
        if (error) throw error
        return data
      }
      const [d, t] = await Promise.all([leer(dup.fila), leer(destino.fila)])
      if (d.codigo_norm === t.codigo_norm) throw new Error('Es el mismo repuesto')
      // el paso de stock queda en el historial de ajustes (atómico: los dos o ninguno)
      const p_items = [
        { franquicia: d.franquicia, codigo: d.codigo, anterior: d.stock_gds ?? 0, fisico: 0 },
        { franquicia: t.franquicia, codigo: t.codigo, anterior: t.stock_gds ?? 0, fisico: (t.stock_gds ?? 0) + (d.stock_gds ?? 0) },
      ].filter(x => x.anterior !== x.fisico)
      if (p_items.length) {
        const { error } = await supabase.rpc('ajustar_stock', { p_items, p_motivo: 'Error de registro', p_responsable: responsable.trim(), p_conteo: `Unión ${d.codigo} → ${t.codigo}` })
        if (error) throw new Error(error.message.includes('STOCK_CAMBIO') ? 'El stock cambió mientras tanto: cierra y vuelve a abrir' : error.message)
      }
      // desde aquí el stock ya pasó; si algo falla, volver a Unir termina lo que falta (el duplicado ya está en 0)
      const falta = (e) => new Error(`El stock ya se pasó, pero falta terminar (${e.message}). Vuelve a tocar Unir.`)
      const { error } = await supabase.from('repuestos_gds').update({ imagen: t.imagen ?? d.imagen, ubicacion: t.ubicacion ?? d.ubicacion, stock_minimo: t.stock_minimo ?? d.stock_minimo })
        .eq('franquicia', t.franquicia).eq('codigo', t.codigo)
      if (error) throw falta(error)
      const { error: e2 } = await supabase.from('repuestos_gds').update({ stock_gds: 0, en_almacen: false, alias_de: t.codigo_norm }).eq('codigo_norm', d.codigo_norm)
      if (e2) throw falta(e2)
      // los que ya apuntaban al duplicado pasan a apuntar al correcto (sin cadenas de alias)
      const { error: e3 } = await supabase.from('repuestos_gds').update({ alias_de: t.codigo_norm }).eq('alias_de', d.codigo_norm)
      if (e3) throw falta(e3)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// Códigos unidos (duplicado → correcto): para sumar el consumo de vales viejos al repuesto correcto
export function useAliasCodigos() {
  return useQuery({
    queryKey: ['repuestos', 'alias-codigos'],
    queryFn: () => fetchAll(() => supabase.from('repuestos_gds').select('codigo_norm,alias_de').not('alias_de', 'is', null)),
    staleTime: 5 * 60 * 1000,
  })
}

// Marcar / quitar crítico desde la tabla. Al quitarlo, su foto pasa al repuesto del almacén para no perderla.
export function useMarcarCritico() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ item, critico }) => {
      if (critico) {
        const { error } = await supabase.from('repuestos_criticos').insert({ part_number: item.codigo_norm, descripcion: item.descripcion })
        if (error && error.code !== '23505') throw error
        return
      }
      const { data, error } = await supabase.from('repuestos_criticos').delete().eq('part_number', item.critico).select('imagen')
      if (error) throw error
      const img = data?.[0]?.imagen
      if (img && item.fila) {
        const { error: e2 } = await supabase.from('repuestos_gds').update({ imagen: img }).eq('franquicia', item.fila.franquicia).eq('codigo', item.fila.codigo).is('imagen', null)
        if (e2) throw e2
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// Alta manual de un repuesto en almacén, con su stock y ubicación.
// Si el código ya existe en el catálogo se marca como de almacén; si no, se crea como hacen los ingresos (franquicia '').
export function useAgregarRepuesto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ codigo, descripcion, ubicacion, stock, critico, responsable }) => {
      const pn = normCodigo(codigo)
      if (!pn) throw new Error('Falta el código')
      const ubic = ubicacion.trim().toUpperCase() || null
      const cant = Math.max(0, Number(stock) || 0)
      const { data: hay, error: e1 } = await supabase.from('repuestos_gds').select('franquicia,codigo,stock_gds,en_almacen').eq('codigo_norm', pn).order('stock_gds', { ascending: false })
      if (e1) throw e1
      if (hay.some(r => r.en_almacen)) throw new Error(`${pn} ya está en el almacén; su stock se cambia con guías o con el archivo de stock`)
      // El stock entra con ajuste (queda en el historial): la 1.ª fila toma el stock dado y las demás filas ocultas del código quedan en 0
      const filas = hay.length ? hay : [{ franquicia: '', codigo: codigo.trim(), stock_gds: 0 }]
      const p_items = filas.map((r, i) => ({ franquicia: r.franquicia, codigo: r.codigo, anterior: r.stock_gds ?? 0, fisico: i ? 0 : cant }))
        .filter((x) => x.anterior !== x.fisico)
      if (p_items.length && !responsable?.trim()) throw new Error('Elige el responsable: el stock queda registrado en el historial de ajustes')
      if (!hay.length) {
        const { error } = await supabase.from('repuestos_gds').insert({ franquicia: '', codigo: codigo.trim(), codigo_norm: pn, descripcion: descripcion.trim(), stock_gds: 0, ubicacion: ubic, en_almacen: true })
        if (error) throw error
      }
      if (p_items.length) {
        const { error } = await supabase.rpc('ajustar_stock', { p_items, p_motivo: 'Corrección manual', p_responsable: responsable.trim(), p_conteo: new Date().toISOString() })
        if (error) throw error
      }
      if (hay.length) {
        const { error } = await supabase.from('repuestos_gds').update({ en_almacen: true, ubicacion: ubic }).eq('codigo_norm', pn)
        if (error) throw error
      }
      if (critico) {
        const { error } = await supabase.from('repuestos_criticos').insert({ part_number: pn, descripcion: descripcion.trim() })
        if (error && error.code !== '23505') throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// Códigos de una SOLPED que no están en almacén: se crean con stock 0, o se vuelven a mostrar si estaban ocultos
// (solo los ocultos en 0 y que no vienen de una unión: así ningún stock cambia sin pasar por un ajuste)
export function useAltaCodigosSolped() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (filas) => {
      const nuevos = new Map()
      for (const f of filas) {
        const pn = normCodigo(f.parte), d = f.descripcion.trim(), cod = f.parte.trim()
        if (pn && !nuevos.has(pn)) nuevos.set(pn, { codigo: cod, descripcion: (d.startsWith(cod) && d.slice(cod.length).replace(/^\s*-\s*/, '')) || d })
      }
      if (!nuevos.size) return 0
      const { data: hay, error } = await supabase.from('repuestos_gds').select('codigo_norm').in('codigo_norm', [...nuevos.keys()])
      if (error) throw error
      const existen = new Set(hay.map(r => r.codigo_norm))
      const ins = [...nuevos].filter(([pn]) => !existen.has(pn))
        .map(([pn, x]) => ({ franquicia: '', codigo: x.codigo, codigo_norm: pn, descripcion: x.descripcion, stock_gds: 0, en_almacen: true }))
      if (ins.length) {
        const { error: e1 } = await supabase.from('repuestos_gds').insert(ins)
        if (e1) throw e1
      }
      let vueltos = []
      if (existen.size) {
        const { data, error: e2 } = await supabase.from('repuestos_gds').update({ en_almacen: true })
          .in('codigo_norm', [...existen]).eq('en_almacen', false).eq('stock_gds', 0).is('alias_de', null).select('codigo_norm')
        if (e2) throw e2
        vueltos = data
      }
      return ins.length + new Set(vueltos.map(r => r.codigo_norm)).size
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// Comprime (máx. 900 px, JPEG) y rechaza lo que siga pesando más de 500 KB
// Con gds ({ franquicia, codigo }) la foto va al repuesto del almacén; sin gds, al crítico
export function useSubirImagenCritico() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ part_number, file, gds }) => {
      if (!file.type?.startsWith('image/')) throw new Error('El archivo no es una imagen')
      const img = await comprimirImagen(file, 900, 0.75)
      if (img.size > MAX_IMG) throw new Error(`La imagen pesa ${Math.round(img.size / 1024)} KB después de comprimirla (máx. 500 KB)`)
      const ruta = `img/${part_number}-${Date.now()}.${img.name.split('.').pop().toLowerCase()}`
      const up = await supabase.storage.from(BUCKET).upload(ruta, img, { contentType: img.type })
      if (up.error) throw up.error
      const { error } = gds
        ? await supabase.from('repuestos_gds').update({ imagen: ruta }).eq('franquicia', gds.franquicia).eq('codigo', gds.codigo)
        : await supabase.from('repuestos_criticos').update({ imagen: ruta }).eq('part_number', part_number)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// URLs firmadas (1 h) para mostrar las imágenes del bucket privado
export function useImagenesRepuestos(rutas) {
  const unicas = [...new Set(rutas.filter(Boolean))].sort()
  return useQuery({
    queryKey: ['repuestos', 'imagenes', unicas],
    enabled: unicas.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unicas, 3600)
      if (error) throw error
      return Object.fromEntries(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]))
    },
    staleTime: 50 * 60 * 1000,
  })
}

const LOTE = 100
const COLS_GDS = 'franquicia,codigo,codigo_norm,descripcion,stock_gds,alias_de'

// Lee el archivo, busca en repuestos_gds los códigos que trae y arma el plan (sin escribir nada)
export async function prepararCarga(file, modo) {
  const { filas: crudas, texto } = await leerArchivo(file)
  const filas = juntar(crudas)
  if (!filas.length) throw new Error('El archivo no tiene filas con código y cantidad')
  const claves = [...new Set(filas.flatMap(f => [normCodigo(f.codigo), claveAlterna(f), claveCodigo(f)]).filter(Boolean))]
  const existentes = []
  for (let i = 0; i < claves.length; i += LOTE) {
    const { data, error } = await supabase.from('repuestos_gds').select(COLS_GDS).in('codigo_norm', claves.slice(i, i + LOTE))
    if (error) throw error
    existentes.push(...data)
  }
  if (modo === 'reemplazo') {
    const { data, error } = await supabase.from('repuestos_gds').select(COLS_GDS).neq('stock_gds', 0)
    if (error) throw error
    for (const e of data) if (!existentes.some(x => x.franquicia === e.franquicia && x.codigo === e.codigo)) existentes.push(e)
  }
  // duplicados ya unidos ("Unir con…"): sus claves cuentan como el repuesto correcto
  const alias = new Map(existentes.filter(e => e.alias_de).map(e => [e.codigo_norm, e.alias_de]))
  const faltan = [...new Set(alias.values())].filter(n => !existentes.some(e => e.codigo_norm === n))
  if (faltan.length) {
    const { data, error } = await supabase.from('repuestos_gds').select(COLS_GDS).in('codigo_norm', faltan)
    if (error) throw error
    existentes.push(...data)
  }
  return { modo, archivo: file.name, filas: filas.length, ...(modo === 'ingreso' ? datosGuia(texto) : {}), ...planificar(filas, existentes.filter(e => !e.alias_de), modo, alias) }
}

// ¿La guía ya se cargó antes?
export async function guiaCargada(guia) {
  const { data, error } = await supabase.from('ingresos_almacen').select('created_at').eq('guia', guia.trim().toUpperCase()).maybeSingle()
  if (error) throw error
  return data
}

// Lo que está en almacén (vino en el stock o en un ingreso), no el catálogo GDS completo
export function useAlmacen() {
  return useQuery({
    queryKey: ['repuestos', 'almacen'],
    queryFn: () => fetchAll(() => supabase.from('repuestos_gds')
      .select('franquicia,codigo,codigo_norm,descripcion,stock_gds,stock_minimo,ubicacion,imagen').eq('en_almacen', true).order('codigo')),
  })
}

export function useIngresos() {
  return useQuery({
    queryKey: ['repuestos', 'ingresos'],
    queryFn: () => fetchAll(() => supabase.from('ingresos_almacen').select('*').order('created_at', { ascending: false })),
  })
}

export function useAplicarCarga() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ modo, guia, fecha, archivo, actualizar, nuevos, aCero }) => {
      let ingresoId = null
      if (modo === 'ingreso') {
        // primero la guía: el unique de la tabla bloquea cargarla dos veces
        const items = [...actualizar, ...nuevos].map(f => ({ codigo_norm: f.codigo_norm, codigo: f.codigo, descripcion: f.descripcion, cantidad: f.cantidad, antes: f.antes ?? 0, despues: f.stock_gds, nuevo: !('antes' in f) }))
        const { data, error } = await supabase.from('ingresos_almacen')
          .insert({ guia: guia.trim().toUpperCase(), fecha: fecha || null, archivo, items }).select('id').single()
        if (error?.code === '23505') throw new Error(`La guía ${guia} ya fue cargada`)
        if (error) throw error
        ingresoId = data.id
      }
      try { await subirStock(actualizar, nuevos, aCero) } catch (e) {
        if (ingresoId) await supabase.from('ingresos_almacen').delete().eq('id', ingresoId)
        throw e
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

async function subirStock(actualizar, nuevos, aCero) {
  const lim = ({ franquicia, codigo, codigo_norm, descripcion, stock_gds, ubicacion }) =>
    ({ franquicia, codigo, codigo_norm, descripcion, stock_gds, ...(ubicacion ? { ubicacion } : {}) })
  // lo que viene en el archivo queda marcado como de almacén; lo que pasa a 0 conserva su marca
  const enAlm = (f) => ({ ...lim(f), en_almacen: true })
  // un upsert en lote rellena con null las columnas que falten en alguna fila: se agrupa por columnas iguales
  const grupos = new Map()
  for (const f of [...actualizar.map(enAlm), ...aCero.map(lim), ...nuevos.map(enAlm)]) {
    const k = Object.keys(f).sort().join()
    if (!grupos.has(k)) grupos.set(k, [])
    grupos.get(k).push(f)
  }
  for (const grupo of grupos.values()) {
    for (let i = 0; i < grupo.length; i += 500) {
      const { error } = await supabase.from('repuestos_gds').upsert(grupo.slice(i, i + 500), { onConflict: 'franquicia,codigo' })
      if (error) throw error
    }
  }
}

// ── Salidas (vales) ──────────────────────────────────────────────────
export function useSalidas() {
  return useQuery({
    queryKey: ['repuestos', 'salidas'],
    queryFn: () => fetchAll(() => supabase.from('salidas_almacen').select('*').order('created_at', { ascending: false })),
  })
}

export function useAliasRepuestos() {
  return useQuery({
    queryKey: ['repuestos', 'alias'],
    queryFn: async () => Object.fromEntries((await fetchAll(() => supabase.from('alias_repuestos').select('*'))).map(a => [a.texto, a.codigo_norm])),
    staleTime: 30 * 60 * 1000,
  })
}

// Fila de almacén con más stock por código (la misma que muestra la tabla)
async function filasAlmacen(normas) {
  const mejor = new Map()
  for (let i = 0; i < normas.length; i += LOTE) {
    const { data, error } = await supabase.from('repuestos_gds').select('franquicia,codigo,codigo_norm,stock_gds')
      .eq('en_almacen', true).in('codigo_norm', normas.slice(i, i + LOTE))
    if (error) throw error
    for (const r of data) if (!mejor.has(r.codigo_norm) || r.stock_gds > mejor.get(r.codigo_norm).stock_gds) mejor.set(r.codigo_norm, r)
  }
  return mejor
}

const ponerStock = async (r, stock) => {
  const { error } = await supabase.from('repuestos_gds').update({ stock_gds: stock }).eq('franquicia', r.franquicia).eq('codigo', r.codigo)
  if (error) throw error
}

// Resta (despachado − devuelto) del stock; si no alcanza queda en 0 (solo se avisa en pantalla).
// filas: [{ codigo, descripcion, solicitado, despachado, devuelto, um, equipo, mecanico, texto }]
export function useGuardarSalida() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ vale, fecha, unidad, requerimiento, filas, anexar }) => {
      const normas = [...new Set(filas.map(f => normCodigo(f.codigo)).filter(Boolean))]
      const alm = await filasAlmacen(normas)
      const stock = new Map([...alm].map(([k, r]) => [k, r.stock_gds ?? 0]))
      const n = (v) => Number(v) || 0
      const items = filas.map(f => {
        const pn = normCodigo(f.codigo)
        const antes = alm.has(pn) ? stock.get(pn) : null
        const despues = antes == null ? null : Math.max(0, antes - (n(f.despachado) - n(f.devuelto)))
        if (antes != null) stock.set(pn, despues)
        return { codigo_norm: pn || null, codigo: f.codigo || null, descripcion: f.descripcion, solicitado: n(f.solicitado), despachado: n(f.despachado), devuelto: n(f.devuelto), um: f.um, equipo: f.equipo || null, mecanico: f.mecanico || null, antes, despues }
      })
      const v = vale.trim().toUpperCase()
      let { data, error } = await supabase.from('salidas_almacen')
        .insert({ vale: v, fecha: fecha || null, unidad: unidad || null, requerimiento: requerimiento || null, items }).select('id').single()
      // anexar (Salida rápida): el vale ya existe → se le suman estas líneas
      let previo = null
      if (error?.code === '23505' && anexar) {
        const { data: ex, error: e2 } = await supabase.from('salidas_almacen').select('id, items, anulado').eq('vale', v).single()
        if (e2) throw e2
        if (ex.anulado) throw new Error(`El vale ${v} está anulado`)
        const { error: e3 } = await supabase.from('salidas_almacen').update({ items: [...(ex.items ?? []), ...items] }).eq('id', ex.id)
        if (e3) throw e3
        previo = ex; data = { id: ex.id }; error = null
      }
      if (error?.code === '23505') throw new Error(`El vale ${vale} ya fue registrado`)
      if (error) throw error
      const hechos = []
      try {
        for (const [pn, r] of alm) if (stock.get(pn) !== r.stock_gds) { await ponerStock(r, stock.get(pn)); hechos.push(r) }
      } catch (e) {
        for (const r of hechos) await ponerStock(r, r.stock_gds).catch(() => {})
        if (previo) await supabase.from('salidas_almacen').update({ items: previo.items }).eq('id', previo.id)
        else await supabase.from('salidas_almacen').delete().eq('id', data.id)
        throw e
      }
      // guardar el vale = el usuario confirmó qué código es cada texto leído de la foto
      const alias = filas.filter(f => f.texto && normCodigo(f.codigo)).map(f => ({ texto: textoAlias(f.texto), codigo_norm: normCodigo(f.codigo) }))
      const unicos = [...new Map(alias.filter(a => a.texto).map(a => [a.texto, a])).values()]
      if (unicos.length) await supabase.from('alias_repuestos').upsert(unicos)
      return { anexado: !!previo }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// Devuelve al stock lo que restó el vale y lo deja tachado en el histórico
export function useAnularSalida() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (salida) => {
      const delta = new Map()
      for (const i of salida.items) if (i.codigo_norm && i.antes != null) delta.set(i.codigo_norm, (delta.get(i.codigo_norm) ?? 0) + (i.antes - i.despues))
      const { data: marcado, error } = await supabase.from('salidas_almacen').update({ anulado: true }).eq('id', salida.id).eq('anulado', false).select('id')
      if (error) throw error
      if (!marcado.length) throw new Error('El vale ya estaba anulado')
      const alm = await filasAlmacen([...delta.keys()])
      for (const [pn, r] of alm) if (delta.get(pn)) await ponerStock(r, Math.max(0, (r.stock_gds ?? 0) + delta.get(pn)))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// Corrige una guía o un vale ya guardado. La diferencia de stock entra por ajustar_stock ("Error de registro"),
// así queda en el historial de ajustes. items nuevos: guía { codigo, descripcion, cantidad } · vale { codigo, descripcion, despachado, devuelto, um, equipo, mecanico }
export function useCorregirMovimiento() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ tabla, mov, cabecera, items, responsable }) => {
      const esIng = tabla === 'ingresos_almacen', n = (v) => Number(v) || 0
      const efecto = (i) => (esIng ? n(i.cantidad) : -(n(i.despachado) - n(i.devuelto)))
      // lo que el registro original movió realmente en el stock, por código
      const viejo = new Map()
      for (const i of mov.items) if (i.codigo_norm && i.antes != null) viejo.set(i.codigo_norm, (viejo.get(i.codigo_norm) ?? 0) + (i.despues - i.antes))
      const nuevos = items.map((i) => ({ ...i, codigo: i.codigo?.trim() || null, codigo_norm: normCodigo(i.codigo ?? '') || null,
        ...(esIng ? { cantidad: n(i.cantidad) } : { despachado: n(i.despachado), devuelto: n(i.devuelto) }) }))
      const alm = await filasAlmacen([...new Set([...viejo.keys(), ...nuevos.map((i) => i.codigo_norm).filter(Boolean)])])
      if (esIng) for (const i of nuevos) if (i.codigo_norm && !alm.has(i.codigo_norm)) {
        // código que no estaba en almacén: entra en 0 y el ajuste le suma la guía
        const { data: hay, error } = await supabase.from('repuestos_gds').select('franquicia,codigo,codigo_norm,stock_gds').eq('codigo_norm', i.codigo_norm).order('stock_gds', { ascending: false }).limit(1)
        if (error) throw error
        if (hay.length) alm.set(i.codigo_norm, hay[0])
        else {
          const { error: e2 } = await supabase.from('repuestos_gds').insert({ franquicia: '', codigo: i.codigo, codigo_norm: i.codigo_norm, descripcion: i.descripcion, stock_gds: 0, en_almacen: true })
          if (e2) throw e2
          alm.set(i.codigo_norm, { franquicia: '', codigo: i.codigo, stock_gds: 0 })
        }
      }
      // stock como si el registro no existiera, y se vuelve a aplicar con las cantidades corregidas
      const run = new Map([...alm].map(([k, r]) => [k, (r.stock_gds ?? 0) - (viejo.get(k) ?? 0)]))
      const filas = nuevos.map((i) => {
        if (!i.codigo_norm || !alm.has(i.codigo_norm)) return { ...i, antes: null, despues: null }
        const antes = run.get(i.codigo_norm), despues = Math.max(0, antes + efecto(i))
        run.set(i.codigo_norm, despues)
        return { ...i, antes, despues }
      })
      const p_items = [...alm].map(([k, r]) => ({ franquicia: r.franquicia, codigo: r.codigo, anterior: r.stock_gds ?? 0, fisico: Math.max(0, run.get(k)) }))
        .filter((x) => x.anterior !== x.fisico)
      if (p_items.length && !responsable?.trim()) throw new Error('Elige el responsable: la corrección cambia el stock y queda en el historial de ajustes')
      const { error } = await supabase.from(tabla).update({ ...cabecera, items: filas }).eq('id', mov.id)
      if (error?.code === '23505') throw new Error(`Ya existe ${esIng ? 'la guía' : 'el vale'} ${cabecera.guia ?? cabecera.vale}`)
      if (error) throw error
      if (!p_items.length) return
      const num = cabecera.guia ?? cabecera.vale
      const { error: e3 } = await supabase.rpc('ajustar_stock', { p_items, p_motivo: 'Error de registro', p_responsable: responsable.trim(), p_conteo: `Corrección ${esIng ? 'guía' : 'vale'} ${num}` })
      if (e3) {
        await supabase.from(tabla).update({ [esIng ? 'guia' : 'vale']: esIng ? mov.guia : mov.vale, fecha: mov.fecha, items: mov.items }).eq('id', mov.id)
        throw new Error(e3.message.startsWith('STOCK_CAMBIO') ? 'El stock cambió mientras corregías (entró una guía o salió un vale). No se guardó nada: vuelve a intentarlo.' : e3.message)
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// cambios: [{ codigo_norm, ubicacion }] — sirve para el archivo y para la edición manual de una fila
export function useGuardarUbicaciones() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (cambios) => {
      const porUbic = new Map()
      for (const c of cambios) {
        if (!porUbic.has(c.ubicacion)) porUbic.set(c.ubicacion, [])
        porUbic.get(c.ubicacion).push(c.codigo_norm)
      }
      for (const [ubicacion, normas] of porUbic) {
        for (let i = 0; i < normas.length; i += LOTE) {
          const { data, error } = await supabase.from('repuestos_gds').update({ ubicacion }).in('codigo_norm', normas.slice(i, i + LOTE)).select('codigo_norm')
          if (error) throw error
          if (!data.length && cambios.length === 1) throw new Error('Este repuesto no está en el catálogo del almacén')
        }
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos'] }),
  })
}

// Histórico de SOLPED generadas (no afecta stock)
export function useSolpeds() {
  return useQuery({
    queryKey: ['repuestos', 'solpeds'],
    queryFn: () => fetchAll(() => supabase.from('solpeds').select('*').order('created_at', { ascending: false })),
  })
}

export function useGuardarSolped() {
  const qc = useQueryClient()
  return useMutation({
    // con id = edición de una SOLPED del histórico (permite cambiarle el N°); sin id = nueva o mismo N°
    mutationFn: async ({ id, cabecera, filas }) => {
      const row = { numero: cabecera.numero.trim(), fecha: cabecera.fecha, cabecera, filas }
      const q = id ? supabase.from('solpeds').update(row).eq('id', id) : supabase.from('solpeds').upsert(row, { onConflict: 'numero' })
      const { data, error } = await q.select('id').single()
      if (error) throw error
      return data.id
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos', 'solpeds'] }),
  })
}

export function useBorrarSolped() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('solpeds').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repuestos', 'solpeds'] }),
  })
}

// Contraste: todas las guías cargadas (sin el límite de 50 del historial) y el histórico del Excel (solo lectura)
export function useIngresosTodos() {
  return useQuery({
    queryKey: ['repuestos', 'ingresosTodos'],
    queryFn: () => fetchAll(() => supabase.from('ingresos_almacen').select('guia,fecha,created_at,archivo,items').order('created_at')),
  })
}

export function useSolpedHistorico() {
  return useQuery({
    queryKey: ['solped_historico'],
    queryFn: () => fetchAll(() => supabase.from('solped_historico').select('*').order('id')),
    staleTime: Infinity, retry: false,
  })
}

// Contraste: recibido registrado a mano y cierre de cada SOLPED (tabla solped_control)
export function useSolpedControl() {
  return useQuery({
    queryKey: ['solped_control'],
    queryFn: async () => { const { data, error } = await supabase.from('solped_control').select('*'); if (error) throw error; return data },
    retry: false,
  })
}
export function useGuardarSolpedControl() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (fila) => {
      const { error } = await supabase.from('solped_control').upsert({ ...fila, updated_at: new Date().toISOString() }, { onConflict: 'numero' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['solped_control'] }),
  })
}

// Listado del almacén (stock + críticos sin stock), compartido por Almacén PC y Almacén móvil
export function useItemsAlmacen() {
  const crit = useCriticos()
  const criticos = crit.data ?? []
  const gds = useGdsDe(criticos.map(c => c.part_number))
  const alm = useAlmacen()
  // Todo lo del almacén + los críticos que aún no tienen stock (para ver qué falta)
  const items = useMemo(() => {
    const porNorm = new Map()
    for (const g of alm.data ?? []) {
      const prev = porNorm.get(g.codigo_norm)
      if (!prev || g.stock_gds > prev.stock) porNorm.set(g.codigo_norm, { key: `${g.franquicia}|${g.codigo}`, fila: { franquicia: g.franquicia, codigo: g.codigo }, codigo: g.codigo, codigo_norm: g.codigo_norm, descripcion: g.descripcion, stock: g.stock_gds ?? 0, minimo: g.stock_minimo, ubicacion: g.ubicacion, imagen: g.imagen, gds: { franquicia: g.franquicia, codigo: g.codigo } })
    }
    for (const c of cruzarCriticos(criticos, gds.data ?? [])) {
      const it = porNorm.get(c.part_number)
      if (it) Object.assign(it, { critico: c.part_number, imagen: c.imagen ?? it.imagen, gds: c.imagen ? null : it.gds })
      else porNorm.set(c.part_number, { key: c.part_number, codigo: c.part_number, codigo_norm: c.part_number, descripcion: c.descripcion, stock: c.stock, ubicacion: c.ubicacion, imagen: c.imagen, critico: c.part_number, gds: null })
    }
    return [...porNorm.values()].sort((a, b) => (b.stock > 0) - (a.stock > 0) || (a.descripcion ?? '').localeCompare(b.descripcion ?? ''))
  }, [alm.data, criticos, gds.data])
  return { items, isLoading: crit.isLoading || gds.isLoading || alm.isLoading, error: crit.error || gds.error || alm.error }
}
