import { useRef, useEffect, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { minCocada, cocadaStatus, NEU_PARAMS } from '../../hooks/useNeumaticos'

const TIRES = [
  { label:'P1',  desc:'Dir. Izq', keyE:'p1e',  keyI:'p1i',  x:-1.65, z: 2.8, front:true  },
  { label:'P2',  desc:'Dir. Der', keyE:'p2e',  keyI:'p2i',  x: 1.65, z: 2.8, front:true  },
  { label:'P3',  desc:'T-Izq F',  keyE:'p3e',  keyI:'p3i',  x:-1.95, z: 0.6, front:false },
  { label:'P4',  desc:'T-Der F',  keyE:'p4e',  keyI:'p4i',  x: 1.95, z: 0.6, front:false },
  { label:'P5',  desc:'T-Izq M',  keyE:'p5e',  keyI:'p5i',  x:-1.95, z:-0.6, front:false },
  { label:'P6',  desc:'T-Der M',  keyE:'p6e',  keyI:'p6i',  x: 1.95, z:-0.6, front:false },
  { label:'P7',  desc:'T-Izq T',  keyE:'p7e',  keyI:'p7i',  x:-1.95, z:-1.8, front:false },
  { label:'P8',  desc:'T-Der T',  keyE:'p8e',  keyI:'p8i',  x: 1.95, z:-1.8, front:false },
  { label:'P9',  desc:'Esp-Izq',  keyE:'p9e',  keyI:'p9i',  x:-1.95, z:-3.0, front:false },
  { label:'P10', desc:'Esp-Der',  keyE:'p10e', keyI:'p10i', x: 1.95, z:-3.0, front:false },
]

const HEX = { ok: 0x10b981, alerta: 0xf59e0b, retiro: 0xef4444, sin: 0x64748b }
const getHex = mm => HEX[cocadaStatus(mm)] ?? HEX.sin
const hexCss = hex => `#${hex.toString(16).padStart(6, '0')}`

export default function Visor3D({ row }) {
  const containerRef = useRef()
  const bodyMatsRef  = useRef([])
  const tiresRef     = useRef([])
  const cameraRef    = useRef(null)
  const controlsRef  = useRef(null)
  const rafRef       = useRef(null)
  const selRef       = useRef(null)   // current selection label (avoids stale closures)

  const [selected, setSelected] = useState(null)
  const [tooltip,  setTooltip]  = useState(null)
  const [xray,     setXray]     = useState(false)

  // Build Three.js scene when row changes
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    setXray(false)
    setSelected(null)
    setTooltip(null)
    selRef.current = null

    const w = container.clientWidth  || 600
    const h = container.clientHeight || 480

    // --- renderer ---
    const canvas = document.createElement('canvas')
    Object.assign(canvas.style, { position:'absolute', top:0, left:0, width:'100%', height:'100%' })
    container.appendChild(canvas)

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(w, h)
    renderer.shadowMap.enabled = true
    renderer.setClearColor(0x0f172a)

    // --- scene / camera / lights ---
    const scene  = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100)
    camera.position.set(5, 4, 8)
    cameraRef.current = camera

    scene.add(new THREE.AmbientLight(0xffffff, 0.6))
    const dir = new THREE.DirectionalLight(0xffffff, 1.2)
    dir.position.set(5, 8, 5)
    dir.castShadow = true
    scene.add(dir)
    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.4))
    scene.add(new THREE.GridHelper(20, 20, 0x334155, 0x1e293b))

    // --- orbit controls ---
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.maxPolarAngle = Math.PI / 2.1
    controls.minDistance   = 3
    controls.maxDistance   = 20
    controls.target.set(0, 0, 0)
    controlsRef.current = controls

    // --- truck body ---
    const bodyMats = []
    const box = (pos, size, color) => {
      const geo = new THREE.BoxGeometry(...size)
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3 })
      const m = new THREE.Mesh(geo, mat)
      m.position.set(...pos)
      m.castShadow = true
      scene.add(m)
      bodyMats.push(mat)
    }
    box([0, 0.18, -0.4], [2.6, 0.22, 7.0], 0x1e293b)  // chassis
    box([0, 1.2,  2.5],  [2.1, 2.0,  2.0], 0x334155)  // cabin
    box([0, 1.1, -1.0],  [2.7, 1.5,  4.5], 0x475569)  // dump bed
    box([0, 0.38,-1.0],  [2.5, 0.08, 4.3], 0x64748b)  // bed floor
    // windshield (kept opaque in xray too)
    const wsGeo = new THREE.BoxGeometry(1.9, 1.0, 0.08)
    const wsMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.5, roughness: 0.1 })
    const ws = new THREE.Mesh(wsGeo, wsMat)
    ws.position.set(0, 1.5, 3.5)
    scene.add(ws)
    // exhaust
    {
      const geo = new THREE.CylinderGeometry(0.07, 0.07, 1.4, 8)
      const mat = new THREE.MeshStandardMaterial({ color: 0x475569 })
      const m   = new THREE.Mesh(geo, mat)
      m.position.set(0.6, 2.4, 1.8)
      scene.add(m)
      bodyMats.push(mat)
    }
    bodyMatsRef.current = bodyMats

    // --- tires ---
    const tireMeshes = []
    const hitObjs    = []

    TIRES.forEach(td => {
      const mmMin = minCocada(row[td.keyE], row[td.keyI])
      const hex   = getHex(mmMin)
      const h     = td.front ? 0.68 : 0.88
      const r     = 0.52

      const group = new THREE.Group()
      group.position.set(td.x, 0.55, td.z)

      // rubber
      const rubberGeo = new THREE.CylinderGeometry(r, r, h, 24)
      const rubberMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.95 })
      const rubber    = new THREE.Mesh(rubberGeo, rubberMat)
      rubber.rotation.z = Math.PI / 2
      rubber.userData   = { tireLabel: td.label }
      rubber.castShadow = true
      group.add(rubber)
      hitObjs.push(rubber)

      // rim
      const rimGeo = new THREE.CylinderGeometry(0.31, 0.31, h + 0.02, 16)
      const rimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 })
      const rim    = new THREE.Mesh(rimGeo, rimMat)
      rim.rotation.z = Math.PI / 2
      group.add(rim)

      // status ring (torus)
      const ringGeo = new THREE.TorusGeometry(r + 0.02, 0.055, 8, 32)
      const ringMat = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.35 })
      const ring    = new THREE.Mesh(ringGeo, ringMat)
      ring.rotation.z   = Math.PI / 2
      ring.userData     = { tireLabel: td.label }
      group.add(ring)
      hitObjs.push(ring)

      // selection halo
      const selGeo  = new THREE.TorusGeometry(r + 0.18, 0.04, 8, 32)
      const selMat  = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.8, transparent: true, opacity: 0.9 })
      const selRing = new THREE.Mesh(selGeo, selMat)
      selRing.rotation.z = Math.PI / 2
      selRing.visible    = false
      group.add(selRing)

      scene.add(group)
      tireMeshes.push({ td, rubber, ring, ringMat, selRing, mmMin })
    })
    tiresRef.current = tireMeshes

    // --- raycaster ---
    const raycaster = new THREE.Raycaster()
    const mouse     = new THREE.Vector2()
    let hoveredLabel = null

    const getHit = (e) => {
      const rect = container.getBoundingClientRect()
      mouse.x = ((e.clientX - rect.left) / rect.width)  * 2 - 1
      mouse.y = -((e.clientY - rect.top)  / rect.height) * 2 + 1
      raycaster.setFromCamera(mouse, camera)
      const hits = raycaster.intersectObjects(hitObjs)
      if (!hits.length) return null
      const lbl = hits[0].object.userData.tireLabel
      return tireMeshes.find(t => t.td.label === lbl) ?? null
    }

    const onMouseMove = (e) => {
      const hit = getHit(e)
      canvas.style.cursor = hit ? 'pointer' : 'default'
      if (hit) {
        const rect = container.getBoundingClientRect()
        setTooltip({ label: hit.td.label, desc: hit.td.desc, mmMin: hit.mmMin, x: e.clientX - rect.left, y: e.clientY - rect.top })
        if (hoveredLabel !== hit.td.label) {
          if (hoveredLabel) {
            const prev = tireMeshes.find(t => t.td.label === hoveredLabel)
            if (prev) prev.ringMat.emissiveIntensity = 0.35
          }
          hit.ringMat.emissiveIntensity = 0.9
          hoveredLabel = hit.td.label
        }
      } else {
        setTooltip(null)
        if (hoveredLabel) {
          const prev = tireMeshes.find(t => t.td.label === hoveredLabel)
          if (prev && cocadaStatus(prev.mmMin) !== 'retiro') prev.ringMat.emissiveIntensity = 0.35
          hoveredLabel = null
        }
      }
    }

    const onClick = (e) => {
      const hit    = getHit(e)
      const clicked = hit ? hit.td.label : null
      const finalSel = selRef.current === clicked ? null : clicked
      selRef.current = finalSel
      tireMeshes.forEach(t => { t.selRing.visible = t.td.label === finalSel })
      setSelected(finalSel)
    }

    canvas.addEventListener('mousemove', onMouseMove)
    canvas.addEventListener('click', onClick)

    // --- animation loop ---
    let tick = 0
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      tick += 0.025
      tireMeshes.forEach(t => {
        if (cocadaStatus(t.mmMin) === 'retiro') {
          t.ringMat.emissiveIntensity = 0.2 + Math.abs(Math.sin(tick * 2)) * 0.9
        }
      })
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    // --- resize ---
    const ro = new ResizeObserver(() => {
      const nw = container.clientWidth
      const nh = container.clientHeight
      camera.aspect = nw / nh
      camera.updateProjectionMatrix()
      renderer.setSize(nw, nh)
    })
    ro.observe(container)

    // --- cleanup ---
    return () => {
      cancelAnimationFrame(rafRef.current)
      canvas.removeEventListener('mousemove', onMouseMove)
      canvas.removeEventListener('click', onClick)
      ro.disconnect()
      controls.dispose()
      scene.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose()
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose())
          else obj.material.dispose()
        }
      })
      renderer.dispose()
      if (container.contains(canvas)) container.removeChild(canvas)
      cameraRef.current    = null
      controlsRef.current  = null
      tiresRef.current     = []
      bodyMatsRef.current  = []
    }
  }, [row])

  // Sync xray to body materials (runs after scene is built)
  useEffect(() => {
    bodyMatsRef.current.forEach(mat => {
      mat.transparent = xray
      mat.opacity     = xray ? 0.18 : 1.0
      mat.needsUpdate = true
    })
  }, [xray])

  const goTo = (pos, tgt = [0, 0, 0]) => {
    const cam  = cameraRef.current
    const ctrl = controlsRef.current
    if (!cam || !ctrl) return
    cam.position.set(...pos)
    ctrl.target.set(...tgt)
    ctrl.update()
  }

  const PRESETS = [
    { label:'3D',        pos:[5, 4, 8],    tgt:[0,0,0] },
    { label:'Superior',  pos:[0, 10, 0.1], tgt:[0,0,0] },
    { label:'Izquierda', pos:[-8, 2, 0],   tgt:[0,0,0] },
    { label:'Derecha',   pos:[8, 2, 0],    tgt:[0,0,0] },
  ]

  const selData  = selected ? TIRES.find(t => t.label === selected) : null
  const selMmMin = selData  ? minCocada(row[selData.keyE], row[selData.keyI]) : null
  const selSt    = cocadaStatus(selMmMin)
  const stCls    = { ok:'text-emerald-600', alerta:'text-amber-600', retiro:'text-red-600' }
  const stBg     = { ok:'bg-emerald-50 border-emerald-200', alerta:'bg-amber-50 border-amber-200', retiro:'bg-red-50 border-red-200' }

  return (
    <div className="flex flex-col gap-3">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden">
          {PRESETS.map(p => (
            <button key={p.label} onClick={() => goTo(p.pos, p.tgt)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 border-r border-slate-200 last:border-0 transition-colors cursor-pointer">
              {p.label}
            </button>
          ))}
        </div>
        <button onClick={() => setXray(x => !x)}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${xray ? 'border-sky-400 bg-sky-50 text-sky-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
          🔬 Rayos X {xray ? 'ON' : 'OFF'}
        </button>
        <div className="ml-auto text-xs text-slate-500">Arrastra · Scroll = zoom · Clic en llanta</div>
      </div>

      <div className="flex gap-3">
        {/* 3D canvas */}
        <div
          ref={containerRef}
          className="flex-1 h-[480px] rounded-xl overflow-hidden relative"
          style={{ background: '#0f172a' }}
        >
          {tooltip && (
            <div
              className="pointer-events-none absolute z-10 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs font-bold text-white shadow-xl backdrop-blur-sm whitespace-nowrap"
              style={{ left: tooltip.x + 14, top: Math.max(4, tooltip.y - 10) }}>
              <div className="text-slate-300">{tooltip.label} · {tooltip.desc}</div>
              <div className="mt-0.5" style={{ color: hexCss(getHex(tooltip.mmMin)) }}>
                {tooltip.mmMin != null
                  ? `${tooltip.mmMin} mm · ${cocadaStatus(tooltip.mmMin) === 'retiro' ? '⛔ RETIRO' : cocadaStatus(tooltip.mmMin) === 'alerta' ? '⚠ Alerta' : '✓ OK'}`
                  : 'Sin medición'}
              </div>
            </div>
          )}
        </div>

        {/* Detail panel */}
        <div className="w-52 shrink-0 rounded-xl border border-slate-200 bg-white overflow-y-auto">
          {!selected ? (
            <div className="flex h-full items-center justify-center text-slate-500 text-sm px-4 text-center">
              Haz clic en un neumático para ver el detalle
            </div>
          ) : (
            <div className="p-4 space-y-4">
              <div>
                <div className="text-2xl font-bold text-slate-900">{selected}</div>
                <div className="text-sm text-slate-500">{selData?.desc}</div>
              </div>
              <div className={`rounded-xl border p-3 ${stBg[selSt] ?? 'bg-slate-50 border-slate-200'}`}>
                <div className={`text-3xl font-bold tabular-nums ${stCls[selSt] ?? 'text-slate-500'}`}>
                  {selMmMin != null ? `${selMmMin} mm` : '—'}
                </div>
                <div className={`text-sm font-semibold ${stCls[selSt] ?? 'text-slate-500'}`}>
                  {selSt === 'retiro' ? '⛔ FUERA DE SERVICIO' : selSt === 'alerta' ? '⚠ EN ALERTA' : selSt === 'ok' ? '✓ Operativo' : 'Sin medición'}
                </div>
                {selMmMin != null && (
                  <div className="mt-2 h-2 rounded-full bg-white/60">
                    <div
                      className={`h-full rounded-full transition-all ${selSt === 'ok' ? 'bg-emerald-500' : selSt === 'alerta' ? 'bg-amber-500' : 'bg-red-500'}`}
                      style={{ width: `${Math.max(0, Math.min(100, (selMmMin / NEU_PARAMS.nuevo) * 100))}%` }}
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[{ k: selData?.keyE, lbl: 'Exterior (E)' }, { k: selData?.keyI, lbl: 'Interior (I)' }].map(({ k, lbl }) => {
                  if (!k) return null
                  const v  = row[k]
                  const s  = cocadaStatus(v)
                  const c  = s === 'ok' ? 'text-emerald-700 bg-emerald-50' : s === 'alerta' ? 'text-amber-700 bg-amber-50' : s === 'retiro' ? 'text-red-700 bg-red-50' : 'text-slate-500 bg-slate-50'
                  return (
                    <div key={k} className={`rounded-lg p-3 ${c}`}>
                      <div className="text-xs font-semibold opacity-70">{lbl}</div>
                      <div className="text-xl font-bold tabular-nums">{v != null ? `${v} mm` : '—'}</div>
                    </div>
                  )
                })}
              </div>
              <div className="text-xs text-slate-500">
                Retiro: &lt;{NEU_PARAMS.retiro} mm · Alerta: &lt;{NEU_PARAMS.alerta} mm
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs text-slate-600 justify-center">
        {[
          { hex: 0x10b981, label: `OK (>${NEU_PARAMS.alerta} mm)` },
          { hex: 0xf59e0b, label: `Alerta (${NEU_PARAMS.retiro}–${NEU_PARAMS.alerta} mm)` },
          { hex: 0xef4444, label: `Retiro (<${NEU_PARAMS.retiro} mm) · parpadea` },
          { hex: 0x64748b, label: 'Sin medición' },
        ].map(({ hex, label }) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: hexCss(hex) }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}
