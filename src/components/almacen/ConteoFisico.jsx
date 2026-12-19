import { useMemo, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input, Select } from '../ui/Input'
import { useAjustarStock, useAjustes } from '../../hooks/useRepuestos'
import { normCodigo } from '../../lib/repuestos'
import { excelAjustes } from '../../lib/excelAlmacen'

// Responsables fijos (supervisor y almaceneros). Se suman solos los que ya figuran en el historial.
const NOMBRES = []
const MOTIVOS = ['Conteo físico inicial', 'Conteo cíclico', 'Merma/daño', 'Error de registro']
const PAGINA = 60
const OTRO = '__otro'
const nf = (n) => Number(n ?? 0).toLocaleString('es-PE')

// El celular recuerda el último responsable elegido
export const leerResponsable = () => { try { return localStorage.getItem('arc.responsable') || '' } catch { return '' } }
const recordar = (v) => { try { localStorage.setItem('arc.responsable', v) } catch { /* sin almacenamiento: no pasa nada */ } }

export function Responsable({ value, onChange }) {
  const { data } = useAjustes()
  const lista = [...new Set([...NOMBRES, ...(data ?? []).map((a) => a.responsable)])].filter(Boolean)
  const [otro, setOtro] = useState(false)
  const sel = otro || (value && !lista.includes(value)) || !lista.length ? OTRO : value
  const cambiar = (v) => { onChange(v); recordar(v) }
  return (
    <div className="flex flex-col gap-2">
      {lista.length > 0 && (
        <Select label="Responsable" value={sel} className="h-11 text-base"
          onChange={(e) => { const v = e.target.value; setOtro(v === OTRO); cambiar(v === OTRO ? '' : v) }}>
          {!value && !otro && <option value="">Elegir…</option>}
          {lista.map((n) => <option key={n} value={n}>{n}</option>)}
          <option value={OTRO}>Otro…</option>
        </Select>
      )}
      {sel === OTRO && (
        <Input label={lista.length ? 'Nombre (otro)' : 'Responsable'} value={value} placeholder="Nombre y apellido"
          className="h-11 text-base" onChange={(e) => cambiar(e.target.value)} />
      )}
    </div>
  )
}

export function ConteoFisico({ items = [], onClose }) {
  const [tab, setTab] = useState('contar')
  const [q, setQ] = useState('')
  const [ubi, setUbi] = useState('')
  const [crit, setCrit] = useState(false)
  const [ver, setVer] = useState(PAGINA)
  // key → { txt, anterior }: el stock del sistema se fija al empezar a contar ese repuesto
  const [conteo, setConteo] = useState({})
  const [motivo, setMotivo] = useState(MOTIVOS[0])
  const [resp, setResp] = useState(leerResponsable)
  const ajustar = useAjustarStock()

  const ubicaciones = useMemo(() => [...new Set(items.map((i) => i.ubicacion).filter(Boolean))].sort(), [items])
  const vista = useMemo(() => {
    const t = normCodigo(q), tl = q.trim().toLowerCase()
    return items.filter((i) => (!ubi || i.ubicacion === ubi) && (!crit || i.critico)
      && (!tl || (t && i.codigo_norm?.includes(t)) || (i.descripcion ?? '').toLowerCase().includes(tl)))
  }, [items, q, ubi, crit])

  const contados = items.filter((i) => conteo[i.key]?.txt?.trim())
    .map((i) => { const c = conteo[i.key], fisico = Math.max(0, Number(c.txt) || 0); return { item: { ...i, stock: c.anterior }, fisico, dif: fisico - c.anterior } })
  const faltan = contados.reduce((s, c) => s + (c.dif < 0 ? -c.dif : 0), 0)
  const sobran = contados.reduce((s, c) => s + (c.dif > 0 ? c.dif : 0), 0)
  const conDif = contados.filter((c) => c.dif !== 0).length

  const escribir = (i, txt) => setConteo((c) => ({ ...c, [i.key]: { txt, anterior: c[i.key]?.anterior ?? i.stock ?? 0 } }))

  const guardar = () => {
    if (!contados.length) return alert('Escribe la cantidad contada de al menos un repuesto.')
    if (!resp.trim()) return alert('Elige el responsable del conteo.')
    if (!confirm(`${motivo} · ${resp.trim()}\n\n${contados.length} repuestos contados, ${conDif} con diferencia.\nFaltan ${nf(faltan)} y sobran ${nf(sobran)} unidades.\n\nEl stock del sistema quedará igual al físico. ¿Guardar?`)) return
    ajustar.mutate({ filas: contados, motivo, responsable: resp.trim() }, {
      onSuccess: () => { setConteo({}); setTab('historial') },
      onError: (e) => alert('No se guardó: ' + e.message),
    })
  }

  return (
    <Modal open onClose={onClose} title="Conteo físico" size="xl" safeClose>
      <div className="flex gap-2 mb-3">
        {[['contar', 'Contar'], ['historial', 'Historial de ajustes']].map(([k, t]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`h-11 flex-1 rounded-lg text-sm font-semibold ${tab === k ? 'bg-amber-700 text-white' : 'bg-slate-100 text-slate-700'}`}>{t}</button>
        ))}
      </div>

      {tab === 'historial' ? <Historial /> : (
        <div className="flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_12rem_auto]">
            <Input placeholder="Buscar código o descripción" value={q} className="h-11 text-base" onChange={(e) => { setQ(e.target.value); setVer(PAGINA) }} />
            <Select value={ubi} className="h-11 text-base" onChange={(e) => { setUbi(e.target.value); setVer(PAGINA) }}>
              <option value="">Todas las ubicaciones</option>
              {ubicaciones.map((u) => <option key={u} value={u}>{u}</option>)}
            </Select>
            <label className="flex h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={crit} onChange={(e) => { setCrit(e.target.checked); setVer(PAGINA) }} />Solo críticos
            </label>
          </div>
          <p className="text-xs text-slate-500">Escribe lo que cuentas en el estante. Las filas que dejes vacías no se tocan.</p>

          <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200">
            {vista.slice(0, ver).map((i) => {
              const c = conteo[i.key], anterior = c?.anterior ?? i.stock ?? 0
              const dif = c?.txt?.trim() ? Math.max(0, Number(c.txt) || 0) - anterior : null
              return (
                <li key={i.key} className={`flex items-center gap-3 p-2 ${dif != null ? 'bg-amber-50/60' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-xs text-slate-500">{i.codigo}{i.ubicacion && <span className="ml-2 font-sans text-slate-400">· {i.ubicacion}</span>}</p>
                    <p className="text-sm font-medium text-slate-800 line-clamp-2">{i.descripcion}</p>
                    <p className="text-xs text-slate-500">Sistema: <b className="tabular-nums">{nf(anterior)}</b>
                      {dif != null && <span className={`ml-2 font-bold tabular-nums ${dif < 0 ? 'text-red-600' : dif > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{dif === 0 ? 'OK' : (dif > 0 ? '+' : '') + nf(dif)}</span>}
                    </p>
                  </div>
                  <input type="number" inputMode="decimal" min={0} step="any" aria-label={`Cantidad contada de ${i.codigo}`} placeholder="—"
                    value={c?.txt ?? ''} onChange={(e) => escribir(i, e.target.value)}
                    className="h-12 w-20 shrink-0 rounded-lg border border-slate-300 text-center text-lg font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </li>
              )
            })}
            {!vista.length && <li className="p-6 text-center text-sm text-slate-500">Sin resultados</li>}
          </ul>
          {vista.length > ver && <Button variant="outline" className="self-center" onClick={() => setVer((v) => v + PAGINA)}>Mostrar más ({nf(vista.length - ver)})</Button>}

          <div className="sticky bottom-0 -mx-1 flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
            <p className="text-sm text-slate-700"><b>{contados.length}</b> contados · <b>{conDif}</b> con diferencia · faltan <b className="text-red-600">{nf(faltan)}</b> · sobran <b className="text-amber-600">{nf(sobran)}</b></p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Select label="Motivo" value={motivo} className="h-11 text-base" onChange={(e) => setMotivo(e.target.value)}>
                {MOTIVOS.map((m) => <option key={m}>{m}</option>)}
              </Select>
              <Responsable value={resp} onChange={setResp} />
            </div>
            <Button onClick={guardar} disabled={ajustar.isPending || !contados.length} className="h-12 text-base">
              {ajustar.isPending ? 'Guardando…' : `Guardar ajuste (${contados.length})`}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

function Historial() {
  const { data, isLoading, error } = useAjustes()
  if (isLoading) return <p className="py-8 text-center text-sm text-slate-500">Cargando…</p>
  if (error) return <p className="py-8 text-center text-sm text-red-600">Error: {error.message}</p>
  return (
    <div className="flex flex-col gap-2">
      <Button variant="outline" className="self-start" disabled={!data.length}
        onClick={() => excelAjustes(data, `Ajustes_stock_${new Date().toLocaleDateString('en-CA')}.xlsx`).catch((e) => alert('No se pudo generar el Excel: ' + e.message))}>
        <FileSpreadsheet size={16} />Excel de diferencias
      </Button>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>{['Fecha', 'Código', 'Descripción', 'Antes', 'Físico', 'Dif.', 'Motivo', 'Responsable'].map((h) => <th key={h} className="px-2 py-2 text-left font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((a) => (
              <tr key={a.id}>
                <td className="px-2 py-1.5 whitespace-nowrap">{new Date(a.created_at).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td className="px-2 py-1.5 font-mono text-xs">{a.codigo}</td>
                <td className="px-2 py-1.5 min-w-48">{a.descripcion}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{nf(a.stock_anterior)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{nf(a.stock_fisico)}</td>
                <td className={`px-2 py-1.5 text-right font-bold tabular-nums ${a.diferencia < 0 ? 'text-red-600' : a.diferencia > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{a.diferencia > 0 ? '+' : ''}{nf(a.diferencia)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{a.motivo}{a.conteo?.startsWith('Unión') && <span className="block text-xs text-slate-500">{a.conteo}</span>}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{a.responsable}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.length && <p className="py-8 text-center text-sm text-slate-500">Todavía no hay ajustes.</p>}
      </div>
    </div>
  )
}
