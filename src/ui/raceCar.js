// The racing cars in the 3D view (trackScene.js has the circuit): one shape,
// drawn many times. Rounded shells for the bodywork, wings, a halo, wheels
// that turn and steer with their tyre's colour on the sidewall, and a shadow
// that falls the way the sun does. Nose along +x, wheels on the ground.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { block, canvasTexture, painted, softDot } from './shapes.js'

export const CAR_LENGTH = 4.3
const SCALE = CAR_LENGTH / 5.6 // the shapes below are in metres, for a car 5.6 m long

// The colours on the sidewalls, the same as on the timing tower (styles.css).
export const TYRE_COLORS = { S: '#ff3b3b', M: '#ffd200', H: '#f4f4f4', I: '#39d353', W: '#2f8cff' }

const plain = (g) => {
  const q = g.index ? g.toNonIndexed() : g
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k)
  return q
}

// A rounded shell through a row of cross-sections `[x, half width, bottom, top]`,
// `z` to one side. `round` runs from 2 (an oval) up (squarer). `dress(k, a)` names
// the part (body, dark, second) the piece after section `k` at angle `a` belongs to.
function shell(sections, { z = () => 0, round = 2.8, around = 14, dress = () => 'body' } = {}) {
  const ring = sections.map(([x, w, y0, y1], k) => Array.from({ length: around }, (_, j) => {
    const a = (j / around) * Math.PI * 2
    const bend = (v) => Math.sign(v) * Math.abs(v) ** (2 / round)
    return [x, (y0 + y1) / 2 + (bend(Math.sin(a)) * (y1 - y0)) / 2, z(k) + bend(Math.cos(a)) * w]
  }))
  const at = ring.flat()
  const index = []
  const owner = []
  const face = (a, b, c, who) => { index.push(a, b, c); owner.push(who) }
  for (let k = 0; k < ring.length - 1; k++) for (let j = 0; j < around; j++) {
    const n = (j + 1) % around
    const [a, b, c, d] = [k * around + j, k * around + n, (k + 1) * around + j, (k + 1) * around + n]
    const who = dress(k, ((j + 0.5) / around) * 360)
    const flip = sections[0][0] < sections.at(-1)[0]
    if (flip) { face(a, c, b, who); face(b, c, d, who) } else { face(a, b, c, who); face(b, d, c, who) }
  }
  for (const [k, sign] of [[0, 1], [ring.length - 1, -1]]) {
    const who = dress(Math.min(k, ring.length - 2), 90)
    const flip = (sections[0][0] < sections.at(-1)[0]) === sign > 0
    for (let j = 1; j < around - 1; j++) { const [a, b, c] = [k * around, k * around + j, k * around + j + 1]; if (flip) face(a, b, c, who); else face(a, c, b, who) }
  }
  const whole = new THREE.BufferGeometry()
  whole.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3))
  whole.setIndex(index)
  whole.computeVertexNormals()
  const n = whole.attributes.normal
  const out = {}
  for (const who of new Set(owner)) {
    const pos = []
    const nor = []
    owner.forEach((o, t) => { if (o === who) for (const v of index.slice(t * 3, t * 3 + 3)) { pos.push(...at[v]); nor.push(n.getX(v), n.getY(v), n.getZ(v)) } })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    out[who] = g
  }
  return out
}

// A thin plate between a front edge and a back edge, each a row of `[x, y, z]`.
function plate(front, back) {
  const pos = []
  for (let k = 0; k < front.length - 1; k++) pos.push(...front[k], ...front[k + 1], ...back[k], ...front[k + 1], ...back[k + 1], ...back[k])
  // Both faces, so it can be seen from below as well.
  for (let k = pos.length / 9 - 1; k >= 0; k--) { const [a, b, c] = [0, 3, 6].map((m) => pos.slice(k * 9 + m, k * 9 + m + 3)); pos.push(...a, ...c, ...b) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

function rod(a, b, r = 0.022) {
  const from = new THREE.Vector3(...a)
  const to = new THREE.Vector3(...b)
  const l = from.distanceTo(to)
  return new THREE.CylinderGeometry(r, r, l, 4).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize())).translate(...a)
}

const WHEELS = [[1.72, 0.8, 0.31], [1.72, -0.8, 0.31], [-1.72, 0.78, 0.4], [-1.72, -0.78, 0.4]]
const RADIUS = 0.37

// The car in three parts: what takes the team colour, what is always dark, and
// what takes the second colour.
function carShapes() {
  const parts = { body: [], dark: [], second: [] }
  const put = (who, ...list) => parts[who].push(...list.map(plain))
  const add = (shells) => { for (const [who, g] of Object.entries(shells)) put(who, g) }
  // Nose, cockpit and engine cover in one piece.
  add(shell([[2.98, 0.06, 0.2, 0.3], [2.8, 0.12, 0.19, 0.36], [2.3, 0.165, 0.22, 0.46], [1.6, 0.23, 0.25, 0.585], [1.05, 0.33, 0.2, 0.665], [0.72, 0.36, 0.18, 0.69], [0.1, 0.36, 0.18, 0.74], [-0.25, 0.33, 0.18, 0.86], [-0.8, 0.27, 0.2, 0.83], [-1.4, 0.18, 0.24, 0.68], [-2.0, 0.1, 0.3, 0.52], [-2.3, 0.07, 0.34, 0.46]], {
    dress: (k, a) => (k < 1 || (k >= 8 && a < 180) ? 'second' : a > 200 && a < 340 && k > 3 ? 'dark' : 'body'),
  }))
  // The air intake over the driver's head, running back into a fin.
  add(shell([[0.02, 0.13, 0.78, 1.06], [-0.35, 0.15, 0.7, 1.05], [-0.9, 0.09, 0.66, 0.95], [-1.6, 0.03, 0.56, 0.8], [-2.1, 0.015, 0.46, 0.62]], { around: 10, dress: (k) => (k > 1 ? 'second' : 'body') }))
  put('dark', block(0.02, 0.18, 0.17, 0.035, 0.93, 0))
  // Sidepods: wide at the front, tucked in at the back, dark underneath.
  for (const s of [-1, 1]) {
    add(shell([[0.82, 0.19, 0.36, 0.63], [0.55, 0.235, 0.31, 0.65], [0, 0.25, 0.25, 0.63], [-0.6, 0.22, 0.2, 0.55], [-1.15, 0.15, 0.16, 0.42], [-1.6, 0.07, 0.13, 0.26]], {
      z: (k) => s * [0.52, 0.54, 0.54, 0.46, 0.36, 0.3][k], around: 12, round: 3.2, dress: (k, a) => (a > 195 && a < 345 ? 'dark' : 'body'),
    }))
    put('dark', block(0.02, 0.19, 0.29, 0.835, 0.5, s * 0.52)) // the inlet
    put('second', block(0.18, 0.07, 0.13, 0.86, 0.74, s * 0.47)) // mirrors
    put('dark', rod([0.86, 0.72, s * 0.45], [0.84, 0.64, s * 0.3], 0.014))
    // Suspension.
    for (const [x, inner, z, up] of [[1.72, 0.18, 0.66, 0.5], [-1.72, 0.14, 0.6, 0.46]]) {
      for (const [dx, y, yi] of [[-0.27, 0.5, up], [0.27, 0.5, up], [-0.3, 0.25, 0.27], [0.3, 0.25, 0.27]]) put('dark', rod([x + dx, yi, s * inner], [x, y, s * z]))
    }
    // Rear wing endplates and the front wing's.
    put('body', plate([[-2.12, 1.0, s * 0.54], [-2.2, 0.5, s * 0.54], [-2.35, 0.26, s * 0.5]], [[-2.72, 1.04, s * 0.54], [-2.68, 0.55, s * 0.54], [-2.55, 0.26, s * 0.5]]))
    put('second', plate([[3.02, 0.12, s * 0.955], [2.92, 0.33, s * 0.95]], [[2.42, 0.12, s * 0.955], [2.42, 0.37, s * 0.93]]))
  }
  // The floor and the diffuser.
  put('dark', plate([[1.35, 0.11, -0.3], [1.35, 0.11, 0.3]], [[0.75, 0.1, -0.76], [0.75, 0.1, 0.76]]), plate([[0.75, 0.1, -0.76], [0.75, 0.1, 0.76]], [[-1.35, 0.1, -0.72], [-1.35, 0.1, 0.72]]), plate([[-1.35, 0.1, -0.5], [-1.35, 0.1, 0.5]], [[-2.35, 0.3, -0.46], [-2.35, 0.3, 0.46]]))
  // The front wing: three elements, lower in the middle, swept at the tips.
  const span = [-0.95, -0.6, -0.2, 0.2, 0.6, 0.95]
  const wing = (x, y, chord, rise, tip) => plate(span.map((z) => [x - tip * Math.abs(z) ** 2, y - (Math.abs(z) < 0.3 ? 0.03 : 0), z]), span.map((z) => [x - chord - tip * 0.6 * Math.abs(z) ** 2, y + rise * (Math.abs(z) < 0.3 ? 0.6 : 1), z]))
  put('dark', wing(3.12, 0.13, 0.26, 0.04, 0.18))
  put('body', wing(2.88, 0.18, 0.2, 0.08, 0.14))
  put('second', wing(2.69, 0.265, 0.15, 0.09, 0.1))
  // The rear wing: main plane, flap and beam.
  const rear = (x, y, chord, rise, w) => plate([[x, y, -w], [x, y - 0.02, 0], [x, y, w]], [[x - chord, y + rise, -w], [x - chord, y + rise - 0.02, 0], [x - chord, y + rise, w]])
  put('dark', rear(-2.2, 0.85, 0.32, 0.08, 0.54), rear(-2.3, 0.46, 0.22, 0.07, 0.5), block(0.12, 0.42, 0.03, -2.38, 0.66, 0))
  put('body', rear(-2.48, 0.95, 0.24, 0.13, 0.54))
  // Cockpit, driver and halo.
  put('dark', block(0.72, 0.02, 0.4, 0.46, 0.725, 0), new THREE.TorusGeometry(0.29, 0.032, 6, 14, Math.PI).rotateZ(-Math.PI / 2).rotateX(Math.PI / 2).scale(1.35, 1, 1).translate(0.48, 0.94, 0), rod([0.87, 0.94, 0], [1.08, 0.66, 0], 0.028), block(0.5, 0.05, 0.05, 0.24, 0.93, 0.29), block(0.5, 0.05, 0.05, 0.24, 0.93, -0.29))
  put('second', new THREE.SphereGeometry(0.155, 12, 9).scale(1.12, 1, 0.95).translate(0.3, 0.83, 0))
  put('dark', new THREE.SphereGeometry(0.158, 10, 6, Math.PI * 0.72, Math.PI * 0.56, 1.15, 0.62).scale(1.13, 1, 0.97).translate(0.302, 0.83, 0)) // the visor
  return ['body', 'dark', 'second'].map((k) => mergeGeometries(parts[k]).scale(SCALE, SCALE, SCALE))
}

// One wheel, a metre wide, its axle along z: tread, sidewall and a rim with spokes.
function wheelShape() {
  const profile = [[0.001, -0.4], [0.2, -0.4], [0.24, -0.5], [0.32, -0.5], [0.362, -0.42], [RADIUS, -0.28], [RADIUS, 0.28], [0.362, 0.42], [0.32, 0.5], [0.24, 0.5], [0.2, 0.4], [0.001, 0.4]]
  const around = 20
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), around).rotateX(Math.PI / 2).toNonIndexed()
  const p = g.attributes.position
  const c = new THREE.Color()
  const col = []
  for (let i = 0; i < p.count; i += 3) {
    let far = 0, near = 9, x = 0, y = 0
    for (let k = 0; k < 3; k++) { const r = Math.hypot(p.getX(i + k), p.getY(i + k)); far = Math.max(far, r); near = Math.min(near, r); x += p.getX(i + k); y += p.getY(i + k) }
    const spoke = Math.floor(((Math.atan2(y, x) / Math.PI + 1) / 2) * around) % 4 === 0
    c.set(far < 0.21 ? (spoke ? '#b9c0ca' : '#3b4048') : far < 0.25 ? '#6d747f' : near > 0.35 ? '#232427' : '#17181b')
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b)
  }
  g.deleteAttribute('uv')
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}

const LABEL = { w: 128, h: 48 }
const labelTexture = (text, back, ink) => canvasTexture(LABEL.w, LABEL.h, (x) => {
  x.fillStyle = back
  x.beginPath()
  x.moveTo(12, 2); x.lineTo(126, 2); x.lineTo(116, 46); x.lineTo(2, 46)
  x.fill()
  x.fillStyle = ink
  x.font = `800 32px 'Archivo Variable', system-ui, sans-serif`
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText(text, 64, 26)
})

// The field: `paint(i, car)` dresses a car and `move(i, pose, size, label)` puts
// it somewhere. `sun` points at the sun; `shade` is how dark shadows are.
export function buildField(max, ink, { sun, shade = 0.4 }) {
  const group = new THREE.Group()
  const paint = (more) => new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.12, ...more })
  const many = (g, m, n = max) => { const mesh = new THREE.InstancedMesh(g, m, n); mesh.frustumCulled = false; group.add(mesh); return mesh }
  const shapes = carShapes()
  const parts = shapes.map((g, k) => many(g, [paint(), paint({ color: '#1b1d22', roughness: 0.6 }), paint({ roughness: 0.4 })][k]))
  const wheels = many(wheelShape(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), max * 4)
  const rings = many(mergeGeometries([-1, 1].map((s) => new THREE.RingGeometry(0.262, 0.312, 24).rotateY(s < 0 ? Math.PI : 0).translate(0, 0, s * 0.506))), new THREE.MeshLambertMaterial({ emissive: '#ffffff', emissiveIntensity: 0.06 }), max * 4)

  // The shadow of a car, squashed on to the road along the sun's rays. The
  // stencil lets each patch of road be darkened only once.
  const flat = new THREE.MeshBasicMaterial({ color: '#05070c', transparent: true, opacity: shade, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, side: THREE.DoubleSide })
  const solid = [block(3.4, 0.45, 0.62, 0, 0.42, 0), block(1.6, 0.3, 0.3, 2.1, 0.33, 0), block(1.9, 0.36, 1.4, -0.3, 0.38, 0), block(1.4, 0.3, 0.2, -0.6, 0.85, 0), block(0.55, 0.06, 1.9, 2.8, 0.18, 0), block(0.5, 0.08, 1.08, -2.42, 0.98, 0), block(0.5, 0.6, 0.05, -2.42, 0.72, 0.54), block(0.5, 0.6, 0.05, -2.42, 0.72, -0.54), ...WHEELS.map(([x, z, w]) => new THREE.CylinderGeometry(RADIUS, RADIUS, w, 10).rotateX(Math.PI / 2).translate(x, RADIUS, z))]
  const cast = many(mergeGeometries(solid.map(plain)).scale(SCALE, SCALE, SCALE), flat)
  cast.renderOrder = 1
  const slant = new THREE.Matrix4().set(1, -sun.x / sun.y, 0, 0, 0, 0, 0, 0, 0, -sun.z / sun.y, 1, 0, 0, 0, 0, 1)
  // And the dark right underneath it.
  const under = many(new THREE.PlaneGeometry(1.3 * CAR_LENGTH, 0.6 * CAR_LENGTH).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot('0,0,0', 0.8), transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
  under.renderOrder = 1

  const o = new THREE.Object3D()
  o.rotation.order = 'YZX'
  const w = new THREE.Object3D()
  w.rotation.order = 'YZX'
  const m = new THREE.Matrix4()
  const c = new THREE.Color()
  const dressed = []
  const labels = []
  const nothing = new THREE.Matrix4().makeScale(0, 0, 0)
  const all = [...parts, wheels, rings, cast, under]
  for (const p of all) for (let i = 0; i < p.count; i++) p.setMatrixAt(i, nothing)
  for (let i = 0; i < max * 4; i++) rings.setColorAt(i, c.set('#ffffff'))
  return {
    group,
    paint(i, car) {
      const key = `${car.color}|${car.accent}|${car.mark}|${car.code}|${car.tyre}`
      if (dressed[i] === key) return
      dressed[i] = key
      parts[0].setColorAt(i, c.set(car.color).offsetHSL(0, 0.06, -0.02)) // the light takes a little of the colour away
      parts[1].setColorAt(i, c.set('#ffffff'))
      parts[2].setColorAt(i, c.set(car.mark ?? car.accent))
      for (let k = 0; k < 4; k++) rings.setColorAt(i * 4 + k, c.set(TYRE_COLORS[car.tyre] ?? '#8b919b'))
      for (const p of [...parts, rings]) p.instanceColor.needsUpdate = true
      const name = `${car.code}|${car.mark}`
      if (labels[i]?.name === name) return
      if (labels[i]) { labels[i].material.map.dispose(); labels[i].material.dispose(); group.remove(labels[i]) }
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(car.code, car.mark ?? 'rgba(12,14,18,.82)', car.mark ? ink(car.mark) : '#ffffff'), depthTest: false, sizeAttenuation: false, transparent: true, fog: false, toneMapped: false }))
      s.name = name
      s.center.set(0.5, 0)
      s.renderOrder = car.mark ? 12 : 10
      s.visible = false
      group.add(s)
      labels[i] = s
    },
    // `pose`: where the car is and which way it points, how it leans (`roll`,
    // `pitch`), and the turn of its wheels (`steer`, `spin`).
    move(i, pose, size, label) {
      const y = pose.y + 0.23
      const ry = Math.atan2(-pose.hz, pose.hx)
      o.position.set(pose.x, y, pose.z)
      o.rotation.set(pose.roll ?? 0, ry, pose.pitch ?? 0)
      o.scale.setScalar(size)
      o.updateMatrix()
      for (const p of parts) p.setMatrixAt(i, o.matrix)
      o.rotation.set(0, ry, 0)
      o.updateMatrix()
      WHEELS.forEach(([x, z, wide], k) => {
        w.position.set(x * SCALE, RADIUS * SCALE, z * SCALE)
        w.rotation.set(0, k < 2 ? pose.steer ?? 0 : 0, -(pose.spin ?? 0))
        w.scale.set(SCALE, SCALE, wide * SCALE)
        w.updateMatrix()
        m.multiplyMatrices(o.matrix, w.matrix)
        wheels.setMatrixAt(i * 4 + k, m)
        rings.setMatrixAt(i * 4 + k, m)
      })
      // Flattened at the height of the road.
      m.copy(slant)
      m.elements[12] = (sun.x / sun.y) * y
      m.elements[13] = y + 0.02
      m.elements[14] = (sun.z / sun.y) * y
      cast.setMatrixAt(i, m.multiply(o.matrix))
      o.position.y = y + 0.03
      o.updateMatrix()
      under.setMatrixAt(i, o.matrix)
      const s = labels[i]
      s.visible = label > 0
      if (label > 0) { s.position.set(pose.x, pose.y + 1.55 * size, pose.z); s.scale.set((label * LABEL.w) / LABEL.h, label, 1) }
    },
    hide(i) {
      for (const p of [...parts, cast, under]) p.setMatrixAt(i, nothing)
      for (let k = 0; k < 4; k++) { wheels.setMatrixAt(i * 4 + k, nothing); rings.setMatrixAt(i * 4 + k, nothing) }
      if (labels[i]) labels[i].visible = false
    },
    done() { for (const p of all) p.instanceMatrix.needsUpdate = true },
  }
}

// Where things glow on a car, along it, up, and across: the light at the back
// and the brakes inside the front wheels.
export const TAIL = [-2.62 * SCALE, 0.42 * SCALE, 0]
export const BRAKES = [[1.72 * SCALE, RADIUS * SCALE, 0.97 * SCALE], [1.72 * SCALE, RADIUS * SCALE, -0.97 * SCALE]]

// The safety car: a silver coupé with amber lights on the roof.
export function buildSafetyCar() {
  const group = new THREE.Group()
  const wheel = (x, z) => new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16).rotateX(Math.PI / 2).translate(x, 0.36, z)
  const rim = (x, z) => new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10).rotateX(Math.PI / 2).translate(x, 0.36, z)
  const spots = [[1.42, 0.82], [1.42, -0.82], [-1.4, 0.82], [-1.4, -0.82]]
  const body = shell([[2.35, 0.7, 0.25, 0.55], [2.1, 0.88, 0.2, 0.68], [1.2, 0.95, 0.2, 0.8], [0.2, 0.95, 0.2, 0.86], [-1.4, 0.97, 0.2, 0.92], [-2.1, 0.9, 0.24, 0.94], [-2.35, 0.78, 0.35, 0.86]], { round: 5, around: 16 }).body
  const roof = shell([[1.0, 0.66, 0.74, 0.82], [0.35, 0.68, 0.78, 1.2], [-0.4, 0.68, 0.8, 1.3], [-1.1, 0.62, 0.84, 1.2], [-2.0, 0.55, 0.84, 0.92]], { round: 3.4, around: 16, dress: (k, a) => (a > 55 && a < 125 && k > 0 && k < 3 ? 'body' : 'dark') })
  group.add(new THREE.Mesh(painted([[body, '#dfe3e8'], [roof.dark, '#14171c'], [roof.body, '#dfe3e8'], [block(0.9, 0.012, 1.7, 1.3, 0.79, 0).rotateZ(0.03), '#e03a3e'], ...spots.map(([x, z]) => [wheel(x, z), '#17191d']), ...spots.map(([x, z]) => [rim(x, z), '#9aa2ad'])]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25 })))
  const lamp = new THREE.Mesh(block(0.26, 0.14, 1.0, -0.35, 1.36, 0), new THREE.MeshBasicMaterial({ color: '#ffb020', toneMapped: false }))
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot('255,176,32', 0.95), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  glow.position.set(-0.35, 1.5, 0)
  glow.scale.set(3.4, 3.4, 1)
  const under = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.9).rotateX(-Math.PI / 2).translate(0, 0.03, 0), new THREE.MeshBasicMaterial({ map: softDot('0,0,0', 0.8), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
  group.add(lamp, glow, under)
  group.scale.setScalar(SCALE)
  return { group, flash(ms) { const on = Math.floor(ms / 220) % 2 === 0; glow.visible = on; lamp.material.color.set(on ? '#ffd27a' : '#b36a00') } }
}
