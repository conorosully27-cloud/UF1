import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildCar, styleCar, disposeCar } from './carModel.js'
import { buildLens } from './lens.js'
import { lookLevel, sharpness } from './looks.js'
import { buildMirror } from './mirror.js'
import { canvasTexture } from './shapes.js'

// The 3D car (carModel.js) in the studio, loaded only with the Car tab and the
// new-team screen. Drag to turn it, pinch or scroll to zoom, tap a part to pick
// its rating, or pick a set view. From three-quarters it turns slowly on its own
// until touched, and again a few seconds after; it only draws while on screen. A
// rival's car can stand alongside, in its own colours and detail.

// Where the camera sits for each set view (CAR_VIEWS in CarView.jsx), from
// the point it looks at.
const VIEWS = { three: [4.35, 1.2, 4.5], side: [0, 0.45, 7], front: [7, 0.7, 0], top: [0.01, 8, 0.01] }
const RIVAL_Z = -2.9

// The studio: a dark hall with rows of lamps over a polished floor, and a wash
// of the team's colour on the far wall. `bare` is only what shows in the paint.
function buildStudio(color, bare) {
  const group = new THREE.Group()
  const glow = (c, k, both = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: both ? THREE.DoubleSide : THREE.FrontSide, fog: false }) // from above, the lamps are out of the way
  const wall = canvasTexture(1024, 256, (x, w, h) => {
    const wash = new THREE.Color(color).getStyle().replace('rgb(', '').replace(')', '')
    x.fillStyle = '#07080b'
    x.fillRect(0, 0, w, h)
    for (let k = 0; k < 4; k++) {
      const g = x.createRadialGradient((k + 0.5) * 256, h * 0.72, 4, (k + 0.5) * 256, h * 0.72, 150)
      g.addColorStop(0, `rgba(${wash},.42)`)
      g.addColorStop(1, `rgba(${wash},0)`)
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
    }
    // Ribs down the wall.
    for (let k = 0; k < 64; k++) { x.fillStyle = k % 2 ? 'rgba(0,0,0,.34)' : 'rgba(255,255,255,.012)'; x.fillRect(k * 16, 0, 5, h) }
  })
  const hall = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 9, 48, 1, true).translate(0, 4.4, 0), new THREE.MeshBasicMaterial({ map: wall, side: THREE.BackSide, fog: false }))
  const roof = new THREE.Mesh(new THREE.CircleGeometry(17, 48).rotateX(Math.PI / 2).translate(0, 8.8, 0), new THREE.MeshBasicMaterial({ color: '#050608' }))
  group.add(hall, roof)
  const bright = bare ? 9 : 2.6
  // Long lamps overhead, running with the car, and one low on each side.
  for (const z of [-3.6, -1.2, 1.2, 3.6]) group.add(new THREE.Mesh(new THREE.PlaneGeometry(bare ? 9 : 8, bare ? 0.55 : 0.2).rotateX(Math.PI / 2).translate(0, bare ? 5 : 5.6, z), glow('#f4f7ff', bright, bare)))
  if (bare) {
    group.add(new THREE.Mesh(new THREE.PlaneGeometry(12, 1.6).translate(0, 1.9, -12), glow('#dfe8ff', 3.2)), new THREE.Mesh(new THREE.PlaneGeometry(12, 1).translate(0, 1.5, 12), glow('#fff0dc', 2.6)))
    group.add(new THREE.Mesh(new THREE.PlaneGeometry(6, 3).rotateY(Math.PI / 2).translate(-13, 2.4, 0), glow(color, 2.2)), new THREE.Mesh(new THREE.PlaneGeometry(5, 1.4).rotateY(Math.PI / 2).translate(13, 2.6, 0), glow('#ffffff', 2.4)))
    group.add(new THREE.Mesh(new THREE.CircleGeometry(17, 32).rotateX(-Math.PI / 2).translate(0, -0.6, 0), new THREE.MeshBasicMaterial({ color: '#0a0b0e' })))
  }
  return group
}

// The floor: dark and polished, brightest round the car, with a lit ring to stand in.
function buildFloor(mirror, color, wide) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...(mirror?.uniforms ?? { mirror: { value: null }, mirrorAt: { value: new THREE.Matrix4() } }), wash: { value: new THREE.Color(color) }, wide: { value: wide }, shine: { value: mirror ? 1 : 0 } },
    vertexShader: 'uniform mat4 mirrorAt; varying vec3 at; varying vec4 seen; void main() { at = (modelMatrix * vec4(position, 1.0)).xyz; seen = mirrorAt * vec4(at, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0); }',
    fragmentShader: `
      uniform sampler2D mirror; uniform vec3 wash; uniform float wide, shine; varying vec3 at; varying vec4 seen;
      void main() {
        vec2 p = vec2(at.x, max(0.0, abs(at.z + wide * 0.5) - wide * 0.5));
        float r = length(p);
        vec3 toEye = normalize(cameraPosition - at);
        float glancing = pow(1.0 - toEye.y, 2.2);
        vec3 c = mix(vec3(0.05, 0.053, 0.06), vec3(0.006, 0.007, 0.009), smoothstep(1.5, 11.0, r)) + wash * 0.035 * exp(-r * 0.22);
        // Tiles, faint.
        vec2 g = abs(fract(at.xz * 0.5) - 0.5); vec2 w = fwidth(at.xz * 0.5);
        float line = 1.0 - min(smoothstep(0.0, w.x * 1.5, g.x), smoothstep(0.0, w.y * 1.5, g.y));
        c *= 1.0 - 0.35 * line * exp(-r * 0.2);
        // Soft dark right under the car.
        float under = 1.0 - smoothstep(0.75, 1.15, length(vec2(at.x / 3.1, min(abs(at.z), abs(at.z + wide)) / 1.12)));
        c *= 1.0 - 0.86 * under;
        if (shine > 0.5) c += texture2DProj(mirror, seen, 1.2).rgb * mix(0.1, 0.62, glancing) * smoothstep(15.0, 6.0, r);
        float ring = smoothstep(0.035, 0.012, abs(r - 3.75));
        c += mix(wash, vec3(1.0), 0.25) * ring * 1.9 + wash * 0.16 * exp(-abs(r - 3.75) * 5.0);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(17, 64).rotateX(-Math.PI / 2), m)
  return mesh
}

export default function Car3D({ color, accent, look, rival, states, selected, onSelect, view = 'three' }) {
  const box = useRef(null)
  const live = useRef({})
  live.current = { states, selected, onSelect }
  const api = useRef(null)
  const key = JSON.stringify({ color, accent, look, rival })

  useEffect(() => {
    const el = box.current
    const { level, fixed } = lookLevel()
    const renderer = new THREE.WebGLRenderer({ antialias: level === 0, powerPreference: 'high-performance' })
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.shadowMap.enabled = true
    renderer.debug.checkShaderErrors = false
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#07080b')
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
    const lens = buildLens(renderer, level, { exposure: 1.02, glow: 0.42, spread: 0.7, from: 1.15, shadows: '#eef2ff', lights: '#fffaf2', saturation: 1.12, contrast: 0.3, vignette: 0.4 })
    // What the paint reflects.
    const bare = buildStudio(color, true)
    const dark = new THREE.Scene()
    dark.add(bare)
    const maker = new THREE.PMREMGenerator(renderer)
    const room = maker.fromScene(dark, 0.012, 0.1, 60)
    maker.dispose()
    scene.environment = room.texture
    scene.environmentIntensity = 0.85
    const studio = buildStudio(color, false)
    scene.add(studio)
    const key0 = new THREE.SpotLight('#fff6ea', 190, 0, 0.62, 0.9)
    key0.position.set(3.2, 6.4, 4.6)
    key0.castShadow = true
    key0.shadow.mapSize.set(2048, 2048)
    key0.shadow.bias = -0.0006
    key0.shadow.normalBias = 0.02
    const back = new THREE.SpotLight('#cfdcff', 130, 0, 0.7, 1)
    back.position.set(-5, 4.6, -4.4)
    const edge = new THREE.SpotLight(color, 120, 0, 0.6, 1)
    edge.position.set(-7.5, 2.4, 6.5)
    for (const l of [key0, back, edge]) scene.add(l, l.target)

    const car = buildCar({ color, accent, ...look })
    car.group.position.x = -0.2
    scene.add(car.group)
    const other = rival ? buildCar({ ...rival, tyre: '#f4f4f4' }) : null
    if (other) {
      other.group.position.set(-0.2, 0, RIVAL_Z)
      scene.add(other.group)
    }
    const mirror = level > 0 ? buildMirror() : null
    const floor = buildFloor(mirror, color, other ? -RIVAL_Z : 0)
    scene.add(floor)

    const controls = new OrbitControls(camera, renderer.domElement)
    const target = new THREE.Vector3(0, 0.35, other ? RIVAL_Z / 2 : 0)
    controls.target.copy(target)
    Object.assign(controls, { enablePan: false, enableDamping: true, minDistance: 3.5, maxDistance: other ? 16 : 11, maxPolarAngle: Math.PI * 0.485, autoRotateSpeed: 1.1 })
    let idle = null
    let current = view
    const start = () => { controls.autoRotate = false; clearTimeout(idle); move = null }
    const end = () => { if (current === 'three') idle = setTimeout(() => { controls.autoRotate = true }, 5000) }
    controls.addEventListener('start', start)
    controls.addEventListener('end', end)

    // A set view: the camera glides there, and turns on its own only from three-quarters.
    let move = null
    // With a rival alongside, the side view looks down a little so both cars show.
    const spot = (v) => new THREE.Vector3(...(other && v === 'side' ? [0, 2.6, 6.4] : VIEWS[v])).multiplyScalar(other ? 1.45 : 1).add(target)
    api.current = {
      setView: (v) => {
        current = v
        clearTimeout(idle)
        controls.autoRotate = false
        move = { from: camera.position.clone(), to: spot(v), t0: performance.now(), v }
      },
    }
    camera.position.copy(spot(view))
    controls.autoRotate = view === 'three'

    // A tap (not a drag) picks the part under it, or clears the pick.
    const ray = new THREE.Raycaster()
    let down = null
    const onDown = (e) => { down = [e.clientX, e.clientY] }
    const onUp = (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return
      const r = renderer.domElement.getBoundingClientRect()
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
      const hit = ray.intersectObjects(car.pickable, false)[0]
      live.current.onSelect?.(hit ? hit.object.userData.pick : null)
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)

    let thin = 1 // less than 1 once the device has shown it cannot keep up
    const resize = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      const ratio = sharpness(w, h, lens.level) * thin
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h)
      lens.resize(w, h, ratio)
      mirror?.resize(w, h, ratio * 0.6)
      camera.aspect = w / h
      // Narrow screens stand back a little, so the whole car fits.
      camera.zoom = Math.min(1, (w / h) / 1.6)
      camera.updateProjectionMatrix()
    }
    resize()
    const sizes = new ResizeObserver(resize)
    sizes.observe(el)
    let onScreen = true
    const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting })
    seen.observe(el)

    let last = performance.now()
    let slow = { t: 0, n: 0 }
    renderer.setAnimationLoop((ms) => {
      const raw = ms - last
      last = ms
      if (!onScreen || document.hidden) { slow = { t: 0, n: 0 }; return }
      if (move) {
        const k = Math.min(1, (performance.now() - move.t0) / 700)
        camera.position.lerpVectors(move.from, move.to, 1 - (1 - k) ** 3)
        if (k >= 1) {
          controls.autoRotate = move.v === 'three'
          move = null
        }
      }
      controls.update()
      styleCar(car, live.current.states, live.current.selected, ms / 1000)
      mirror?.draw(renderer, scene, camera, 0, [floor])
      lens.render(scene, camera, ms)
      // Struggling: fewer dots, then a plainer picture.
      if (raw < 1000) { slow.t += raw; slow.n++ }
      if (slow.n >= 40) {
        const mean = slow.t / slow.n
        slow = { t: 0, n: 0 }
        if (mean > 34 && !fixed) { if (lens.level > 1) lens.set(1); else thin = Math.max(0.45, thin * 0.75); resize() }
      }
    })
    return () => {
      renderer.setAnimationLoop(null)
      clearTimeout(idle)
      api.current = null
      sizes.disconnect()
      seen.disconnect()
      controls.removeEventListener('start', start)
      controls.removeEventListener('end', end)
      controls.dispose()
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      lens.dispose()
      mirror?.dispose()
      room.dispose()
      for (const g of [studio, bare, floor]) g.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose() })
      disposeCar(car)
      if (other) disposeCar(other)
      renderer.dispose()
      renderer.domElement.remove()
    }
    // The scene is rebuilt only when the cars change; `view` is followed below.
  }, [key])

  useEffect(() => { api.current?.setView(view) }, [view])

  return <div ref={box} className="car3d" />
}
