import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Pause, Play } from 'lucide-react'
import { useStore } from '../store'

export default function CommunityNetwork() {
  const { dark } = useStore()
  const host = useRef<HTMLDivElement>(null)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const pausedRef = useRef(paused)
  const redraw = useRef<(() => void) | null>(null)
  useEffect(() => {
    pausedRef.current = paused
    redraw.current?.()
  }, [paused])
  useEffect(() => {
    const element = host.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' }) }
    catch { return } // The CSS street grid remains visible without WebGL.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    element.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(36, 1, .1, 100)
    camera.position.set(0, 9, 12)
    camera.lookAt(0, 0, 0)
    const district = new THREE.Group()
    scene.add(district)
    const palette = getComputedStyle(element)
    const routeColor = palette.getPropertyValue('--accent').trim()
    const incidentColor = palette.getPropertyValue('--danger').trim()
    const districtColor = palette.getPropertyValue('--ink-2').trim()
    const routeMaterial = new THREE.MeshBasicMaterial({ color: routeColor })
    const incidentMaterial = new THREE.MeshBasicMaterial({ color: incidentColor })
    const building = new THREE.MeshBasicMaterial({ color: districtColor, transparent: true, opacity: .12 })
    const grid = new THREE.GridHelper(24, 36, districtColor, districtColor)
    const gridMaterial = grid.material as THREE.Material
    gridMaterial.transparent = true
    gridMaterial.opacity = .12
    district.add(grid)
    const box = new THREE.BoxGeometry(1, 1, 1)
    const blocks = new THREE.InstancedMesh(box, building, 8 * 4)
    const block = new THREE.Object3D()
    let index = 0
    district.add(blocks)
    for (let x = -7; x <= 7; x += 2) {
      for (let z = -4; z <= 4; z += 2) {
        if (Math.abs(z) < 1) continue

        const height = .12 + ((x * x + z * z) % 5) * .09
        block.scale.set(.7, height, .8)
        block.position.set(x + .3, height / 2, z)
        block.updateMatrix()
        blocks.setMatrixAt(index++, block.matrix)
      }
    }
    const points = [new THREE.Vector3(-4, .15, 0), new THREE.Vector3(0, .15, 0), new THREE.Vector3(4, .15, 0)]
    const dotGeometry = new THREE.SphereGeometry(.12, 16, 12)
    const ringGeometry = new THREE.RingGeometry(.27, .3, 48)
    const rings: THREE.Mesh[] = []
    points.forEach((position, i) => {
      const dot = new THREE.Mesh(dotGeometry, i === 0 ? incidentMaterial : routeMaterial)
      dot.position.copy(position)
      district.add(dot)
      const ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({ color: i === 0 ? incidentColor : routeColor, transparent: true, opacity: .6, side: THREE.DoubleSide }))
      ring.rotation.x = -Math.PI / 2
      ring.position.copy(position)
      district.add(ring)
      rings.push(ring)
    })
    const paths = points.slice(0, -1).map((start, i) => {
      const end = points[i + 1]
      const middle = start.clone().lerp(end, .5)
      middle.y = 1.8
      const curve = new THREE.QuadraticBezierCurve3(start, middle, end)
      district.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(64)), new THREE.LineBasicMaterial({ color: routeColor, transparent: true, opacity: .6 })))
      const signal = new THREE.Mesh(new THREE.SphereGeometry(.065, 12, 8), routeMaterial)
      district.add(signal)
      return { curve, signal }
    })
    const resize = () => {
      const { width, height } = element.getBoundingClientRect()
      if (!width || !height) return
      renderer.setSize(width, height)
      camera.aspect = width / height
      camera.position.set(0, width < 600 ? 13 : 9, width < 600 ? 18 : 12)
      camera.lookAt(0, 0, 0)
      camera.updateProjectionMatrix()
      redraw.current?.()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    let visible = false, frame = 0, last = 0, elapsed = 0
    function schedule() {
      if (visible && !document.hidden && !frame) frame = requestAnimationFrame(render)
    }
    redraw.current = schedule
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      last = 0
      schedule()
    })
    document.addEventListener('visibilitychange', schedule)
    intersection.observe(element)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMotionChange = () => { if (reduceMotion.matches) setPaused(true) }
    reduceMotion.addEventListener('change', onMotionChange)
    const render = (now: number) => {
      frame = 0
      if (!visible || document.hidden) return
      if (last && !pausedRef.current) elapsed += Math.min((now - last) / 1000, .05)
      last = pausedRef.current ? 0 : now
      paths.forEach(({ curve, signal }, i) => curve.getPoint((elapsed / 5 + i * .5) % 1, signal.position))
      rings.forEach((ring, i) => {
        const progress = (elapsed / 3 + i / 3) % 1
        ring.scale.setScalar(1 + progress * 2.5)
        ;(ring.material as THREE.MeshBasicMaterial).opacity = .6 * (1 - progress)
      })
      renderer.render(scene, camera)
      if (!pausedRef.current) schedule()
    }
    return () => {
      redraw.current = null
      document.removeEventListener('visibilitychange', schedule)
      blocks.dispose()
      cancelAnimationFrame(frame)
      observer.disconnect()
      intersection.disconnect()
      reduceMotion.removeEventListener('change', onMotionChange)
      const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>()
      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments) {
          geometries.add(object.geometry)
          const list = Array.isArray(object.material) ? object.material : [object.material]
          list.forEach(material => materials.add(material))
        }
      })
      geometries.forEach(geometry => geometry.dispose())
      materials.forEach(material => material.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [dark])
  return <section className="community-network landing-width" aria-label="Illustration of reports connecting residents, officials, and responders">
    <div className="community-network-heading"><div><p className="landing-eyebrow">CONNECTED BY COMMUNITY</p><h2>One report. A coordinated response.</h2></div><button onClick={() => setPaused(value => !value)} aria-label={paused ? 'Play network animation' : 'Pause network animation'}>{paused ? <Play size={15}/> : <Pause size={15}/>}</button></div>
    <div className="community-network-canvas" ref={host} aria-hidden="true"/>
    <div className="community-network-labels"><span><small>01 / RESIDENT</small>Report the incident</span><span><small>02 / OFFICIAL</small>Verify & assign</span><span><small>03 / RESPONDER</small>Respond & update</span></div>
    <p className="community-network-caption">An illustration of the ALISTO workflow · not live incident data</p>
  </section>
}
