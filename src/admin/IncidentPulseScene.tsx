import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Incident } from '../data/records'

const pulseType = (incident: Incident) => incident.priority === 'critical' ? 'critical'
  : incident.status === 'pending' || incident.status === 'review' ? 'review' : 'open'

const colors = { critical: 0xff5789, review: 0xf9c775, open: 0x7199ff }

export default function IncidentPulseScene({ reports, onSelect }: {
  reports: readonly Incident[]
  onSelect: (id: string) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    } catch {
      setUnavailable(true)
      return
    }

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-5, 5, 3.4, -3.4, 0.1, 50)
    camera.position.set(4, 9, 10)
    camera.lookAt(0, 0.2, 0)
    const grid = new THREE.GridHelper(7, 14, 0x526586, 0x303b56)
    const board = new THREE.Mesh(new THREE.BoxGeometry(7.1, 0.18, 7.1), new THREE.MeshBasicMaterial({ color: 0x1c2437 }))
    board.position.y = -0.1
    scene.add(grid, board)

    const lats = reports.map(report => report.lat)
    const lngs = reports.map(report => report.lng)
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2
    const centerLng = (Math.min(...lngs) + Math.max(...lngs)) / 2
    const longitudeScale = Math.max(0.01, Math.cos(centerLat * Math.PI / 180))
    const extent = Math.max(0.004, Math.max(...lats) - Math.min(...lats), (Math.max(...lngs) - Math.min(...lngs)) * longitudeScale)
    const pinGeometry = new THREE.SphereGeometry(0.15, 12, 8)
    const stemGeometry = new THREE.CylinderGeometry(0.022, 0.022, 0.48, 6)
    const ringGeometry = new THREE.RingGeometry(0.23, 0.27, 24)
    ringGeometry.rotateX(-Math.PI / 2)
    const pins: THREE.Mesh[] = []
    const pulses: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = []
    for (const report of reports) {
      const type = pulseType(report)
      const color = colors[type]
      const material = new THREE.MeshBasicMaterial({ color })
      const x = (report.lng - centerLng) * longitudeScale * 5.8 / extent
      const z = (centerLat - report.lat) * 5.8 / extent
      const pin = new THREE.Mesh(pinGeometry, material)
      pin.position.set(x, 0.49, z)
      pin.userData.id = report.id
      const stem = new THREE.Mesh(stemGeometry, material)
      stem.position.set(x, 0.24, z)
      scene.add(pin, stem)
      pins.push(pin)
      if (type !== 'open') {
        const ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }))
        ring.position.set(x, 0.016, z)
        scene.add(ring)
        if (type === 'critical') pulses.push(ring)
      }
    }
    const ray = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    const hit = (event: PointerEvent | MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1)
      ray.setFromCamera(pointer, camera)
      return ray.intersectObjects(pins, false)[0]?.object.userData.id as string | undefined
    }
    const move = (event: PointerEvent) => { canvas.style.cursor = hit(event) ? 'pointer' : '' }
    const click = (event: MouseEvent) => { const id = hit(event); if (id) onSelect(id) }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let visible = false
    let lost = false
    const paint = (time = 0) => {
      for (const ring of pulses) {
        const phase = motion.matches ? 0 : time % 1750 / 1750
        ring.scale.setScalar(1 + phase * 1.9)
        ring.material.opacity = 0.9 - phase * 0.85
      }
      renderer.render(scene, camera)
    }
    const tick = (time: number) => {
      paint(time)
      frame = requestAnimationFrame(tick)
    }
    const sync = () => {
      cancelAnimationFrame(frame)
      if (!visible || document.hidden || lost) return
      paint()
      if (pulses.length && !motion.matches) frame = requestAnimationFrame(tick)
    }
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = canvas
      if (!width || !height || lost) return
      const aspect = width / height
      const vertical = Math.max(3.8, 5.25 / aspect)
      camera.left = -vertical * aspect
      camera.right = vertical * aspect
      camera.top = vertical
      camera.bottom = -vertical
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
      renderer.setSize(width, height, false)
      sync()
    }
    const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
    const dimensions = new ResizeObserver(resize)
    const lose = () => { lost = true; cancelAnimationFrame(frame); setUnavailable(true) }
    resize()
    intersection.observe(canvas)
    dimensions.observe(canvas)
    document.addEventListener('visibilitychange', sync)
    motion.addEventListener('change', sync)
    canvas.addEventListener('webglcontextlost', lose)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('click', click)
    return () => {
      cancelAnimationFrame(frame)
      dimensions.disconnect()
      intersection.disconnect()
      document.removeEventListener('visibilitychange', sync)
      motion.removeEventListener('change', sync)
      canvas.removeEventListener('webglcontextlost', lose)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('click', click)
      const geometries = new Set<THREE.BufferGeometry>([ringGeometry])
      const materials = new Set<THREE.Material>()
      scene.traverse(object => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.LineSegments)) return
        geometries.add(object.geometry)
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
      })
      geometries.forEach(geometry => geometry.dispose())
      materials.forEach(material => material.dispose())
      renderer.dispose()
    }
  }, [reports, onSelect, unavailable])

  return unavailable ? <p role="status" className="grid h-full place-items-center px-4 text-center text-sm text-slate-300">3D map unavailable. Use the report list or open the monitoring map.</p>
    : <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />
}
