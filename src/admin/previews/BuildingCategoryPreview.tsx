import { useEffect, useId, useRef, useState } from 'react'
import { Building, RotateCcw } from 'lucide-react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Button } from '../../components/ui'

const sky = 0xa69280

function makeBuilding(scene: THREE.Scene, textures: THREE.Texture[]) {
  let seed = 1401
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const paintTexture = (size: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    draw(ctx)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    textures.push(texture)
    return texture
  }
  const concreteMap = paintTexture(384, ctx => {
    ctx.fillStyle = '#a19a90'; ctx.fillRect(0, 0, 384, 384)
    for (let i = 0; i < 6600; i++) {
      ctx.fillStyle = random() > .5 ? '#ffffff20' : '#29232125'
      ctx.fillRect(random() * 384, random() * 384, 2, 2)
    }
    ctx.strokeStyle = '#504642'
    for (let i = 0; i < 20; i++) {
      let x = random() * 384, y = random() * 384
      ctx.lineWidth = .7 + random() * 1.4
      ctx.beginPath(); ctx.moveTo(x, y)
      for (let j = 0; j < 7; j++) { x += (random() - .55) * 36; y += (random() - .35) * 42; ctx.lineTo(x, y) }
      ctx.stroke()
    }
  })
  const brickMap = paintTexture(192, ctx => {
    ctx.fillStyle = '#64574b'; ctx.fillRect(0, 0, 192, 192)
    for (let row = 0; row < 12; row++) for (let col = -1; col < 8; col++) {
      const r = Math.floor(110 + random() * 40)
      ctx.fillStyle = `rgb(${r},${Math.floor(r * .5)},${Math.floor(r * .4)})`
      ctx.fillRect(col * 28 + (row % 2) * 14 + 1, row * 16 + 1, 26, 14)
    }
  })
  const stripes = paintTexture(128, ctx => {
    ctx.fillStyle = '#dba322'; ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = '#262323'
    for (let x = -128; x < 128; x += 44) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 22, 0); ctx.lineTo(x + 150, 128); ctx.lineTo(x + 128, 128); ctx.closePath(); ctx.fill()
    }
  })
  const mat = (color: number, map?: THREE.Texture) => new THREE.MeshStandardMaterial({ color, map, roughness: .87 })
  const concrete = mat(concreteMap ? 0xffffff : 0x9d958b, concreteMap)
  const brick = mat(brickMap ? 0xffffff : 0x8e5341, brickMap)
  const steel = mat(0x453837), glass = mat(0x718c9a), inside = mat(0x5a5049)
  const street = mat(0x45474b), roadMark = mat(0xb98d42)
  const mesh = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const object = new THREE.Mesh(geometry, material)
    object.position.set(x, y, z); object.castShadow = true; object.receiveShadow = true; parent.add(object)
    return object
  }
  const box = (parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => mesh(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z)

  box(scene, street, 0, -.15, 7, 65, .24, 42)
  box(scene, concrete, 0, .07, -3.4, 65, .22, 18)
  box(scene, concrete, 0, .11, 5.5, 65, .25, .35)
  for (let x = -26; x <= 26; x += 4) box(scene, roadMark, x, -.02, 10.5, 2.1, .02, .11)

  const frame = new THREE.Group(); frame.position.z = -1.1; scene.add(frame)
  const jaggedSlab = (width: number, depth: number, damaged: boolean) => {
    const hw = width / 2, hd = depth / 2
    const shape = new THREE.Shape()
    shape.moveTo(-hw, -hd); shape.lineTo(hw, -hd); shape.lineTo(hw, hd)
    if (damaged) {
      shape.lineTo(hw * .2, hd)
      for (let i = 1; i < 9; i++) shape.lineTo(hw * .2 - hw * 1.2 * i / 9 + (random() - .5) * .36, hd - hd * .86 * i / 9 + (random() - .5) * .45)
      shape.lineTo(-hw, hd * .14)
    } else shape.lineTo(-hw, hd)
    shape.closePath()
    return new THREE.ExtrudeGeometry(shape, { depth: .27, bevelEnabled: false }).rotateX(Math.PI / 2)
  }
  box(frame, concrete, 0, .25, 0, 11.4, .3, 8.2)
  for (let floor = 0; floor < 4; floor++) {
    const low = .4 + floor * 2.75, high = low + 2.75
    const damaged = floor >= 1
    const slab = mesh(frame, jaggedSlab(11.2, 8, damaged), concrete, 0, high)
    if (floor >= 2) slab.rotation.z = floor === 3 ? -.045 : -.025
    box(frame, concrete, 0, low + 1.3, -3.85, 11.05, 2.6, .3)
    box(frame, concrete, 5.45, low + 1.3, 0, .3, 2.6, 7.7)
    box(frame, concrete, -5.45, low + 1.3, -1.85, .3, 2.6, 3.95)
    box(frame, brick, -5.45, low + 1.25, .23, .29, 2.42, .45)
    box(frame, inside, -1.15, low + 1, -1.2, .17, 2, 4.65)
    for (const x of [-5.3, -1.8, 1.7, 5.25]) for (const z of [-3.55, .1, 3.75]) {
      if (damaged && ((x < -4 && z > 0) || (floor > 1 && x < 0 && z > 3))) continue
      box(frame, concrete, x, low + 1.28, z, .44, 2.55, .44)
    }
    for (const x of [0, 3.5]) {
      if (x === 0 && floor === 3) continue
      box(frame, concrete, x, low + .35, 3.95, 2.95, .7, .27)
      box(frame, steel, x, low + 1.76, 3.99, 2.86, .08, .11)
      for (let pane = -1; pane <= 1; pane++) {
        if (random() > .5) {
          const shape = new THREE.Shape()
          shape.moveTo(-.37, 0); shape.lineTo(.37, 0); shape.lineTo(.19, .8 + random() * .39); shape.lineTo(-.37, .36); shape.closePath()
          mesh(frame, new THREE.ShapeGeometry(shape), glass, x + pane * .92, low + .76, 4.03)
        }
      }
    }
    if (damaged) for (let i = 0; i < 9; i++) {
      const x = -5.2 + i * .56, z = .68 + i * .35
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x, high - .18, z), new THREE.Vector3(x - .21, high - .28, z + .34), new THREE.Vector3(x - .48, high - .68 - random() * .32, z + .61)])
      mesh(frame, new THREE.TubeGeometry(curve, 5, .025, 5), steel)
    }
  }
  const hanging = new THREE.Group(); hanging.position.set(-3, 8.55, 1.85); frame.add(hanging)
  box(hanging, steel, 0, -1.32, 0, .16, 2.65, .28)
  for (const z of [-.14, .14]) box(hanging, steel, 0, -1.32, z, .36, 2.65, .075)
  hanging.rotation.set(.16, .24, -.22)

  for (const [x, height, tone] of [[-12, 10.8, 0x9a8c7c], [12, 12.5, 0x77818a]]) {
    box(scene, mat(tone), x, height / 2, -3, 9, height, 7.7)
    for (const dx of [-2.6, 0, 2.6]) for (let y = 1.9; y < height - 1; y += 2.75) box(scene, glass, x + dx, y, .89, 1.3, 1.48, .09)
  }
  for (let i = 0; i < 5; i++) {
    const slab = mesh(scene, jaggedSlab(2 + random() * 1.5, 1.2 + random(), true), concrete, -5 + random() * 4.4, .65 + random() * .85, 1.3 + random() * 4)
    slab.rotation.set(.25 + random() * .3, random() - .5, random() - .5)
  }
  const dummy = new THREE.Object3D()
  for (const [geometry, material, count] of [[new THREE.DodecahedronGeometry(.3, 0), concrete, 92], [new THREE.BoxGeometry(.3, .14, .17), brick, 62]] as const) {
    const rubble = new THREE.InstancedMesh(geometry, material, count)
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2, radius = Math.sqrt(random()) * 5.2
      dummy.position.set(-3.65 + Math.cos(angle) * radius, .22 + Math.max(0, 1 - radius / 4.4) * .9 + random() * .29, 3.5 + Math.sin(angle) * radius * .75)
      dummy.rotation.set(random() * 5, random() * 5, random() * 5); dummy.scale.setScalar(.65 + random() * .9); dummy.updateMatrix(); rubble.setMatrixAt(i, dummy.matrix)
    }
    rubble.castShadow = true; rubble.receiveShadow = true; scene.add(rubble)
  }

  const barrier = mat(stripes ? 0xffffff : 0xeab239, stripes)
  const beacon = new THREE.MeshStandardMaterial({ color: 0xffb234, emissive: 0xe97b18, emissiveIntensity: .5 })
  const orange = mat(0xe97025)
  for (const [x, z, yaw] of [[-7.5, 6.6, -.35], [-4.85, 7.6, -.1], [-2.1, 7.55, .15], [.8, 6.3, .18]]) {
    const group = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = yaw; scene.add(group)
    for (const lx of [-.85, .85]) { box(group, steel, lx, .53, 0, .08, 1.06, .12); box(group, steel, lx, .055, 0, .14, .11, .6) }
    for (const y of [.48, .84]) box(group, barrier, 0, y, .05, 2.15, .22, .09)
    mesh(group, new THREE.CylinderGeometry(.077, .077, .13, 10), beacon, -.82, 1.08)
  }
  for (const [x, z] of [[-8.4, 5.7], [-6.2, 7.8], [-3.5, 8.1], [-.7, 7.3], [2.3, 6.1]]) {
    box(scene, steel, x, .034, z, .44, .07, .44)
    mesh(scene, new THREE.ConeGeometry(.17, .63, 10), orange, x, .37, z)
  }

  const dustGeometry = new THREE.BufferGeometry()
  const start = new Float32Array(84 * 3)
  for (let i = 0; i < start.length; i += 3) { start[i] = -6.5 + random() * 6; start[i + 1] = random() * 7; start[i + 2] = .6 + random() * 5 }
  const points = new THREE.BufferAttribute(start.slice(), 3).setUsage(THREE.DynamicDrawUsage)
  dustGeometry.setAttribute('position', points)
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ color: 0xf0d9be, size: .09, transparent: true, opacity: .32, depthWrite: false }))
  scene.add(dust)
  const debris = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.095, 0), concrete, 12)
  debris.frustumCulled = false; scene.add(debris)
  return (t: number, animated: boolean) => {
    beacon.emissiveIntensity = animated ? .55 + Math.sin(t * 2.2) * .25 : .5
    hanging.rotation.x = .16 + (animated ? Math.sin(t * 1.35) * .055 : 0)
    hanging.rotation.z = -.22 + (animated ? Math.cos(t * 1.1) * .045 : 0)
    dust.visible = debris.visible = animated
    if (!animated) return
    for (let i = 0; i < points.count; i++) points.setXYZ(i, start[i * 3] + Math.sin(t * .7 + i) * .27, .7 + (start[i * 3 + 1] + t * (.28 + .09 * (i % 5))) % 7, start[i * 3 + 2])
    points.needsUpdate = true
    for (let i = 0; i < debris.count; i++) {
      const p = (t * (1.4 + i % 3 * .15) + i * .83) % 5
      dummy.position.set(-4.7 + i * .29 - p * .15, Math.max(.5, 8 + i % 3 * 1.2 - p ** 2 * 1.15), .9 + i % 4 * .27 + p * .48)
      dummy.rotation.set(p * 3, i, p * 2); dummy.scale.setScalar(p < 2.75 ? 1 : 0); dummy.updateMatrix(); debris.setMatrixAt(i, dummy.matrix)
    }
    debris.instanceMatrix.needsUpdate = true
  }
}

export default function BuildingCategoryPreview() {
  const label = useId()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const reset = useRef<() => void>(() => {})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || failed) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' }) }
    catch { setFailed(true); return }
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(sky); scene.fog = new THREE.FogExp2(sky, .019)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true
    const sun = new THREE.DirectionalLight(0xffdab0, 2.5)
    sun.position.set(-18, 19, 16); sun.castShadow = true; sun.shadow.mapSize.set(512, 512); sun.shadow.normalBias = .03
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 60 }); sun.shadow.camera.updateProjectionMatrix()
    scene.add(sun, new THREE.HemisphereLight(0xe1e8ee, 0x59483c, 1.58))
    const camera = new THREE.PerspectiveCamera(45, 1, .1, 130)
    camera.position.set(-15, 10.2, 19)
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(-.5, 4.6, .15); controls.minDistance = 7; controls.maxDistance = 44; controls.maxPolarAngle = Math.PI * .485
    controls.update(); controls.saveState(); reset.current = () => controls.reset()
    const textures: THREE.Texture[] = []
    const animateBuilding = makeBuilding(scene, textures)
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0, elapsed = 0, previous = 0, lost = false, visible = typeof IntersectionObserver === 'undefined'
    const schedule = () => { if (!frame && visible && !document.hidden && !lost) frame = requestAnimationFrame(paint) }
    function paint(now: number) {
      frame = 0
      if (!visible || document.hidden || lost) return
      if (previous && !motion.matches) elapsed += Math.min(.05, (now - previous) / 1000)
      previous = motion.matches ? 0 : now
      animateBuilding(elapsed, !motion.matches)
      renderer.render(scene, camera)
      if (!motion.matches) schedule()
    }
    const sync = () => { cancelAnimationFrame(frame); frame = 0; previous = 0; schedule() }
    const size = new ResizeObserver(resize)
    function resize() {
      const { clientWidth: width, clientHeight: height } = canvas!
      if (!width || !height || lost) return
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); renderer.setSize(width, height, false)
      camera.aspect = width / height; camera.updateProjectionMatrix(); schedule()
    }
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
    const contextLost = () => { lost = true; sync(); setFailed(true) }
    size.observe(canvas); observer?.observe(canvas); resize()
    canvas.addEventListener('webglcontextlost', contextLost); document.addEventListener('visibilitychange', sync); motion.addEventListener('change', sync); controls.addEventListener('change', schedule)
    return () => {
      reset.current = () => {}; cancelAnimationFrame(frame); size.disconnect(); observer?.disconnect()
      canvas.removeEventListener('webglcontextlost', contextLost); document.removeEventListener('visibilitychange', sync); motion.removeEventListener('change', sync); controls.removeEventListener('change', schedule); controls.dispose()
      const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>()
      scene.traverse(object => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return
        geometries.add(object.geometry)
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
        if (object instanceof THREE.InstancedMesh) object.dispose()
      })
      geometries.forEach(item => item.dispose()); materials.forEach(item => item.dispose()); textures.forEach(item => item.dispose()); sun.shadow.dispose(); renderer.dispose()
    }
  }, [failed])

  return <section aria-labelledby={label} className="overflow-hidden rounded-2xl border border-line-2 bg-surface-2">
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"><h3 id={label} className="flex items-center gap-2 text-sm font-semibold"><Building size={16} className="text-[#b46c4a]" /> Building damage preview</h3><span className="text-xs text-ink-2">Illustration only</span></div>
    {failed ? <p role="status" className="border-t border-line px-3 py-4 text-sm text-ink-2">3D preview unavailable. You can still select Building Damage.</p> : <>
      <canvas ref={canvasRef} role="img" aria-label="Illustration of a damaged building with exposed floors, rubble, and safety barricades" className="block h-48 w-full bg-[#a69280] sm:h-60" />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3"><p className="text-xs text-ink-2">Drag to orbit; scroll or pinch to zoom.</p><Button type="button" size="sm" variant="secondary" icon={RotateCcw} onClick={() => reset.current()}>Reset view</Button></div>
    </>}
  </section>
}
