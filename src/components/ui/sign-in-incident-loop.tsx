import { useEffect, useRef } from 'react'
import * as THREE from 'three'

export default function IncidentLoop({ dark, onReady }: { dark: boolean; onReady: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const applyTheme = useRef<((dark: boolean) => void) | null>(null)
  const darkRef = useRef(dark)
  darkRef.current = dark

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
    map.position.y = 1
    scene.add(map)
    const ambient = new THREE.HemisphereLight(0xffffff, 0x303030, 1.8)
    scene.add(ambient)
    const sunlight = new THREE.DirectionalLight(0xffffff, 2.2)
    sunlight.position.set(-8, 16, 5)
    scene.add(sunlight)

    // An imaginary coastline, kept deterministic so the illustration never suggests real locations.
    function heightAt(x: number, z: number) {
      const coast = x + 1.2 + Math.sin(z * .38) * 1.3 + Math.sin(z * .8) * .35
      const land = THREE.MathUtils.smoothstep(coast, -1.2, 1.6)
      const hills = 1.1 + .65 * Math.sin(x * .45) * Math.cos(z * .42)
        + .32 * Math.sin(x * .9 + z * .7) + .18 * Math.cos(z * 1.5 - x * .6)
      return -.22 + land * Math.max(.25, hills)
    }

    const terrainGeometry = new THREE.PlaneGeometry(24, 24, 100, 100)
    terrainGeometry.rotateX(-Math.PI / 2)
    const positions = terrainGeometry.attributes.position
    for (let i = 0; i < positions.count; i++) {
      positions.setY(i, heightAt(positions.getX(i), positions.getZ(i)))
    }
    terrainGeometry.computeVertexNormals()
    const terrainMaterial = new THREE.MeshStandardMaterial({ color: 0x292929, roughness: 1, flatShading: true })
    map.add(new THREE.Mesh(terrainGeometry, terrainMaterial))

    const seaMaterial = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: .85, metalness: .15 })
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), seaMaterial)
    sea.rotation.x = -Math.PI / 2
    sea.position.y = -.12
    map.add(sea)

    const roadMaterial = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 })
    const dashMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const roads = [
      [[-10, 5], [-6, 4], [-2, 3], [2, 2], [6, 1], [10, -1]],
      [[2, -11], [2.5, -7], [3, -3], [2, 2], [3, 6], [5, 11]],
      [[-1, -10], [0, -6], [3, -3], [7, -4], [11, -6]],
      [[-9, -4], [-5, -3], [-1, -2], [3, -3]],
      [[-5, 10], [-2, 7], [2, 6], [6, 7], [10, 9]],
    ]
    const curves = roads.map(points => new THREE.CatmullRomCurve3(
      points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal',
    ))

    // Build ribbons sampled against the terrain; the dashed center line remains visible over water too.
    const vertices: number[] = []
    const indices: number[] = []
    function addRibbon(curve: THREE.CatmullRomCurve3, from: number, to: number, width: number) {
      const steps = Math.max(1, Math.ceil((to - from) * 160))
      const base = vertices.length / 3
      for (let i = 0; i <= steps; i++) {
        const t = from + (to - from) * i / steps
        const point = curve.getPoint(t)
        const tangent = curve.getTangent(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        for (const side of [-1, 1]) {
          const x = point.x + normal.x * width * side / 2
          const z = point.z + normal.z * width * side / 2
          vertices.push(x, Math.max(-.12, heightAt(x, z)) + .045, z)
        }
        if (i < steps) {
          const n = base + i * 2
          indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
        }
      }
    }
    function flushRibbons(material: THREE.Material) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      geometry.setIndex(indices)
      map.add(new THREE.Mesh(geometry, material))
      vertices.length = indices.length = 0
    }
    curves.forEach((curve, index) => {
      addRibbon(curve, 0, 1, index === 0 ? .13 : .075)
    })
    flushRibbons(roadMaterial)
    // A parallel dashed road adds a map-like detail without introducing labels or locations.
    const dashedCurve = new THREE.CatmullRomCurve3(
      [[-10, 5.45], [-6, 4.45], [-2, 3.45], [2, 2.45], [6, 1.45], [10, -.55]]
        .map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal',
    )
    for (let i = 0; i < 36; i++) addRibbon(dashedCurve, i / 36, (i + .55) / 36, .07)
    flushRibbons(dashMaterial)

    const markerMaterial = new THREE.MeshBasicMaterial({ color: 0xff3434, side: THREE.DoubleSide })
    const arrowShape = new THREE.Shape()
    arrowShape.moveTo(0, -.65)
    arrowShape.lineTo(.43, .48)
    arrowShape.lineTo(0, .28)
    arrowShape.lineTo(-.43, .48)
    arrowShape.closePath()
    const marker = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), markerMaterial)
    marker.rotation.x = -Math.PI / 2
    map.add(marker)
    const pulseGeometry = new THREE.RingGeometry(.48, .52, 48)
    const pulses = [0, 1, 2].map(() => {
      const material = new THREE.MeshBasicMaterial({ color: 0xff3434, transparent: true, side: THREE.DoubleSide, depthWrite: false })
      const pulse = new THREE.Mesh(pulseGeometry, material)
      pulse.rotation.x = -Math.PI / 2
      map.add(pulse)
      return pulse
    })

    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const started = performance.now()
    let frame = 0
    let visible = false
    let drawable = false
    let firstFrame = true

    camera.position.set(16, 19, 20)
    camera.lookAt(0, 0, 0)
    const point = new THREE.Vector3()
    const tangent = new THREE.Vector3()
    function render(progress: number) {
      curves[0].getPoint(progress, point)
      curves[0].getTangent(progress, tangent)
      const y = Math.max(-.12, heightAt(point.x, point.z))
      marker.position.set(point.x, y + .2, point.z)
      marker.rotation.z = Math.atan2(-tangent.x, -tangent.z)
      pulses.forEach((pulse, i) => {
        const phase = (progress * 3 + i / pulses.length) % 1
        pulse.position.set(point.x, y + .1 + i * .002, point.z)
        pulse.scale.setScalar(.8 + phase * 2.8)
        pulse.material.opacity = (1 - phase) * .65
      })
      renderer.render(scene, camera)
      if (firstFrame) {
        firstFrame = false
        onReady()
      }
    }

    function tick(now: number) {
      render(((now - started) % 14000) / 14000)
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
      terrainMaterial.color.setHex(isDark ? 0x292929 : 0x454545)
      seaMaterial.color.setHex(isDark ? 0x101010 : 0x202020)
      sunlight.intensity = isDark ? 2.2 : 2.6
      if (visible && drawable && preference.matches) render(.5)
    }
    applyTheme.current(darkRef.current)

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
