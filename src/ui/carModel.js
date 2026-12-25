// The car on the Car tab (VISUALS.md, V3, V4 and V9): the car of f1Car.js, part by
// part, in the team's colours. Each part belongs to the rating it stands for
// (carParts.js), so the parts of a rating can show where its upgrades are: a
// drawing in light in design, filling in from the ground up as it is built,
// glowing when new, grey when it gave nothing.

import * as THREE from 'three'
import { carPaint, carParts, wheelShape, WHEELS } from './f1Car.js'
import { canvasTexture } from './shapes.js'

const GOLD = new THREE.Color('#ffb52e')
const WHITE = new THREE.Color('#ffffff')

// The names on the car, one to a row: sidepods, rear wing, nose, front wing.
const nameSheet = (decals) => {
  const t = canvasTexture(1024, 768, (x) => {
    x.fillStyle = '#000'
    x.fillRect(0, 0, 1024, 768)
    x.fillStyle = '#fff'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    ;[decals.pods, decals.rear, decals.nose, decals.front].forEach((text, row) => {
      if (!text) return
      let size = 150
      do x.font = `italic 850 ${size}px 'Archivo Variable', system-ui, sans-serif`; while (x.measureText(text).width > 960 && (size -= 5) > 30)
      x.fillText(text, 512, row * 192 + 102)
    })
  })
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 8
  return t
}

// The car: `group` to add to a scene, `meshes` that show a rating's state,
// `wheels` to turn, and `pickable`, the meshes a tap can land on. `tiers` gives each
// rating's detail tier (carParts.js); `decals` the names on the car.
export function buildCar({ color, accent, tiers = {}, decals = {}, style = 0, tyre = '#ffd200' }) {
  const group = new THREE.Group()
  const names = nameSheet(decals)
  const make = (more) => { const m = carPaint({ second: accent, style, names, ...more }); m.color.set(color); return m }
  const meshes = []
  const pickable = []
  for (const { area, g } of carParts({ tiers: { aero: 0, chassis: 0, tyreCare: 0, reliability: 0, ...tiers }, fine: 2 })) {
    const m = new THREE.Mesh(g, make())
    m.userData = { area, pick: area }
    m.castShadow = m.receiveShadow = true
    group.add(m)
    if (area) { meshes.push(m); pickable.push(m) }
  }
  const round = wheelShape(2)
  const rubber = make({ wheels: true, names: null })
  rubber.color.set(tyre)
  const wheels = WHEELS.map(([x, z, wide]) => {
    const m = new THREE.Mesh(round, rubber)
    m.position.set(x, 0.365, z)
    m.scale.set(1, 1, wide)
    m.userData = { pick: 'tyreCare' }
    m.castShadow = true
    group.add(m)
    pickable.push(m)
    return m
  })
  return { group, meshes, wheels, pickable, names }
}

// Shows each rating's state on its parts (carParts.js); `t` in seconds
// makes a new part pulse. The selected rating's parts are lit.
export function styleCar(car, states, selected, t) {
  for (const m of car.meshes) {
    const { area } = m.userData
    const s = states[area] ?? {}
    const { state } = s
    const u = m.material.userData.u
    const ghost = state === 'design' || state === 'build'
    u.show.value = state === 'design' ? 0 : state === 'build' ? 0.08 + 0.87 * (s.progress ?? 0) : 1
    u.clock.value = t
    u.dull.value = state === 'dud' ? 0.85 : 0
    if (m.material.transparent !== ghost) { m.material.transparent = ghost; m.material.needsUpdate = true }
    m.castShadow = state !== 'design'
    if (state === 'new') u.lit.value.copy(GOLD).multiplyScalar(0.34 + 0.26 * Math.sin(t * 2.6))
    else if (area === selected) u.lit.value.copy(WHITE).multiplyScalar(0.3)
    else u.lit.value.setRGB(0, 0, 0)
  }
}

export function disposeCar(car) {
  car.names.dispose()
  car.group.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
}
