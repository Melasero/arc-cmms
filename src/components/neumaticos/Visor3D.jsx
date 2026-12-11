import { useRef, useState, Suspense } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Html, Grid } from '@react-three/drei'
import { minCocada, cocadaStatus, NEU_PARAMS } from '../../hooks/useNeumaticos'

const COLOR_NEU = { ok: '#10b981', alerta: '#f59e0b', retiro: '#ef4444', sin: '#64748b' }
const getColor = (mm) => COLOR_NEU[cocadaStatus(mm)] ?? COLOR_NEU.sin

// Posiciones 3D de cada neumático sobre el volquete
// [x, z] — x=izq/der, z=adelante/atrás. y lo fija el componente Neumatico.
const TIRE_POS = {
  p1:  { x: -1.65, z:  3.0, label: 'P1',  desc: 'Dir. Izq',  keyE: 'p1e',  keyI: 'p1i',  front: true  },
  p2:  { x:  1.65, z:  3.0, label: 'P2',  desc: 'Dir. Der',  keyE: 'p2e',  keyI: 'p2i',  front: true  },
  p3:  { x: -1.95, z:  0.6, label: 'P3',  desc: 'T-Izq F',   keyE: 'p3e',  keyI: 'p3i',  front: false },
  p4:  { x:  1.95, z:  0.6, label: 'P4',  desc: 'T-Der F',   keyE: 'p4e',  keyI: 'p4i',  front: false },
  p5:  { x: -1.95, z: -0.6, label: 'P5',  desc: 'T-Izq M',   keyE: 'p5e',  keyI: 'p5i',  front: false },
  p6:  { x:  1.95, z: -0.6, label: 'P6',  desc: 'T-Der M',   keyE: 'p6e',  keyI: 'p6i',  front: false },
  p7:  { x: -1.95, z: -1.8, label: 'P7',  desc: 'T-Izq T',   keyE: 'p7e',  keyI: 'p7i',  front: false },
  p8:  { x:  1.95, z: -1.8, label: 'P8',  desc: 'T-Der T',   keyE: 'p8e',  keyI: 'p8i',  front: false },
  p9:  { x: -1.95, z: -3.0, label: 'P9',  desc: 'Esp-Izq',   keyE: 'p9e',  keyI: 'p9i',  front: false },
  p10: { x:  1.95, z: -3.0, label: 'P10', desc: 'Esp-Der',   keyE: 'p10e', keyI: 'p10i', front: false },
}

function TruckBody({ xray }) {
  const op = xray ? 0.22 : 0.92
  const mat = (color) => ({ color, transparent: true, opacity: op, roughness: 0.5, metalness: 0.3 })
  return (
    <group>
      {/* Chasis */}
      <mesh position={[0, 0.18, -0.4]}>
        <boxGeometry args={[2.6, 0.22, 7.0]} />
        <meshStandardMaterial {...mat('#1e293b')} />
      </mesh>
      {/* Cabina */}
      <mesh position={[0, 1.2, 2.5]}>
        <boxGeometry args={[2.1, 2.0, 2.0]} />
        <meshStandardMaterial {...mat('#334155')} />
      </mesh>
      {/* Parabrisas */}
      <mesh position={[0, 1.5, 3.5]}>
        <boxGeometry args={[1.9, 1.0, 0.08]} />
        <meshStandardMaterial color="#7dd3fc" transparent opacity={0.5} roughness={0.1} />
      </mesh>
      {/* Tolva */}
      <mesh position={[0, 1.1, -1.0]}>
        <boxGeometry args={[2.7, 1.5, 4.5]} />
        <meshStandardMaterial {...mat('#475569')} />
      </mesh>
      {/* Piso tolva (más claro) */}
      <mesh position={[0, 0.38, -1.0]}>
        <boxGeometry args={[2.5, 0.08, 4.3]} />
        <meshStandardMaterial {...mat('#64748b')} />
      </mesh>
      {/* Escape */}
      <mesh position={[0.6, 2.4, 1.8]}>
        <cylinderGeometry args={[0.07, 0.07, 1.4, 8]} />
        <meshStandardMaterial {...mat('#475569')} />
      </mesh>
    </group>
  )
}

function Neumatico({ data, row, selected, onHover, onClick }) {
  const mmE = row[data.keyE]
  const mmI = row[data.keyI]
  const mmMin = minCocada(mmE, mmI)
  const color = getColor(mmMin)
  const isRet = cocadaStatus(mmMin) === 'retiro'
  const isSel = selected === data.label
  const meshRef = useRef()
  const [hov, setHov] = useState(false)

  // Pulso si está en retiro
  useFrame(({ clock }) => {
    if (!meshRef.current) return
    if (isRet) {
      const scale = 1 + Math.sin(clock.elapsedTime * 3) * 0.06
      meshRef.current.scale.set(scale, 1, scale)
    } else {
      meshRef.current.scale.set(1, 1, 1)
    }
  })

  const rW = data.front ? 0.28 : 0.38  // radio (traseros más anchos = doble)
  const h = 0.72

  return (
    <group position={[data.x, 0.5, data.z]}>
      {/* Llanta */}
      <mesh ref={meshRef}
        rotation={[0, 0, Math.PI / 2]}
        onPointerEnter={(e) => { e.stopPropagation(); setHov(true); onHover(data.label) }}
        onPointerLeave={() => { setHov(false); onHover(null) }}
        onClick={(e) => { e.stopPropagation(); onClick(data.label) }}>
        <cylinderGeometry args={[0.52, 0.52, h + (data.front ? 0 : 0.14), 24]} />
        <meshStandardMaterial color="#111827" roughness={0.9} />
      </mesh>
      {/* Cocada (aro exterior) */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.52, 0.055, 8, 24]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={isSel ? 0.8 : hov ? 0.5 : 0.2} />
      </mesh>
      {/* Aro metálico */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.30, 0.30, h + 0.04, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.3} />
      </mesh>
      {/* Halo de selección */}
      {isSel && (
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.65, 0.04, 8, 24]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1} transparent opacity={0.9} />
        </mesh>
      )}
      {/* Tooltip hover */}
      {(hov || isSel) && (
        <Html distanceFactor={8} position={[data.x < 0 ? -0.9 : 0.9, 0.9, 0]} center>
          <div className="pointer-events-none rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs font-bold text-white shadow-xl backdrop-blur-sm whitespace-nowrap">
            <div className="text-slate-300">{data.label} · {data.desc}</div>
            <div className="mt-0.5" style={{ color }}>
              {mmMin != null ? `${mmMin} mm · ${cocadaStatus(mmMin) === 'retiro' ? '⛔ RETIRO' : cocadaStatus(mmMin) === 'alerta' ? '⚠ Alerta' : '✓ OK'}` : 'Sin medición'}
            </div>
            {mmE != null && mmI != null && (
              <div className="text-slate-400 font-normal">E:{mmE}mm · I:{mmI}mm</div>
            )}
          </div>
        </Html>
      )}
    </group>
  )
}

function PanelDetalleTire({ label, row }) {
  if (!label) return (
    <div className="flex h-full items-center justify-center text-slate-500 text-sm">
      <span>Haz clic en un neumático para ver el detalle</span>
    </div>
  )
  const pos = Object.values(TIRE_POS).find(p => p.label === label)
  if (!pos) return null
  const mmE = row[pos.keyE]
  const mmI = row[pos.keyI]
  const mmMin = minCocada(mmE, mmI)
  const st = cocadaStatus(mmMin)
  const color = { ok: 'text-emerald-600', alerta: 'text-amber-600', retiro: 'text-red-600' }[st] ?? 'text-slate-500'
  const bg = { ok: 'bg-emerald-50 border-emerald-200', alerta: 'bg-amber-50 border-amber-200', retiro: 'bg-red-50 border-red-200' }[st] ?? 'bg-slate-50 border-slate-200'
  const pct = mmMin != null ? Math.max(0, Math.min(100, (mmMin / NEU_PARAMS.nuevo) * 100)) : 0
  const barCol = { ok: 'bg-emerald-500', alerta: 'bg-amber-500', retiro: 'bg-red-500' }[st] ?? 'bg-slate-300'

  return (
    <div className="p-4 space-y-4">
      <div>
        <div className="text-2xl font-bold text-slate-900">{label}</div>
        <div className="text-sm text-slate-500">{pos.desc}</div>
      </div>
      <div className={`rounded-xl border p-3 ${bg}`}>
        <div className={`text-3xl font-bold tabular-nums ${color}`}>{mmMin != null ? `${mmMin} mm` : '—'}</div>
        <div className={`text-sm font-semibold ${color}`}>
          {st === 'retiro' ? '⛔ FUERA DE SERVICIO' : st === 'alerta' ? '⚠ EN ALERTA' : st === 'ok' ? '✓ Operativo' : 'Sin medición'}
        </div>
        {mmMin != null && (
          <div className="mt-2 h-2 rounded-full bg-white/60">
            <div className={`h-full rounded-full transition-all ${barCol}`} style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[{ k: pos.keyE, label: 'Exterior (E)' }, { k: pos.keyI, label: 'Interior (I)' }].map(({ k, label: lbl }) => {
          const v = row[k]
          const s = cocadaStatus(v)
          const c = { ok: 'text-emerald-700 bg-emerald-50', alerta: 'text-amber-700 bg-amber-50', retiro: 'text-red-700 bg-red-50' }[s] ?? 'text-slate-500 bg-slate-50'
          return (
            <div key={k} className={`rounded-lg p-3 ${c}`}>
              <div className="text-xs font-semibold opacity-70">{lbl}</div>
              <div className="text-xl font-bold tabular-nums">{v != null ? `${v} mm` : '—'}</div>
            </div>
          )
        })}
      </div>
      <div className="text-xs text-slate-500 space-y-0.5">
        <div>Retiro: &lt;{NEU_PARAMS.retiro} mm · Alerta: &lt;{NEU_PARAMS.alerta} mm · Nuevo: {NEU_PARAMS.nuevo} mm</div>
      </div>
    </div>
  )
}

export default function Visor3D({ row }) {
  const [selected, setSelected] = useState(null)
  const [hovered, setHovered] = useState(null)
  const [xray, setXray] = useState(false)
  const orbitRef = useRef()

  const presets = {
    '3D':       { position: [5, 4, 8],    target: [0, 0, 0] },
    'Superior': { position: [0, 10, 0.1], target: [0, 0, 0] },
    'Izquierda':{ position: [-8, 2, 0],   target: [0, 0, 0] },
    'Derecha':  { position: [8, 2, 0],    target: [0, 0, 0] },
  }

  const goTo = (key) => {
    const c = orbitRef.current
    if (!c) return
    const { position, target } = presets[key]
    c.object.position.set(...position)
    c.target.set(...target)
    c.update()
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {/* Presets de cámara */}
        <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden">
          {Object.keys(presets).map(k => (
            <button key={k} onClick={() => goTo(k)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 border-r border-slate-200 last:border-0 transition-colors cursor-pointer">
              {k}
            </button>
          ))}
        </div>
        {/* Rayos X */}
        <button onClick={() => setXray(x => !x)}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${xray ? 'border-sky-400 bg-sky-50 text-sky-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
          🔬 Rayos X {xray ? 'ON' : 'OFF'}
        </button>
        <div className="ml-auto text-xs text-slate-500">Arrastra · Scroll = zoom · Clic en llanta</div>
      </div>

      <div className="flex gap-3">
        {/* Canvas 3D */}
        <div className="flex-1 h-[480px] rounded-xl overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-slate-800">
          <Suspense fallback={<div className="flex h-full items-center justify-center text-slate-400 text-sm">Cargando visor 3D…</div>}>
            <Canvas camera={{ position: [5, 4, 8], fov: 45 }} shadows>
              <ambientLight intensity={0.5} />
              <directionalLight position={[5, 8, 5]} intensity={1.2} castShadow />
              <directionalLight position={[-5, 3, -3]} intensity={0.4} />
              <pointLight position={[0, 6, 0]} intensity={0.6} />

              <Grid
                args={[20, 20]}
                position={[0, -0.05, 0]}
                cellColor="#334155"
                sectionColor="#1e293b"
                cellSize={1}
                sectionSize={4}
                fadeDistance={18}
              />

              <TruckBody xray={xray} />

              {Object.values(TIRE_POS).map(tp => (
                <Neumatico
                  key={tp.label}
                  data={tp}
                  row={row}
                  selected={selected}
                  onHover={setHovered}
                  onClick={(lbl) => setSelected(s => s === lbl ? null : lbl)}
                />
              ))}

              <OrbitControls
                ref={orbitRef}
                enableDamping
                dampingFactor={0.08}
                maxPolarAngle={Math.PI / 2.1}
                minDistance={3}
                maxDistance={18}
              />
            </Canvas>
          </Suspense>
        </div>

        {/* Panel detalle */}
        <div className="w-52 shrink-0 rounded-xl border border-slate-200 bg-white overflow-y-auto">
          <PanelDetalleTire label={selected} row={row} />
        </div>
      </div>

      {/* Leyenda semáforo */}
      <div className="flex flex-wrap gap-4 text-xs text-slate-600 justify-center">
        {[
          { color: '#10b981', label: `OK (>${NEU_PARAMS.alerta} mm)` },
          { color: '#f59e0b', label: `Alerta (${NEU_PARAMS.retiro}–${NEU_PARAMS.alerta} mm)` },
          { color: '#ef4444', label: `Retiro (<${NEU_PARAMS.retiro} mm) · parpadea` },
          { color: '#64748b', label: 'Sin medición' },
        ].map(({ color, label }) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: color }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}
