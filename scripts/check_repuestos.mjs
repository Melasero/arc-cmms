// node scripts/check_repuestos.mjs "<ruta al xlsx>"  — valida el parser contra el Excel real
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import * as XLSX from 'xlsx'
import { normCodigo, parseWorkbook, cruzarCriticos } from '../src/lib/repuestos.js'

assert.equal(normCodigo(-21693755), '21693755')
assert.equal(normCodigo(' -  0-115 '), '0-115')
assert.equal(normCodigo('\t1231033\n'), '1231033')

const file = process.argv[2]
if (file) {
  const wb = XLSX.read(readFileSync(file), { bookFiles: true })
  const { gds, criticos } = parseWorkbook(XLSX, wb)
  const cruce = cruzarCriticos(criticos, gds)
  const hit = cruce.filter(c => c.gds).length
  const conImg = criticos.filter(c => c.imagen && wb.files[c.imagen]).length
  console.log({ gds: gds.length, criticos: criticos.length, enGds: hit, conStock: cruce.filter(c => c.stock > 0).length, conImg })
  assert.equal(criticos.find(c => c.part_number === '24735536')?.imagen, 'xl/media/image136.png') // fila 5 del Excel: embrague
  console.log(gds[0], cruce.find(c => c.gds))
  assert(gds.length > 20000 && criticos.length > 200)
}
console.log('ok')
