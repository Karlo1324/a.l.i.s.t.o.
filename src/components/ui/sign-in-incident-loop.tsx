import { useEffect, useRef } from 'react'
import * as THREE from 'three'

export default function IncidentLoop({ dark, onReady }: { dark: boolean; onReady: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const applyTheme = useRef<((dark: boolean) => void) | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    } catch {
      onReady()
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-13, 13, 13, -13, 0.1, 120)
    const map = new THREE.Group()
    map.position.y = 2
    scene.add(map)
    const ambient = new THREE.HemisphereLight(0xb2e0ff, 0x142555, 2.2)
    scene.add(ambient)
    const sunlight = new THREE.DirectionalLight(0xd0edff, 2.5)
    sunlight.position.set(-5, 12, 8)
    scene.add(sunlight)

    const district = new THREE.Mesh(new THREE.BoxGeometry(17, .35, 17), new THREE.MeshStandardMaterial({ color: 0x132b4d }))
    district.position.y = -.23
    map.add(district)
    const grid = new THREE.GridHelper(16, 8, 0x457ba8, 0x254667)
    map.add(grid)

    const block = new THREE.BoxGeometry(1, 1, 1)
    const buildings = [0x244369, 0x385987, 0x416a93].map(color => new THREE.MeshStandardMaterial({ color, roughness: .72 }))
    for (let x = -6; x <= 6; x += 2) {
      for (let z = -6; z <= 6; z += 2) {
        if (x === 0 || z === 0) continue
        const seed = ((x + 9) * (z + 11)) % 9
        const height = .55 + seed * .29
        const building = new THREE.Mesh(block, buildings[seed % buildings.length])
        building.scale.set(1.12, height, 1.22)
        building.position.set(x, height / 2, z)
        map.add(building)
      }
    }

    const route = new THREE.CurvePath<THREE.Vector3>()
    const stops = [[-7, 0], [0, 0], [0, -5]].map(([x, z]) => new THREE.Vector3(x, .14, z))
    for (let i = 1; i < stops.length; i++) route.add(new THREE.LineCurve3(stops[i - 1], stops[i]))
    const routeMaterial = new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    for (let i = 1; i < stops.length; i++) {
      const segment = new THREE.LineCurve3(stops[i - 1], stops[i])
      map.add(new THREE.Mesh(new THREE.TubeGeometry(segment, 1, .065, 8), routeMaterial))
    }

    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(.49), new THREE.MeshBasicMaterial({ color: 0xfb833e }))
    marker.position.copy(stops[2]).setY(1.25)
    const pulseMaterial = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    const pulse = new THREE.Mesh(new THREE.RingGeometry(.78, .85, 48), pulseMaterial)
    pulse.rotation.x = -Math.PI / 2
    pulse.position.copy(stops[2]).setY(.055)
    const responseMaterial = new THREE.MeshBasicMaterial({ color: 0xbaedff, transparent: true, depthWrite: false })
    const response = new THREE.Mesh(new THREE.SphereGeometry(.25, 16, 12), responseMaterial)
    map.add(marker, pulse, response)

    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const started = performance.now()
    let frame = 0
    let visible = false
    let drawable = false
    let firstFrame = true

    function render(progress: number) {
      const angle = progress * 2 * Math.PI
      camera.position.set(16 + Math.sin(angle) * 1.7, 17, 19)
      camera.lookAt(0, 0, 0)
      marker.rotation.y = angle
      marker.position.y = 1.25 + Math.sin(angle) * .3
      pulse.scale.setScalar(.65 + progress * 2.9)
      pulseMaterial.opacity = Math.sin(progress * Math.PI) * .85
      response.position.copy(route.getPoint(progress)).setY(.4)
      responseMaterial.opacity = Math.min(1, progress * 14, (1 - progress) * 14)
      renderer.render(scene, camera)
      if (firstFrame) {
        firstFrame = false
        onReady()
      }
    }

    function tick(now: number) {
      render(((now - started) % 5000) / 5000)
      frame = requestAnimationFrame(tick)
    }

    function update() {
      cancelAnimationFrame(frame)
      if (!drawable || !visible) return
      if (preference.matches) render(.5)
      else frame = requestAnimationFrame(tick)
    }

    const resize = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = host
      drawable = width > 0 && height > 0
      if (drawable) {
        const halfHeight = Math.max(13, 13 * height / width)
        camera.left = -halfHeight * width / height
        camera.right = -camera.left
        camera.top = halfHeight
        camera.bottom = -halfHeight
        camera.updateProjectionMatrix()
        renderer.setSize(width, height)
      }
      update()
    })
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    resize.observe(host)
    intersection.observe(host)
    preference.addEventListener('change', update)

    applyTheme.current = isDark => {
      district.material.color.setHex(isDark ? 0x132b4d : 0x9cb5ce)
      const colors = isDark ? [0x244369, 0x385987, 0x416a93] : [0x527ca6, 0x7795b2, 0xa1b7d1]
      buildings.forEach((material, i) => material.color.setHex(colors[i]))
      ambient.groundColor.setHex(isDark ? 0x142555 : 0x798ba0)
      sunlight.intensity = isDark ? 2.5 : 1.65
      routeMaterial.color.setHex(isDark ? 0x38bdf8 : 0x075ab8)
      responseMaterial.color.setHex(isDark ? 0xbaedff : 0x132e65)
      marker.material.color.setHex(isDark ? 0xfb833e : 0xc64612)
      pulseMaterial.color.copy(marker.material.color)
      if (visible && drawable && preference.matches) render(.5)
    }

    return () => {
      applyTheme.current = null
      cancelAnimationFrame(frame)
      resize.disconnect()
      intersection.disconnect()
      preference.removeEventListener('change', update)
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
          geometries.add(object.geometry)
          for (const material of [object.material].flat()) materials.add(material)
        }
      })
      geometries.forEach(geometry => geometry.dispose())
      materials.forEach(material => material.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [onReady])

  useEffect(() => { applyTheme.current?.(dark) }, [dark])

  return <div ref={hostRef} className="h-full w-full" />
}
