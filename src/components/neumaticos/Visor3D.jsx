import { useRef, useEffect, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { minCocada, cocadaStatus, cocadaNueva, NEU_PARAMS } from '../../hooks/useNeumaticos'

// Geometría 6×4: radio/ancho de llanta, posiciones laterales y de ejes (z+ = adelante)
const R = 0.55, W = 0.36
const XF = 1.05, XO = 1.16, XI = 0.74
const ZF = 2.6, Z2 = -1.2, Z3 = -2.6

// Numeración de campo. Mirando hacia adelante (z+), la izquierda del camión es x+: chofer = x+, copiloto = x−.
const TIRES = [
  { label:'P1',  desc:'Delantera Chofer',       keyE:'p1e',  keyI:'p1i',  x: XF, z:ZF },
  { label:'P2',  desc:'Delantera Copiloto',     keyE:'p2e',  keyI:'p2i',  x:-XF, z:ZF },
  { label:'P3',  desc:'Eje 2 Chofer Ext',       keyE:'p3e',  keyI:'p3i',  x: XO, z:Z2 },
  { label:'P4',  desc:'Eje 2 Chofer Int',       keyE:'p4e',  keyI:'p4i',  x: XI, z:Z2, inner:true },
  { label:'P5',  desc:'Eje 2 Copiloto Int',     keyE:'p5e',  keyI:'p5i',  x:-XI, z:Z2, inner:true },
  { label:'P6',  desc:'Eje 2 Copiloto Ext',     keyE:'p6e',  keyI:'p6i',  x:-XO, z:Z2 },
  { label:'P7',  desc:'Eje 3 Chofer Ext',       keyE:'p7e',  keyI:'p7i',  x: XO, z:Z3 },
  { label:'P8',  desc:'Eje 3 Chofer Int',       keyE:'p8e',  keyI:'p8i',  x: XI, z:Z3, inner:true },
  { label:'P9',  desc:'Eje 3 Copiloto Int',     keyE:'p9e',  keyI:'p9i',  x:-XI, z:Z3, inner:true },
  { label:'P10', desc:'Eje 3 Copiloto Ext',     keyE:'p10e', keyI:'p10i', x:-XO, z:Z3 },
]

const HEX = { ok: 0x10b981, alerta: 0xf59e0b, retiro: 0xef4444, sin: 0x64748b }
const getHex = mm => HEX[cocadaStatus(mm)] ?? HEX.sin
const hexCss = hex => `#${hex.toString(16).padStart(6, '0')}`

const AXIS_X = [0, 0, Math.PI / 2]
const AXIS_Z = [Math.PI / 2, 0, 0]

// Perfil lateral [z, y] extruido a lo ancho (eje X), centrado en x=0
function extrudeX(pts, width, bevel = 0) {
  const s = new THREE.Shape()
  s.moveTo(...pts[0])
  pts.slice(1).forEach(p => s.lineTo(...p))
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, {
    depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4,
  })
  g.translate(0, 0, -width / 2)
  g.rotateY(-Math.PI / 2)
  return g
}

function disposeTree(root) {
  root.traverse(obj => {
    if (obj.geometry) obj.geometry.dispose()
    if (obj.material) [].concat(obj.material).forEach(m => m.dispose())
  })
}

// Volvo FMX 6×4 con tolva roquera. `mat` crea y registra materiales (para Rayos X).
function buildTruck(scene, mat) {
  const white    = mat({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.08 })
  const graphite = mat({ color: 0x334155, roughness: 0.42, metalness: 0.6 })
  const rib      = mat({ color: 0x475569, roughness: 0.38, metalness: 0.65 })
  const black    = mat({ color: 0x111827, roughness: 0.65 })
  const fender   = mat({ color: 0x1f2937, roughness: 0.7, side: THREE.DoubleSide })
  const steel    = mat({ color: 0x374151, roughness: 0.4, metalness: 0.75 })
  const chrome   = mat({ color: 0xe2e8f0, roughness: 0.12, metalness: 1 })
  const alu      = mat({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.9 })
  const glass    = mat({ color: 0x0f172a, roughness: 0.05, metalness: 0.9 })
  const led      = mat({ color: 0xffffff, emissive: 0xf8fafc, emissiveIntensity: 1.6 })
  const tail     = mat({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 0.9 })
  const amber    = mat({ color: 0x78350f, emissive: 0xf59e0b, emissiveIntensity: 1.2 })

  const add = (geo, m, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = []) => {
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, ry, rz)
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  const box = (size, m, pos, rot) => add(new THREE.BoxGeometry(...size), m, pos, rot)
  const cyl = (r, len, m, pos, rot, seg = 20) => add(new THREE.CylinderGeometry(r, r, len, seg), m, pos, rot)

  // ── Chasis, ejes y tren motriz ──
  for (const s of [-1, 1]) {
    box([0.14, 0.3, 7.2], black, [s * 0.45, 0.9, -0.2])          // largueros
    box([0.16, 0.16, 5.4], steel, [s * 0.45, 1.13, -1.15])       // subchasis tolva
    box([0.12, 0.1, 2.0], steel, [s * 0.45, 0.7, (Z2 + Z3) / 2]) // ballesta tándem
  }
  for (const z of [3.0, 1.8, 0.2, -1.9, -3.5]) box([0.9, 0.12, 0.12], black, [0, 0.9, z])
  cyl(0.07, 2.1, steel, [0, R, ZF], AXIS_X)
  for (const z of [Z2, Z3]) {
    cyl(0.11, 2.5, steel, [0, R, z], AXIS_X)
    add(new THREE.SphereGeometry(0.26, 20, 14), steel, [0, R + 0.03, z]).scale.set(1, 1, 1.2) // diferencial
  }
  cyl(0.05, 4.6, chrome, [0, 0.62, -0.3], AXIS_Z)               // cardán

  // ── Cabina FMX ──
  add(extrudeX([[2.0, 1.2], [3.72, 1.2], [3.75, 2.05], [3.55, 3.05], [3.3, 3.15], [2.0, 3.15]], 2.18, 0.06), white)
  const wsTilt = Math.atan2(-0.18, 0.85)
  box([2.0, 0.85, 0.02], glass, [0, 2.525 + 0.015, 3.66 + 0.07], [wsTilt, 0, 0])   // parabrisas
  box([2.3, 0.07, 0.42], black, [0, 3.1, 3.72], [0.12, 0, 0])                       // visera parasol
  box([1.4, 0.62, 0.05], black, [0, 1.62, 3.82])                                    // parrilla
  box([1.5, 0.05, 0.03], chrome, [0, 1.62, 3.855], [0, 0, -0.35])                   // franja diagonal
  cyl(0.07, 0.03, chrome, [0, 1.62, 3.87], AXIS_Z, 24)                              // emblema
  box([2.45, 0.32, 0.32], steel, [0, 1.02, 3.86])                                   // parachoques
  box([1.6, 0.12, 0.4], steel, [0, 0.82, 3.8])                                      // cubrecárter
  for (const s of [-1, 1]) {
    box([0.42, 0.2, 0.04], black, [s * 0.88, 1.38, 3.82])                           // carcasa faro
    box([0.36, 0.14, 0.03], led, [s * 0.88, 1.38, 3.845])                           // faro LED
    box([0.02, 0.62, 0.95], glass, [s * 1.155, 2.6, 2.95])                          // ventana lateral
    box([0.3, 0.04, 0.04], black, [s * 1.3, 2.75, 3.45])                            // brazo espejo
    box([0.08, 0.45, 0.22], black, [s * 1.45, 2.55, 3.45])                          // espejo
    // guardafango delantero
    add(new THREE.CylinderGeometry(0.66, 0.66, 0.44, 24, 1, true, 0, Math.PI), fender, [s * XF, R, ZF], AXIS_X)
  }

  // ── Entre cabina y tolva: cilindro telescópico, tanque, escape ──
  cyl(0.16, 0.7, steel,  [0, 1.45, 1.75], [0.08, 0, 0])
  cyl(0.13, 0.6, chrome, [0, 2.05, 1.72], [0.08, 0, 0])
  cyl(0.10, 0.55, chrome, [0, 2.55, 1.68], [0.08, 0, 0])
  box([0.4, 0.2, 0.3], graphite, [0, 2.85, 1.65])
  cyl(0.28, 1.2, alu, [-0.85, 0.85, 0.95], AXIS_Z, 28)                              // tanque combustible
  for (const z of [0.55, 1.35]) add(new THREE.TorusGeometry(0.285, 0.02, 6, 28), black, [-0.85, 0.85, z])
  cyl(0.06, 0.06, black, [-0.85, 1.15, 1.2])                                        // tapa
  box([0.4, 0.45, 0.8], black, [0.85, 0.85, 1.0])                                   // caja baterías
  cyl(0.07, 1.5, steel, [1.0, 2.25, 1.88])                                          // escape

  // ── Tolva roquera ──
  const topY = z => 2.6 + 0.2 * (z + 3.95) / 5.45
  box([2.5, 0.1, 4.7], graphite, [0, 1.26, -0.85])                                  // piso
  box([2.5, 0.1, 0.896], graphite, [0, 1.505, -3.575], [0.579, 0, 0])               // caída trasera
  box([2.5, 2.15, 0.1], graphite, [0, 2.28, 1.5])                                   // pared frontal
  box([2.5, 0.08, 1.55], graphite, [0, 3.4, 2.25], [-0.05, 0, 0])                   // visera protectora
  box([2.5, 0.12, 0.08], rib, [0, 3.38, 3.03])                                      // borde visera
  box([2.5, 0.95, 0.08], graphite, [0, 2.2, -4.0], [-0.1, 0, 0])                    // compuerta
  cyl(0.06, 2.6, steel, [0, 2.68, -4.0], AXIS_X)                                    // bisagra compuerta
  for (const s of [-1, 1]) {
    add(extrudeX([[1.5, 1.21], [-3.2, 1.21], [-3.95, 1.7], [-3.95, 2.6], [1.5, 2.8]], 0.08), graphite, [s * 1.21, 0, 0])
    add(extrudeX([[1.5, 2.8], [1.5, 3.36], [2.4, 3.36]], 0.06), graphite, [s * 1.22, 0, 0]) // cartela visera
    box([0.14, 0.12, 5.5], rib, [s * 1.25, (topY(1.5) + topY(-3.95)) / 2, -1.225], [-0.0367, 0, 0]) // larguero superior
    box([0.1, 0.14, 4.7], rib, [s * 1.26, 1.25, -0.85])                              // larguero inferior
    for (const z of [1.2, 0.2, -0.8, -1.8, -2.8]) {                                  // costillas
      const h = topY(z) - 1.21
      box([0.07, h, 0.12], rib, [s * 1.285, 1.21 + h / 2, z])
    }
    box([0.4, 0.5, 0.03], black, [s * 0.95, 0.5, -3.3])                             // faldón
    box([0.2, 0.1, 0.03], tail, [s * 0.7, 0.95, -3.82])                             // stop
  }
  cyl(0.06, 0.1, amber, [0.95, 3.49, 2.85])                                          // baliza
}

function buildTire(td, rubber, rim, hub, selMat) {
  const hex = getHex(minCocada(td.mmE, td.mmI))
  const g = new THREE.Group()
  g.position.set(td.x, R, td.z)
  const side = Math.sign(td.x) * (td.inner ? -1 : 1)

  const ringMat = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.35, roughness: 0.4 })
  const halfMat = mm => { const c = getHex(mm); return new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.4 }) }
  const onX = (geo, m) => { const mesh = new THREE.Mesh(geo, m); mesh.rotation.z = Math.PI / 2; return mesh }
  const torusX = (r, t, m, x = 0) => { const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, t, 10, 56), m); mesh.rotation.y = Math.PI / 2; mesh.position.x = x; return mesh }

  const parts = [
    onX(new THREE.CylinderGeometry(R, R, W - 0.12, 48), rubber),               // banda
    onX(new THREE.CylinderGeometry(R - 0.06, R - 0.06, W, 48), rubber),        // flancos
    onX(new THREE.CylinderGeometry(0.3, 0.3, W + 0.01, 28), rim),              // aro
    onX(new THREE.CylinderGeometry(0.12, 0.12, W + 0.05, 16), hub),            // maza
    torusX(R - 0.06, 0.06, rubber, -(W / 2 - 0.06)),                           // hombros redondeados
    torusX(R - 0.06, 0.06, rubber, W / 2 - 0.06),
    // Banda: hombro exterior (E, hacia afuera del camión) e interior (I), cada uno con su estado
    torusX(R + 0.004, 0.018, halfMat(td.mmE), Math.sign(td.x) * 0.07),
    torusX(R + 0.004, 0.018, halfMat(td.mmI), -Math.sign(td.x) * 0.07),
    torusX(0.43, 0.016, ringMat, side * (W / 2 + 0.005)),                      // anillo de estado (mínimo) en flanco
  ]
  parts.forEach(p => { p.castShadow = p.receiveShadow = true; p.userData.tireLabel = td.label; g.add(p) })

  const selRing = torusX(R + 0.1, 0.025, selMat, side * (W / 2 + 0.02))
  selRing.visible = false
  g.add(selRing)
  return { group: g, parts, ringMat, selRing }
}

export default function Visor3D({ row, onRegistrar }) {
  const containerRef = useRef()
  const bodyMatsRef  = useRef([])
  const cameraRef    = useRef(null)
  const controlsRef  = useRef(null)
  const rafRef       = useRef(null)
  const selRef       = useRef(null)
  const goalRef      = useRef(null) // destino de cámara { pos, tgt } que se interpola en el loop

  const [selected, setSelected] = useState(null)
  const [tooltip,  setTooltip]  = useState(null)
  const [xray,     setXray]     = useState(true)
  const selectFnRef  = useRef(() => {})

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    setTooltip(null)
    selRef.current = null
    goalRef.current = null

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
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    renderer.setClearColor(0x0f172a)

    // --- scene / camera ---
    const scene  = new THREE.Scene()
    scene.fog = new THREE.Fog(0x0f172a, 18, 40)
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100)
    camera.position.set(7, 5, 9)
    cameraRef.current = camera

    // Reflejos del entorno para que el blanco y el metal tengan volumen
    const pmrem = new THREE.PMREMGenerator(renderer)
    const room  = new RoomEnvironment()
    const envTex = pmrem.fromScene(room, 0.04).texture
    disposeTree(room)
    scene.environment = envTex
    scene.environmentIntensity = 0.55

    // --- luces ---
    const key = new THREE.DirectionalLight(0xfff7ed, 2.6)
    key.position.set(6, 10, 6)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 })
    key.shadow.bias = -0.0005
    key.shadow.normalBias = 0.02
    scene.add(key)
    const fill = new THREE.DirectionalLight(0x93c5fd, 0.7)
    fill.position.set(-6, 4, -4)
    scene.add(fill)
    const rim = new THREE.DirectionalLight(0xffffff, 1.0)
    rim.position.set(0, 5, -9)
    scene.add(rim)
    scene.add(new THREE.HemisphereLight(0xcbd5e1, 0x0f172a, 0.5))

    // --- piso ---
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 1 }))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    scene.add(ground)
    const grid = new THREE.GridHelper(30, 30, 0x334155, 0x1e293b)
    grid.material.transparent = true
    grid.material.opacity = 0.5
    grid.position.y = 0.003
    scene.add(grid)

    // Sombra de contacto: textura radial oscura bajo el camión para que "pese" sobre el piso
    const sc = document.createElement('canvas')
    sc.width = sc.height = 128
    const sctx = sc.getContext('2d')
    const grad = sctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'rgba(0,0,0,0.75)')
    grad.addColorStop(0.6, 'rgba(0,0,0,0.35)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    sctx.fillStyle = grad
    sctx.fillRect(0, 0, 128, 128)
    const shadowTex = new THREE.CanvasTexture(sc)
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 8.6),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    )
    contact.rotation.x = -Math.PI / 2
    contact.position.set(0, 0.006, -0.1)
    scene.add(contact)

    // --- controls ---
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.maxPolarAngle = Math.PI / 2.1
    controls.minDistance   = 4
    controls.maxDistance   = 22
    controls.target.set(0, 1.2, -0.3)
    controls.addEventListener('start', () => { goalRef.current = null }) // el usuario toma el control
    controlsRef.current = controls

    // --- volquete ---
    const bodyMats = []
    buildTruck(scene, params => {
      const m = new THREE.MeshStandardMaterial(params)
      bodyMats.push(m)
      return m
    })
    bodyMatsRef.current = bodyMats

    // --- neumáticos ---
    const rubber = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92 })
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.25 })
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8, roughness: 0.35 })
    const selMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.8 })

    const tireMeshes = []
    const hitObjs    = []
    TIRES.forEach(td => {
      const mmMin = minCocada(row[td.keyE], row[td.keyI])
      const t = buildTire({ ...td, mmE: row[td.keyE], mmI: row[td.keyI] }, rubber, rimMat, hubMat, selMat)
      scene.add(t.group)
      hitObjs.push(...t.parts)
      tireMeshes.push({ td, ringMat: t.ringMat, selRing: t.selRing, mmMin })
    })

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
      hoveredLabel = hit ? hit.td.label : null
      if (hit) {
        const rect = container.getBoundingClientRect()
        setTooltip({ label: hit.td.label, desc: hit.td.desc, mmMin: hit.mmMin, x: e.clientX - rect.left, y: e.clientY - rect.top })
      } else setTooltip(null)
    }

    // focus: vuela la cámara al neumático desde su lado (chips/selector)
    const select = (label, focus = false) => {
      selRef.current = label
      tireMeshes.forEach(t => { t.selRing.visible = t.td.label === label })
      setSelected(label)
      const td = TIRES.find(t => t.label === label)
      if (focus && td) {
        const s = Math.sign(td.x)
        goalRef.current = {
          pos: new THREE.Vector3(td.x + s * 4.2, 2.4, td.z + 2.6),
          tgt: new THREE.Vector3(td.x * 0.6, R, td.z),
        }
      }
    }
    selectFnRef.current = select

    // Auto-selección: el neumático más crítico (menor cocada), o P1 si no hay mediciones
    const worst = tireMeshes.filter(t => t.mmMin != null).sort((a, b) => a.mmMin - b.mmMin)[0]
    select(worst ? worst.td.label : 'P1')

    const onClick = (e) => {
      const hit = getHit(e)
      const clicked = hit ? hit.td.label : null
      select(selRef.current === clicked ? null : clicked)
    }

    canvas.addEventListener('mousemove', onMouseMove)
    canvas.addEventListener('click', onClick)

    // --- animation loop ---
    let tick = 0
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      tick += 0.025
      tireMeshes.forEach(t => {
        const base = t.td.label === selRef.current ? 1.3 : t.td.label === hoveredLabel ? 0.9 : 0.35
        const pulse = cocadaStatus(t.mmMin) === 'retiro' ? (Math.sin(tick * 3) + 1) * 0.5 : 0
        t.ringMat.emissiveIntensity = base + pulse
      })
      const goal = goalRef.current
      if (goal) {
        camera.position.lerp(goal.pos, 0.08)
        controls.target.lerp(goal.tgt, 0.08)
        if (camera.position.distanceTo(goal.pos) < 0.02 && controls.target.distanceTo(goal.tgt) < 0.02) goalRef.current = null
      }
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
      disposeTree(scene)
      envTex.dispose()
      shadowTex.dispose()
      pmrem.dispose()
      renderer.dispose()
      if (container.contains(canvas)) container.removeChild(canvas)
      cameraRef.current   = null
      controlsRef.current = null
      bodyMatsRef.current = []
    }
  }, [row])

  useEffect(() => {
    bodyMatsRef.current.forEach(mat => {
      mat.transparent = xray
      mat.opacity     = xray ? 0.18 : 1.0
      mat.depthWrite  = !xray
      mat.needsUpdate = true
    })
  }, [xray, row]) // row: re-aplicar a los materiales nuevos tras reconstruir la escena

  const goTo = (pos, tgt) => {
    goalRef.current = { pos: new THREE.Vector3(...pos), tgt: new THREE.Vector3(...tgt) }
  }

  // Selección externa (chips / selector): enfoca la llanta; en internas activa Rayos X para verla
  const pick = (label) => {
    if (TIRES.find(t => t.label === label)?.inner) setXray(true)
    selectFnRef.current(label, true)
  }

  const AXLES = [
    { name: 'Dir',    tires: ['P1', 'P2'] },
    { name: 'Trac 1', tires: ['P3', 'P4', 'P5', 'P6'] },
    { name: 'Trac 2', tires: ['P7', 'P8', 'P9', 'P10'] },
  ]

  const PRESETS = [
    { label:'3D',        pos:[7, 5, 9],      tgt:[0, 1.2, -0.3] },
    { label:'Superior',  pos:[0, 13, -0.2],  tgt:[0, 0, -0.3] },
    { label:'Chofer',    pos:[10, 2.5, 0],   tgt:[0, 1.2, -0.3] },
    { label:'Copiloto',  pos:[-10, 2.5, 0],  tgt:[0, 1.2, -0.3] },
  ]

  const selData  = selected ? TIRES.find(t => t.label === selected) : null
  const selMmMin = selData  ? minCocada(row[selData.keyE], row[selData.keyI]) : null
  const selSt    = cocadaStatus(selMmMin)
  const nuevoSel = cocadaNueva(selected)
  const pctNuevo = mm => Math.max(0, Math.min(100, (mm / nuevoSel) * 100))
  // vida útil restante: 0% en el límite de retiro, 100% nuevo
  const vida = selMmMin != null ? Math.round(Math.max(0, Math.min(1, (selMmMin - NEU_PARAMS.retiro) / (nuevoSel - NEU_PARAMS.retiro))) * 100) : null
  const stCls    = { ok:'text-emerald-600', alerta:'text-amber-600', retiro:'text-red-600' }
  const stBg     = { ok:'bg-emerald-50 border-emerald-200', alerta:'bg-amber-50 border-amber-200', retiro:'bg-red-50 border-red-200' }

  return (
    <div className="flex flex-col gap-3">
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
        <select value={selected ?? ''} onChange={e => e.target.value ? pick(e.target.value) : selectFnRef.current(null)}
          aria-label="Seleccionar neumático"
          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
          <option value="">Seleccionar rueda…</option>
          {TIRES.map(t => <option key={t.label} value={t.label}>{t.label} · {t.desc}</option>)}
        </select>
        <div className="ml-auto text-xs text-slate-500">Arrastra · Scroll = zoom · Clic en llanta</div>
      </div>

      <div className="flex gap-3">
        <div
          ref={containerRef}
          className="flex-1 h-[480px] rounded-xl overflow-hidden relative"
          style={{ background: '#0f172a' }}
        >
          {tooltip && (
            <div
              className="pointer-events-none absolute z-10 min-w-[150px] rounded-xl border-l-4 border border-white/10 bg-slate-900/75 px-3 py-2 text-white shadow-2xl backdrop-blur-md whitespace-nowrap"
              style={{ left: tooltip.x + 16, top: Math.max(4, tooltip.y - 12), borderLeftColor: hexCss(getHex(tooltip.mmMin)) }}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-bold">{tooltip.label}</span>
                <span className="text-lg font-bold tabular-nums" style={{ color: hexCss(getHex(tooltip.mmMin)) }}>
                  {tooltip.mmMin != null ? `${tooltip.mmMin} mm` : '—'}
                </span>
              </div>
              <div className="text-[11px] text-slate-300">{tooltip.desc}</div>
              <div className="mt-0.5 text-[11px] font-semibold" style={{ color: hexCss(getHex(tooltip.mmMin)) }}>
                {tooltip.mmMin == null ? 'Sin medición' : cocadaStatus(tooltip.mmMin) === 'retiro' ? '⛔ Retiro' : cocadaStatus(tooltip.mmMin) === 'alerta' ? '⚠ Alerta' : '✓ Operativo'}
              </div>
            </div>
          )}
        </div>

        <div className="w-64 shrink-0 flex flex-col rounded-xl border border-slate-200/80 bg-white overflow-y-auto">
          {!selected ? (
            <div className="flex h-full items-center justify-center text-slate-500 text-sm px-4 text-center">
              Haz clic en un neumático para ver el detalle
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-4 p-4">
              {/* Cabecera */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-2xl font-bold tracking-tight text-slate-900">{selected}</div>
                  <div className="text-sm text-slate-500 truncate">{selData?.desc}</div>
                </div>
                <span className={`mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-bold ${stBg[selSt] ?? 'bg-slate-50 border-slate-200'} ${stCls[selSt] ?? 'text-slate-500'}`}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: hexCss(getHex(selMmMin)) }} />
                  {selSt === 'retiro' ? 'Retiro' : selSt === 'alerta' ? 'Alerta' : selSt === 'ok' ? 'Operativo' : 'Sin dato'}
                </span>
              </div>

              {/* Medidor de cocada */}
              <div>
                <div className="flex items-baseline justify-between">
                  <span className={`text-3xl font-bold tabular-nums ${stCls[selSt] ?? 'text-slate-500'}`}>
                    {selMmMin != null ? `${selMmMin} mm` : '—'}
                  </span>
                  {vida != null && <span className="text-xs font-semibold text-slate-500 tabular-nums">{vida}% vida</span>}
                </div>
                <div className="relative mt-2 h-2 rounded-full bg-slate-100">
                  {selMmMin != null && (
                    <div className="h-full rounded-full transition-all" style={{ width: `${pctNuevo(selMmMin)}%`, backgroundColor: hexCss(getHex(selMmMin)) }} />
                  )}
                  {/* marca del límite de retiro */}
                  <div className="absolute -top-1 h-4 w-0.5 bg-red-500" style={{ left: `${pctNuevo(NEU_PARAMS.retiro)}%` }} />
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-slate-500 tabular-nums">
                  <span className="text-red-600 font-semibold">Mín. {NEU_PARAMS.retiro} mm</span>
                  <span>Nuevo {nuevoSel} mm</span>
                </div>
              </div>

              {/* Grilla 2×2 */}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { lbl: 'Interior (I)', val: row[selData.keyI] != null ? `${row[selData.keyI]} mm` : '—', mm: row[selData.keyI] },
                  { lbl: 'Exterior (E)', val: row[selData.keyE] != null ? `${row[selData.keyE]} mm` : '—', mm: row[selData.keyE] },
                  { lbl: 'Horómetro',    val: row.horometro != null ? `${Number(row.horometro).toLocaleString('es-PE')} h` : '—' },
                  { lbl: 'Últ. inspección', val: row.fecha ? new Date(row.fecha + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—' },
                ].map(c => (
                  <div key={c.lbl} className="rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-2">
                    <div className="text-[11px] font-medium text-slate-500">{c.lbl}</div>
                    <div className={`text-sm font-bold tabular-nums ${'mm' in c ? (stCls[cocadaStatus(c.mm)] ?? 'text-slate-500') : 'text-slate-900'}`}>{c.val}</div>
                  </div>
                ))}
              </div>

              {/* Acciones */}
              {onRegistrar && (
                <button onClick={onRegistrar}
                  className="mt-auto w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-700 transition-colors cursor-pointer">
                  Registrar medición
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tira rápida de los 10 neumáticos por eje */}
      <div className="flex flex-wrap items-stretch gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2">
        {AXLES.map(ax => (
          <div key={ax.name} className="flex items-center gap-1.5">
            <span className="w-12 shrink-0 text-[11px] font-bold uppercase tracking-wide text-slate-500">{ax.name}</span>
            {ax.tires.map(lbl => {
              const td = TIRES.find(t => t.label === lbl)
              const mm = minCocada(row[td.keyE], row[td.keyI])
              const on = selected === lbl
              return (
                <button key={lbl} onClick={() => pick(lbl)} title={td.desc}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'}`}>
                  <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: hexCss(getHex(mm)) }} />
                  {lbl} · {mm != null ? `${mm}mm` : '—'}
                </button>
              )
            })}
          </div>
        ))}
      </div>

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
