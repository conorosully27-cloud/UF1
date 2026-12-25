// The plumbing of a small 3D scene in a page: the graphics card, the lens, the
// size, and a loop that only draws while the scene is on screen and gives a
// struggling device less to do. Circuits have their own, larger one (stage.js).

import * as THREE from 'three'
import { buildLens } from './lens.js'
import { lookLevel, sharpness } from './looks.js'

// `film` is the grade of the picture (lens.js). Returns the parts and `run(frame)`,
// which calls `frame(ms, seconds)` for every picture; `frame` draws it with `draw`.
export function buildShot(el, { film = {}, fov = 34, near = 0.1, far = 900, onResize } = {}) {
  const { level, fixed } = lookLevel()
  const renderer = new THREE.WebGLRenderer({ antialias: level === 0, stencil: true, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.debug.checkShaderErrors = false // asking would make the page wait for the graphics card
  renderer.domElement.style.opacity = 0 // until there is something to see
  el.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(fov, 1.6, near, far)
  const lens = buildLens(renderer, level, film)
  const shot = {
    renderer, scene, camera, lens, level, aspect: 1.6, height: 300, width: 480,
    still: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    draw(ms) { lens.render(scene, camera, ms); renderer.domElement.style.opacity = 1 },
  }
  let thin = 1
  const resize = () => {
    const w = el.clientWidth
    const h = el.clientHeight
    if (!w || !h) return
    const ratio = sharpness(w, h, lens.level) * thin
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h)
    lens.resize(w, h, ratio)
    Object.assign(shot, { aspect: w / h, height: h, width: w })
    camera.aspect = w / h
    onResize?.(shot, ratio)
    camera.updateProjectionMatrix()
  }
  const sizes = new ResizeObserver(resize)
  let onScreen = true
  const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting })
  let gone = false
  let ready = false
  shot.run = (frame) => {
    resize()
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
      if (raw < 1000) { slow.t += raw; slow.n++ }
      if (slow.n < 40) return
      const mean = slow.t / slow.n
      slow = { t: 0, n: 0 }
      if (fixed || mean <= 34) return
      if (lens.level > 1) lens.set(1)
      else thin = Math.max(0.45, thin * 0.75)
      resize()
    })
  }
  // Lets go of everything in the scene, and of `more` (anything with a `dispose`).
  shot.dispose = (more = []) => {
    gone = true
    renderer.setAnimationLoop(null)
    sizes.disconnect()
    seen.disconnect()
    lens.dispose()
    scene.traverse((o) => {
      o.geometry?.dispose()
      for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.normalMap?.dispose(); m.dispose() }
      o.shadow?.map?.dispose()
      o.dispose?.()
    })
    for (const x of more) x?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }
  return shot
}
