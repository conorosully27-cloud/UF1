// Everything a 3D view of a circuit needs before anything happens on it: the
// graphics card, the lens, the circuit, cars, weather and show. The race view
// (Track3D.jsx) and the drive (Drive.jsx) put the cars and the camera in place.

import * as THREE from 'three'
import { onColor } from './format.js'
import { buildLens } from './lens.js'
import { lookLevel, sharpness } from './looks.js'
import { buildMirror } from './mirror.js'
import { buildDots, buildPuffs, buildRain } from './particles.js'
import { buildField } from './raceCar.js'
import { buildShow } from './show.js'
import { buildCircuit, disposeScene } from './trackScene.js'
import { trackLine } from './trackLine.js'

const half = (deg) => Math.tan((deg * Math.PI) / 360)

export function buildStage(el, { trackId, wet, garage = [], stand, signs = [], cars = 26, onResize, onSlow }) {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const { level, fixed } = lookLevel()
  const renderer = new THREE.WebGLRenderer({ antialias: level === 0, stencil: true, powerPreference: 'high-performance' })
  let thin = 1 // less than 1 once the device has shown it cannot keep up
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.debug.checkShaderErrors = false // asking would make the page wait for the graphics card
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.domElement.style.opacity = 0 // until there is something to see
  el.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  // The road holds a picture of what stands on it when it is wet, and a little of the lights by night.
  const glass = level > 1 ? buildMirror() : null
  const circuit = buildCircuit(trackId, { teams: garage, stand, wet, names: signs, lite: level < 2, mirror: glass })
  const lens = buildLens(renderer, level, circuit.sky.film)
  const line = trackLine(trackId)
  scene.add(circuit.group)
  scene.fog = circuit.fog
  const around = circuit.sky.reflection(renderer, level > 1 ? 4096 : 2048)
  scene.environment = around.texture
  scene.environmentIntensity = circuit.sky.reflect
  // The scenery's shadows are drawn once: nothing that casts one ever moves.
  const map = coarse || level < 1 ? 2048 : 4096
  circuit.sun.shadow.mapSize.set(map, map)
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const field = buildField(cars, onColor, { sun: circuit.sky.sunDir, shade: circuit.sky.shade, fine: level > 1 ? 0.8 : 0.55 })
  const above = new THREE.Scene() // drawn over the finished picture: names
  above.add(field.over)
  const soft = buildDots(level > 1 ? 2400 : 1500)
  const bright = buildDots(level > 1 ? 1500 : 700, { glow: true, power: level > 0 ? 2.4 : 1 })
  const puffs = buildPuffs(level > 1 ? 2600 : 900)
  const rain = wet ? buildRain(level > 1 ? 1500 : 800) : null
  const show = buildShow(trackId, circuit, { stand, still })
  scene.add(field.group, soft.points, bright.points, show.group)
  if (rain) scene.add(rain.lines)
  const unseen = [...field.flat, ...circuit.group.children.filter((o) => o.name === 'grass' || o.name === 'road')] // left out of the mirror
  const camera = new THREE.PerspectiveCamera(36, 1.6, 1, 2600)

  const stage = { renderer, scene, circuit, line, field, soft, bright, puffs, rain, show, lens, camera, still, coarse, unseen, aspect: 1.6, height: 300, wants: null }
  stage.resize = () => {
    const w = el.clientWidth
    const h = el.clientHeight
    if (!w || !h) return
    const ratio = sharpness(w, h, lens.level) * thin
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h)
    lens.resize(w, h, ratio)
    glass?.resize(w, h, ratio * (wet ? 0.6 : 0.4))
    stage.aspect = w / h
    stage.height = h
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    onResize?.()
  }
  const sizes = new ResizeObserver(stage.resize)
  let onScreen = true
  const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting })

  // Rain, spray and sparks, at the end of a frame; `look` is where it rains.
  stage.dust = (ms, dt, look, wide) => {
    for (const l of circuit.lamps) bright.put(l.x, l.y, l.z, wide ? 7 : 5.5, '#ffe9bd', circuit.night ? 0.3 : 0.2)
    if (circuit.beacons.length && ms % 1600 < 900) for (const b of circuit.beacons) bright.put(b.x, b.y, b.z, wide ? 5 : 3.4, '#ff2a2a', 0.6)
    puffs.step(dt, soft, bright)
    const zoom = (renderer.domElement.height / 2) / half(camera.fov)
    soft.done(zoom)
    bright.done(zoom)
    rain?.fall(ms, look, wide ? 330 : 80)
    circuit.tick(still ? 0 : ms)
  }
  // The picture. `rush` (0 to 1) streaks the edges, `model` makes a miniature of it,
  // `drops` puts rain on the glass.
  stage.shoot = (ms, dt, { rush = 0, model = false, drops = false } = {}) => {
    lens.u.speed.value += ((still ? 0 : rush) * 0.055 - lens.u.speed.value) * (1 - Math.exp(-dt / 0.3))
    lens.u.model.value = model ? 0.011 : 0
    lens.u.focus.value = 0.47
    lens.u.fringe.value = model ? 0 : 0.05 + rush * 0.05
    lens.u.rain.value = drops ? 1 : 0
    lens.light(camera, circuit.sky.sunDir, circuit.sky.beam, model ? 0 : circuit.sky.shafts)
    if (glass && lens.level > 1 && !model) glass.draw(renderer, scene, camera, 0.16, unseen)
    lens.render(scene, camera, ms)
    renderer.autoClear = false
    renderer.render(above, camera)
    renderer.autoClear = true
    renderer.domElement.style.opacity = 1
    // A photograph has to be taken while the picture is still there.
    if (stage.wants) { const f = stage.wants; stage.wants = null; renderer.domElement.toBlob((b) => b && f(b), 'image/png') }
  }

  // The loop. The graphics card gets the scene ready in the background; the first picture follows.
  let ready = false
  let gone = false
  stage.run = (frame) => {
    stage.resize()
    sizes.observe(el)
    seen.observe(el)
    if (renderer.extensions.has('KHR_parallel_shader_compile')) renderer.compileAsync(scene, camera).catch(() => {}).then(() => { ready = true })
    else ready = true
    let last = performance.now()
    let slow = { t: 0, n: 0 }
    renderer.setAnimationLoop((ms) => {
      const raw = ms - last
      last = ms
      if (gone || !ready || !onScreen || document.hidden) { slow = { t: 0, n: 0 }; return }
      frame(ms, Math.max(0, Math.min(0.1, raw / 1000)))
      // Too slow on this device: a plainer picture, fewer dots, and in the end no 3D.
      if (raw < 1000) { slow.t += raw; slow.n++ }
      if (slow.n >= 45) {
        const mean = slow.t / slow.n
        slow = { t: 0, n: 0 }
        if (fixed) return
        if (mean > 34 && lens.level > 1) { lens.set(1); stage.resize() } else if (mean > 36 && thin > 0.5) { thin = Math.max(0.5, thin * 0.75); stage.resize() } else if (mean > 36 && lens.level > 0) { lens.set(0); stage.resize() } else if (mean > 240) onSlow?.()
      }
    })
  }
  stage.dispose = () => {
    gone = true
    renderer.setAnimationLoop(null)
    sizes.disconnect()
    seen.disconnect()
    lens.dispose()
    glass?.dispose()
    disposeScene(above)
    disposeScene(scene)
    around.dispose()
    circuit.sky.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }
  return stage
}
