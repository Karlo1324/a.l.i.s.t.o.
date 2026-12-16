import { useEffect, useId, useRef, useState } from 'react'
import { Construction, RotateCcw } from 'lucide-react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Button } from '../../components/ui'

const sky = 0x788894
const pit = { x: 1.25, z: .1, radius: 3.35 }
const potholes = [[-2.6, 3.1, 1.2], [-3.2, -2.9, 1.1], [-1.9, -5.4, .9], [2.8, -4.5, 1.25], [3.1, 4.6, 1.1]]
const pitDistance = (x: number, z: number) => {
  const dx = (x - pit.x) * .93, dz = z - pit.z
  return Math.hypot(dx, dz) / (1 + Math.sin(Math.atan2(dz, dx) * 5) * .09)
}

function buildRoad(scene: THREE.Scene, textures: THREE.Texture[]) {
  let seed = 5731
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const texture = (width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    draw(ctx)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    textures.push(map)
    return map
  }
  const asphalt = texture(512, 1024, ctx => {
    ctx.fillStyle = '#32363b'; ctx.fillRect(0, 0, 512, 1024)
    for (let i = 0; i < 14000; i++) {
      const light = 38 + Math.floor(random() * 35)
      ctx.fillStyle = `rgb(${light},${light + 2},${light + 5})`
      ctx.fillRect(random() * 512, random() * 1024, 2, 2)
    }
    ctx.fillStyle = '#c7c9c6'; ctx.fillRect(19, 0, 5, 1024); ctx.fillRect(488, 0, 5, 1024)
    ctx.fillStyle = '#ddae45'
    for (let y = 8; y < 1024; y += 76) { ctx.fillRect(249, y, 5, 46); ctx.fillRect(258, y, 5, 46) }
    ctx.strokeStyle = '#191b1d'; ctx.lineCap = 'round'
    for (let i = 0; i < 58; i++) {
      let x = 42 + random() * 428, y = random() * 1024
      ctx.lineWidth = 1 + random() * 2
      ctx.beginPath(); ctx.moveTo(x, y)
      for (let j = 0; j < 7; j++) { x += (random() - .5) * 42; y += (random() - .48) * 48; ctx.lineTo(x, y) }
      ctx.stroke()
    }
  })
  const stripes = texture(128, 32, ctx => {
    ctx.fillStyle = '#e4762b'; ctx.fillRect(0, 0, 128, 32)
    ctx.fillStyle = '#f3eee0'
    for (let x = -32; x < 128; x += 34) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 15, 0); ctx.lineTo(x + 36, 32); ctx.lineTo(x + 21, 32); ctx.closePath(); ctx.fill()
    }
  })
  const flat = (width: number, length: number, xParts = 1, zParts = 1) => new THREE.PlaneGeometry(width, length, xParts, zParts).rotateX(-Math.PI / 2)
  const mesh = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const object = new THREE.Mesh(geometry, material)
    object.position.set(x, y, z); object.castShadow = true; object.receiveShadow = true
    parent.add(object)
    return object
  }
  const soil = new THREE.MeshStandardMaterial({ color: 0x5a4232, roughness: 1 })
  mesh(scene, flat(54, 50), soil, 0, -1.65)
  const grass = new THREE.MeshStandardMaterial({ color: 0x526549, roughness: .98 })
  mesh(scene, flat(21, 46), grass, -16.4, -.08)
  mesh(scene, flat(21, 46), grass, 16.4, -.08)
  const road = flat(11.8, 40, 48, 112)
  const positions = road.attributes.position
  const roadHeight = (x: number, z: number) => {
    let y = .035 * (1 - (x / 5.9) ** 2) + Math.sin(x * 2 - z * 1.6) * .016
    for (const [px, pz, radius] of potholes) {
      const d = Math.hypot(x - px, z - pz) / radius
      if (d < 1) y -= .29 * Math.cos(d * Math.PI / 2) ** 2
    }
    const d = pitDistance(x, z) / pit.radius
    if (d < 1) y -= .75 * (1 - d) ** .95
    return y
  }
  for (let i = 0; i < positions.count; i++) positions.setY(i, roadHeight(positions.getX(i), positions.getZ(i)))
  const index = road.getIndex()
  if (index) {
    const kept = []
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
      const x = (positions.getX(a) + positions.getX(b) + positions.getX(c)) / 3
      const z = (positions.getZ(a) + positions.getZ(b) + positions.getZ(c)) / 3
      if (pitDistance(x, z) > 2.22) kept.push(a, b, c)
    }
    road.setIndex(kept)
  }
  road.computeVertexNormals()
  const pavement = new THREE.MeshStandardMaterial({ color: asphalt ? 0xffffff : 0x34373b, map: asphalt, roughness: .9 })
  mesh(scene, road, pavement)

  const cavity = flat(6.6, 6.6, 24, 24)
  const basin = cavity.attributes.position
  for (let i = 0; i < basin.count; i++) {
    const x = basin.getX(i) + pit.x, z = basin.getZ(i) + pit.z
    const depth = Math.max(0, 1 - (pitDistance(x, z) / 2.43) ** 2)
    basin.setY(i, roadHeight(x, z) - .08 - depth * .59 + (random() - .5) * .07)
  }
  cavity.computeVertexNormals()
  mesh(scene, cavity, soil, pit.x, 0, pit.z)

  const curb = new THREE.MeshStandardMaterial({ color: 0xa7abb0, roughness: .85 })
  mesh(scene, new THREE.BoxGeometry(.42, .23, 40), curb, -6.05, .05)
  for (const z of [-11.4, 11.4]) mesh(scene, new THREE.BoxGeometry(.42, .23, 17.2), curb, 6.05, .05, z)
  for (const z of [-2, -.7, .6, 2]) {
    const block = mesh(scene, new THREE.BoxGeometry(.44, .22, 1.08), curb, 5.85 + random() * .3, .025, z)
    block.rotation.set((random() - .5) * .45, (random() - .5) * .6, -.22)
  }
  const rubble = new THREE.MeshStandardMaterial({ color: 0x2b2928, roughness: .95 })
  for (let i = 0; i < 15; i++) {
    const angle = random() * Math.PI * 2, radius = .5 + random() * 2.18
    const x = pit.x + Math.cos(angle) * radius, z = pit.z + Math.sin(angle) * radius
    const piece = mesh(scene, new THREE.BoxGeometry(.38 + random() * 1.15, .15, .32 + random() * .7), rubble, x, roadHeight(x, z) - (radius < 2.15 ? .31 : -.04), z)
    piece.rotation.set((random() - .5) * .8, random() * Math.PI, (random() - .5) * .75)
  }

  const orange = new THREE.MeshStandardMaterial({ color: 0xee661d, roughness: .5 })
  const base = new THREE.MeshStandardMaterial({ color: 0x242b32, roughness: .86 })
  const reflector = new THREE.MeshStandardMaterial({ color: 0xfff4d9, roughness: .36 })
  for (const [x, z] of [[-2.6, 4.1], [-3.4, 2.2], [-3.6, 0], [-3.3, -2.2], [-2.3, -4.1], [4.3, 3.6], [4.8, 1.4], [4.6, -1.6], [4.1, -3.8]]) {
    const group = new THREE.Group(); group.position.set(x, roadHeight(x, z), z); scene.add(group)
    mesh(group, new THREE.BoxGeometry(.47, .07, .47), base, 0, .035)
    mesh(group, new THREE.ConeGeometry(.19, .71, 12), orange, 0, .39)
    mesh(group, new THREE.CylinderGeometry(.083, .124, .16, 12), reflector, 0, .43)
  }
  const board = new THREE.MeshStandardMaterial({ color: stripes ? 0xffffff : 0xf67d33, map: stripes, roughness: .55 })
  const beacon = new THREE.MeshStandardMaterial({ color: 0xffaa36, emissive: 0xff8c12, emissiveIntensity: .55 })
  for (const [x, z, yaw] of [[-.5, 4.5, .14], [2.4, 4.35, -.16], [1.1, -4.75, .06]]) {
    const barrier = new THREE.Group(); barrier.position.set(x, roadHeight(x, z), z); barrier.rotation.y = yaw; scene.add(barrier)
    for (const side of [-.8, .8]) for (const depth of [-.17, .17]) {
      mesh(barrier, new THREE.BoxGeometry(.07, 1.13, .08), curb, side, .52, depth).rotation.x = -depth
    }
    for (const height of [.49, .86]) mesh(barrier, new THREE.BoxGeometry(2.05, .23, .085), board, 0, height)
    mesh(barrier, new THREE.CylinderGeometry(.075, .075, .14, 12), beacon, -.79, 1.13)
  }
  const dustGeometry = new THREE.BufferGeometry()
  const rest = new Float32Array(90 * 3)
  for (let i = 0; i < rest.length; i += 3) {
    rest[i] = (random() - .5) * 16
    rest[i + 1] = .25 + random() * 3.5
    rest[i + 2] = (random() - .5) * 18
  }
  const dustPositions = new THREE.BufferAttribute(rest.slice(), 3).setUsage(THREE.DynamicDrawUsage)
  dustGeometry.setAttribute('position', dustPositions)
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ color: 0xe5decf, size: .046, transparent: true, opacity: .25, depthWrite: false }))
  scene.add(dust)
  return { beacon, dust, dustPositions, rest }
}

export default function RoadCategoryPreview() {
  const [failed, setFailed] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const reset = useRef<() => void>(() => {})
  const label = useId()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || failed) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' }) }
    catch { setFailed(true); return }
    renderer.shadowMap.enabled = true
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(sky)
    scene.fog = new THREE.FogExp2(sky, .022)
    const camera = new THREE.PerspectiveCamera(43, 1, .1, 120)
    camera.position.set(12, 11, 14)
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(.5, -.12, 0)
    controls.minDistance = 7; controls.maxDistance = 39; controls.maxPolarAngle = Math.PI * .48
    controls.update(); controls.saveState()
    reset.current = () => controls.reset()

    const sun = new THREE.DirectionalLight(0xfff3d9, 2.25)
    sun.position.set(15, 19, 13); sun.castShadow = true
    sun.shadow.mapSize.set(512, 512)
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 52 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = .025
    scene.add(new THREE.HemisphereLight(0xe2efff, 0x55493e, 1.65), sun)
    const textures: THREE.Texture[] = []
    const { beacon, dust, dustPositions, rest } = buildRoad(scene, textures)

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0, visible = typeof IntersectionObserver === 'undefined', lost = false
    const schedule = () => { if (!frame && visible && !document.hidden && !lost) frame = requestAnimationFrame(paint) }
    function paint(time: number) {
      frame = 0
      if (!visible || document.hidden || lost) return
      beacon.emissiveIntensity = motion.matches ? .55 : .62 + .32 * Math.sin(time / 750)
      dust.visible = !motion.matches
      if (dust.visible) {
        for (let i = 0; i < dustPositions.count; i++) {
          dustPositions.setX(i, rest[i * 3] + Math.sin(time / 2050 + i) * .23)
          dustPositions.setY(i, rest[i * 3 + 1] + Math.cos(time / 2430 + i) * .14)
        }
        dustPositions.needsUpdate = true
      }
      renderer.render(scene, camera)
      if (!motion.matches) schedule()
    }
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = canvas
      if (!width || !height || lost) return
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); renderer.setSize(width, height, false)
      camera.aspect = width / height; camera.updateProjectionMatrix(); schedule()
    }
    const sync = () => { cancelAnimationFrame(frame); frame = 0; schedule() }
    const contextLost = () => { lost = true; sync(); setFailed(true) }
    const inView = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
    const size = new ResizeObserver(resize)
    size.observe(canvas); inView?.observe(canvas)
    controls.addEventListener('change', schedule)
    canvas.addEventListener('webglcontextlost', contextLost)
    document.addEventListener('visibilitychange', sync)
    motion.addEventListener('change', sync)
    resize()
    return () => {
      reset.current = () => {}
      cancelAnimationFrame(frame); size.disconnect(); inView?.disconnect()
      controls.removeEventListener('change', schedule); controls.dispose()
      canvas.removeEventListener('webglcontextlost', contextLost)
      document.removeEventListener('visibilitychange', sync); motion.removeEventListener('change', sync)
      const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>()
      scene.traverse(object => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return
        geometries.add(object.geometry)
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
      })
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose())
      textures.forEach(map => map.dispose()); sun.shadow.dispose(); renderer.dispose()
    }
  }, [failed])

  return <section aria-labelledby={label} className="overflow-hidden rounded-2xl border border-line-2 bg-surface-2">
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"><h3 id={label} className="flex items-center gap-2 text-sm font-semibold"><Construction size={16} className="text-[#d0793b]" /> Road damage preview</h3><span className="text-xs text-ink-2">Illustration only</span></div>
    {failed ? <p className="border-t border-line px-3 py-4 text-sm text-ink-2" role="status">3D preview unavailable. You can still select Road Damage.</p> : <>
      <canvas ref={canvasRef} role="img" aria-label="Cracked roadway with potholes, a collapsed section, and orange safety barricades" className="block h-44 w-full bg-[#788894] sm:h-56" />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3"><p className="text-xs text-ink-2">Drag to orbit; scroll or pinch to zoom.</p><Button type="button" size="sm" variant="secondary" icon={RotateCcw} onClick={() => reset.current()}>Reset view</Button></div>
    </>}
  </section>
}
