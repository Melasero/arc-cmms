// node scripts/check_costos.mjs — gasto por SOLPED y pedidos ya cubiertos por stock, con datos inventados (no toca la base)
import assert from 'node:assert/strict'
import { ahorro, clavePrecio, costear, esFluido, medianasAceite, familiaFiltro, gasto, hacerPrecioDe, medianasFiltros, parte, preciosDe, totalTxt, usdAprox, yaHayStock } from '../src/lib/costos.js'

assert.equal(parte('VO 01234567 TURBO'), '1234567')
assert.equal(parte('TURBO SIN CODIGO'), null)
const precios = preciosDe([{ codigo_norm: '1234567', precio_usd: 10 }, { codigo_norm: '1234567', precio_usd: 4 }])
assert.equal(precios.get('1234567'), 10)

const hoy = '2026-12-23'
const s = (o) => ({ numero: 1, equipo: 'ARC-001', fecha: '2026-12-01', descripcion: '1234567 TURBO', cant_solicitada: 2, cant_recibida: 2, status: 'ATENDIDO', ...o })
const g = gasto([s(), s({ equipo: 'ARC-099' }), s({ descripcion: 'PERNO' }), s({ fecha: '2024-01-01' }), s({ cant_recibida: 0 })], precios, new Set(['ARC-001']), '2025-12-23')
assert.deepEqual([g.monto, g.lineas, g.conPrecio, g.equipos], [20, 2, 1, [['ARC-001', 20]]])

// Pide 3 y en 90 días se usaron 2: solo se avisa con 5 o más en almacén
const sol = [s(), s({ numero: 7, status: 'PENDIENTE', cant_solicitada: 3, cant_recibida: 0 })]
const con = (stock) => yaHayStock(sol, [{ codigo_norm: '1234567', stock }], precios, hoy)
assert.equal(con(4).length, 0)
assert.deepEqual([con(5)[0].falta, con(5)[0].solpeds, con(5)[0].monto], [3, [7], 30])
assert.match(ahorro('BARRA VOLANTE'), /repite/)
console.log('OK costos')

// Costo estimado de pedidos: precios inventados
assert.equal(clavePrecio('-ab 12', 'FILTRO'), 'AB12')
assert.equal(clavePrecio('LL12', 'LLANTA DELANTERA'), 'LLANTA:delantero')
assert.equal(clavePrecio('1234567', 'PARCHE DE LLANTA DELANTERA'), '1234567')
assert.equal(clavePrecio('', 'VO 01234567 TURBO'), '1234567')
assert.equal(clavePrecio('', 'TRAPO'), null)
assert.deepEqual(['OIL FILTER', 'FILTRO SEPARADOR', 'FILTRO DE AIRE DE CABINA', 'FILTRO DE ACEITE TRANSMISION', 'AIR FILTER'].map(familiaFiltro), ['aceite', 'combustible', 'cabina', 'hidraulico', 'aire'])
assert.deepEqual(['SELLO DE FILTRO DE ACEITE', 'ACEITE 15W40', 'PORTA FILTRO DE AIRE', 'FILT.RESPIRAD.POLVO', 'LLANTA DELANTERA', 'KIT DE FILTROS'].map(familiaFiltro), [null, null, null, null, null, null])
const fil = (n) => Array.from({ length: n }, (_, i) => ({ descripcion: 'FILTRO DE ACEITE', precio_usd: i + 1 }))
assert.equal(medianasFiltros(fil(4)).size, 0)
assert.equal(medianasFiltros(fil(5)).get('aceite'), 3)
const precioDe = hacerPrecioDe({ propios: new Map([['A1', 9], ['LLANTA:delantero', 100]]), catalogo: new Map([['A1', 5], ['B2', 7], ['1234567', 8]]), parecidos: medianasFiltros(fil(6)) })
assert.deepEqual(precioDe('a1', 'X'), { precio: 9, de: 'propio' })
assert.deepEqual(precioDe('b2', 'X'), { precio: 7, de: 'catalogo' })
assert.equal(precioDe('Z', '1234567 TURBO').precio, 8)
assert.deepEqual(precioDe('', 'LLANTA DELANTERA'), { precio: 100, de: 'propio' })
assert.deepEqual(precioDe('Q', 'FILTRO DE ACEITE'), { precio: 3.5, de: 'parecido' })
assert.equal(precioDe('Q', 'SELLO'), null)
const c = costear([{ cod: 'A1', desc: 'X', n: 2 }, { cod: 'Q', desc: 'FILTRO DE ACEITE', n: 1 }, { cod: 'S9', desc: 'SELLO', n: 4, u: 'UND' }, { cod: 'S9', desc: 'SELLO', n: 1 }, { cod: '', desc: 'TRAPO', n: 1 }], precioDe)
assert.deepEqual([c.total, c.conPrecio, c.parecidos, c.sin.map((x) => x.clave), c.corregir.map((x) => x.ahora.de)], [21.5, 2, 1, ['S9'], ['propio', 'parecido']])
assert.deepEqual([usdAprox(1234.4), usdAprox(3.5), usdAprox(0)], ['US$ 1,234', 'US$ 3.50', 'US$ 0'])
assert.equal(totalTxt(c, 5), '≈ US$ 22 (2 de 5 con precio)')
// Fluidos: por galón, nunca el precio de catálogo por envase
assert.deepEqual([['248-7518', 'Mobil Delvac MX 15W40'], ['8T-9576', 'Aceite de mando final'], ['', 'CAT GO 80W90 (UNIDAD DE GIRO)'], ['', 'DE0 CH4 15W40 (MOTOR)'], ['ACTHD30', 'X'], ['ACTS4CX50', 'X'], ['ACH10W', 'X'], ['', 'Cambiar aceite de motor'], ['', 'GRASA EP2'], ['', 'REFRIGERANTE ELC']].filter(([c, d]) => !esFluido(c, d)), [])
assert.deepEqual(['FILTRO DE ACEITE 15W40', 'BOMBA DE ACEITE', 'SENSOR DE ACEITE', 'ENFRIADOR DE ACEITE', 'TAPA DE ACEITE', 'MANGUERA SAE 100R2', 'FOCO 12V 10W', 'GRASERA', 'LLANTA DELANTERA'].filter((d) => esFluido('', d)), [])
assert.deepEqual([clavePrecio('248-7518', 'Mobil Delvac MX 15W40'), clavePrecio('ACMO15W40', 'ACEITE DE MOTOR 15W-40'), clavePrecio('8T9576', 'Aceite de mando final'), clavePrecio('F1', 'FILTRO 15W40')], ['ACEITE:15W40', 'ACEITE:15W40', '8T9576', 'F1'])
const ac = (d, precio_usd) => ({ descripcion: d, precio_usd })
// por galón: 10, 20, 30, 40, 50
const aceites = [ac('ACEITE 15W40 GL', 10), ac('ACEITE DE MOTOR 15W-40 5GLNS', 100), ac('BALDE DE ACEITE 15W40 (5 GAL)', 150), ac('ACEITE 15W40 3.785L', 40), ac('ACEITE 15W40 X GALON', 50)]
const fuera = [ac('ACEITE 15W40 208L', 9999), ac('ACEITE 15W40', 9999), ac('MOBIL 15W40 GL', 9999), ac('ACEITE 80W90 GL-5 1L', 9999)]
assert.deepEqual([...medianasAceite([...aceites, ...fuera])], [['ACEITE:15W40', 30]])
assert.equal(medianasAceite(aceites.slice(1)).size, 0)
const fluidos = hacerPrecioDe({ propios: new Map([['ACEITE:80W90', 12]]), catalogo: new Map([['2487518', 110], ['X85', 110]]), parecidos: medianasAceite(aceites) })
assert.deepEqual(fluidos('248-7518', 'Mobil Delvac MX 15W40'), { precio: 30, de: 'parecido' })
assert.deepEqual(fluidos('Z', 'ACEITE 80W-90'), { precio: 12, de: 'propio' })
assert.equal(fluidos('X85', 'ACEITE 85W140'), null)
console.log('OK costo de pedidos')
