import { useEffect, useId, useRef, useState } from 'react'
import { WavesHorizontal } from 'lucide-react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cx } from '../../lib/format'

const initialLevel = 0.1
const terrainHeight = (x: number, z: number) => (x + z) * .075 + Math.sin(x * .35) * .24
const buildings = [
  [-9.5, -7.5, 2.3, 2.5], [-4, -9, 2.9, 2.4], [-7, 2.5, 2.1, 2.3],
  [-1.5, -2, 2.6, 2.6], [4.5, 3.5, 3.1, 2.5], [9.5, 8.5, 2.5, 2.4], [2.5, -6.5, 2.2, 2.1],
]

export default function FloodCategoryPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const heading = useId()
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [auto, setAuto] = useState(!reduced)
  const [level, setLevel] = useState(initialLevel)
  const [reading, setReading] = useState(initialLevel)
  const [failed, setFailed] = useState(false)
  const frameSettings = useRef({ auto: auto && !reduced, reduced, level })
  const currentLevel = useRef(initialLevel)
  const invalidate = useRef<() => void>(() => {})

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      setReduced(media.matches)
      if (media.matches) { setAuto(false); setLevel(currentLevel.current) }
    }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    frameSettings.current = { auto: auto && !reduced, reduced, level }
    invalidate.current()
  }, [auto, reduced, level])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || failed) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
    } catch {
      setFailed(true)
      return
    }
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x536970)
    scene.fog = new THREE.FogExp2(0x536970, .019)
    const camera = new THREE.PerspectiveCamera(47, 1, .1, 150)
    camera.position.set(18, 13, 19)
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(0, .3, 0)
    controls.minDistance = 9
    controls.maxDistance = 42
    controls.maxPolarAngle = Math.PI * .48
    controls.update()

    scene.add(new THREE.HemisphereLight(0xc5dae4, 0x453e34, 1.65))
    const light = new THREE.DirectionalLight(0xf5e9d8, 1.9)
    light.position.set(14, 20, 10)
    scene.add(light)

    const terrain = new THREE.PlaneGeometry(38, 38, 32, 32)
    terrain.rotateX(-Math.PI / 2)
    const ground = terrain.attributes.position
    for (let i = 0; i < ground.count; i++) ground.setY(i, terrainHeight(ground.getX(i), ground.getZ(i)))
    terrain.computeVertexNormals()
    scene.add(new THREE.Mesh(terrain, new THREE.MeshStandardMaterial({ color: 0x52654d, roughness: .94 })))

    const walls = new THREE.MeshStandardMaterial({ color: 0xd2c9b4, roughness: .8 })
    const roofs = new THREE.MeshStandardMaterial({ color: 0x7e4a3b, roughness: .78 })
    const windows = new THREE.MeshStandardMaterial({ color: 0xffd990, emissive: 0x966119, emissiveIntensity: .38 })
    for (const [x, z, height, width] of buildings) {
      const house = new THREE.Group()
      const wall = new THREE.Mesh(new THREE.BoxGeometry(width, height, width), walls)
      wall.position.y = height / 2
      const roof = new THREE.Mesh(new THREE.ConeGeometry(width * .8, 1.15, 4), roofs)
      roof.position.y = height + .56
      roof.rotation.y = Math.PI / 4
      const window = new THREE.Mesh(new THREE.BoxGeometry(width * .36, .38, .05), windows)
      window.position.set(0, height * .68, width / 2 + .02)
      house.position.set(x, terrainHeight(x, z) - .12, z)
      house.add(wall, roof, window)
      scene.add(house)
    }

    const waterGeometry = new THREE.PlaneGeometry(38, 38, 30, 30)
    waterGeometry.rotateX(-Math.PI / 2)
    const waves = waterGeometry.attributes.position
    if (waves instanceof THREE.BufferAttribute) waves.setUsage(THREE.DynamicDrawUsage)
    const water = new THREE.Mesh(waterGeometry, new THREE.MeshStandardMaterial({ color: 0x426e75, roughness: .35, metalness: .08, transparent: true, opacity: .87 }))
    scene.add(water)

    const rainGeometry = new THREE.BufferGeometry()
    const drops = new Float32Array(480 * 3)
    for (let i = 0; i < drops.length; i += 3) {
      drops[i] = (Math.random() - .5) * 38
      drops[i + 1] = Math.random() * 20 - 2
      drops[i + 2] = (Math.random() - .5) * 38
    }
    const rainPositions = new THREE.BufferAttribute(drops, 3).setUsage(THREE.DynamicDrawUsage)
    rainGeometry.setAttribute('position', rainPositions)
    const rain = new THREE.Points(rainGeometry, new THREE.PointsMaterial({ color: 0xd5f0fb, transparent: true, opacity: .42, size: .065, depthWrite: false }))
    scene.add(rain)

    let frame = 0, previous = 0, elapsed = 0, lastReading = -Infinity
    let visible = typeof IntersectionObserver === 'undefined'
    let lost = false
    const schedule = () => {
      if (!frame && visible && !document.hidden && !lost) frame = requestAnimationFrame(paint)
    }
    function paint(now: number) {
      frame = 0
      if (!visible || document.hidden || lost) { previous = 0; return }
      const settings = frameSettings.current
      const dt = previous ? Math.min((now - previous) / 1000, .05) : 0
      previous = settings.auto ? now : 0
      if (settings.auto) elapsed += dt
      const surface = settings.auto ? initialLevel + Math.sin(elapsed * .54) * 1.2 : settings.level
      currentLevel.current = surface
      water.position.y = surface
      for (let i = 0; i < waves.count; i++) {
        const ripple = Math.sin(waves.getX(i) * .65 + elapsed * 2.4) * .064 + Math.cos(waves.getZ(i) * .65 + elapsed * 1.9) * .064
        waves.setY(i, settings.reduced ? 0 : ripple)
      }
      waves.needsUpdate = true
      waterGeometry.computeVertexNormals()
      rain.visible = !settings.reduced
      if (settings.auto) {
        for (let i = 0; i < drops.length; i += 3) {
          drops[i] -= dt * 2.4
          drops[i + 1] -= dt * 13
          if (drops[i + 1] < -2) { drops[i] = (Math.random() - .5) * 38; drops[i + 1] = 18 }
        }
        rainPositions.needsUpdate = true
      }
      renderer.render(scene, camera)
      if (!settings.auto || now - lastReading > 125) { lastReading = now; setReading(surface) }
      if (settings.auto) schedule()
    }

    const resize = () => {
      const { clientWidth, clientHeight } = canvas
      if (!clientWidth || !clientHeight || lost) return
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
      renderer.setSize(clientWidth, clientHeight, false)
      camera.aspect = clientWidth / clientHeight
      camera.updateProjectionMatrix()
      schedule()
    }
    const pauseOrResume = () => {
      if (!visible || document.hidden) { cancelAnimationFrame(frame); frame = 0; previous = 0 }
      else schedule()
    }
    const intersection = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      pauseOrResume()
    })
    const dimensions = new ResizeObserver(resize)
    const contextLost = () => { lost = true; cancelAnimationFrame(frame); setFailed(true) }
    invalidate.current = schedule
    controls.addEventListener('change', schedule)
    canvas.addEventListener('webglcontextlost', contextLost)
    document.addEventListener('visibilitychange', pauseOrResume)
    intersection?.observe(canvas)
    dimensions.observe(canvas)
    resize()

    return () => {
      invalidate.current = () => {}
      cancelAnimationFrame(frame)
      dimensions.disconnect()
      intersection?.disconnect()
      document.removeEventListener('visibilitychange', pauseOrResume)
      canvas.removeEventListener('webglcontextlost', contextLost)
      controls.removeEventListener('change', schedule)
      controls.dispose()
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          geometries.add(object.geometry)
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
        }
      })
      geometries.forEach(geometry => geometry.dispose())
      materials.forEach(material => material.dispose())
      renderer.dispose()
    }
  }, [failed])

  const shownLevel = auto && !reduced ? reading : level
  const severity = shownLevel < -.35 ? 'Low' : shownLevel < .55 ? 'Moderate' : 'High'
  return <section aria-labelledby={heading} className="overflow-hidden rounded-2xl border border-line-2 bg-surface-2">
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
      <h3 id={heading} className="flex items-center gap-2 text-sm font-semibold"><WavesHorizontal size={16} className="text-accent" /> Flooding preview</h3>
      <span className="text-xs text-ink-2">Illustration only · not a forecast</span>
    </div>
    {failed ? <p className="border-t border-line px-3 py-4 text-sm text-ink-2" role="status">3D preview unavailable. You can still create this incident.</p> : <>
      <canvas ref={canvasRef} aria-label="Illustration of floodwater rising around buildings on sloped terrain" role="img" className="block h-44 w-full bg-[#536970] sm:h-52" />
      <div className="grid gap-2 border-t border-line px-3 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-ink-2">Water level <strong className="ml-1 text-sm text-ink tabular-nums">{shownLevel >= 0 ? '+' : ''}{shownLevel.toFixed(2)} m</strong><span className={cx('ml-2 font-medium', severity === 'High' ? 'text-danger' : severity === 'Low' ? 'text-success' : 'text-ink')}>{severity}</span></p>
          <div role="group" aria-label="Flood preview mode" className="flex rounded-full border border-line-2 bg-surface p-0.5">
            <button type="button" aria-pressed={auto && !reduced} disabled={reduced} className={cx('rounded-full px-2.5 py-1.5 text-xs disabled:opacity-45', auto && !reduced ? 'bg-accent-soft font-semibold text-accent' : 'text-ink-2')} onClick={() => setAuto(true)}>Auto surge</button>
            <button type="button" aria-pressed={!auto || reduced} className={cx('rounded-full px-2.5 py-1.5 text-xs', !auto || reduced ? 'bg-accent-soft font-semibold text-accent' : 'text-ink-2')} onClick={() => { setLevel(currentLevel.current); setAuto(false) }}>Manual level</button>
          </div>
        </div>
        <input type="range" aria-label="Illustrative floodwater level" min={-1.1} max={1.4} step={.01} value={shownLevel} disabled={auto && !reduced} onChange={event => setLevel(Number(event.target.value))} className="w-full accent-accent disabled:opacity-45" />
        <p className="text-[11px] text-ink-2">Drag to orbit; scroll or pinch to zoom. {reduced ? 'Auto surge is off with Reduced Motion.' : 'Switch to Manual level to adjust the slider.'}</p>
      </div>
    </>}
  </section>
}
