// The racing cars in the 3D view (trackScene.js has the circuit): the car of
// f1Car.js drawn many times, each in its team's livery with its driver's
// letters on it, wheels that turn and steer with their tyre's colour on the
// sidewall, and a shadow that falls the way the sun does.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { carPaint, carParts, wheelShape, RADIUS, WHEELS } from './f1Car.js'
import { block, canvasTexture, painted, softDot } from './shapes.js'

export const CAR_LENGTH = 4.3
const SCALE = CAR_LENGTH / 5.6 // the shapes are in metres, for a car 5.6 m long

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
export function buildField(max, ink, { sun, shade = 0.4, fine = 0.7 }) {
  const group = new THREE.Group()
  const over = new THREE.Group() // the labels, drawn on top of the finished picture
  const many = (g, m, n = max) => { const mesh = new THREE.InstancedMesh(g, m, n); mesh.frustumCulled = false; group.add(mesh); return mesh }
  // Each car's letters, in a sheet four across and eight down.
  const sheet = document.createElement('canvas')
  sheet.width = 512
  sheet.height = 512
  const pen = sheet.getContext('2d')
  pen.fillStyle = '#000'
  pen.fillRect(0, 0, 512, 512)
  const names = new THREE.CanvasTexture(sheet)
  names.anisotropy = 4
  const g = mergeGeometries(carParts({ fine }).map((p) => p.g))
  const seconds = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3)
  const dress = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2)
  g.setAttribute('second', seconds)
  g.setAttribute('dress', dress)
  const body = many(g, carPaint({ instanced: true, names }))
  body.receiveShadow = true
  body.material.userData.u.lamp.value = 0.35
  const wheels = many(wheelShape(fine), carPaint({ wheels: true }), max * 4)
  wheels.receiveShadow = true

  // The shadow of a car, squashed on to the road along the sun's rays. The
  // stencil lets each patch of road be darkened only once.
  const flat = new THREE.MeshBasicMaterial({ color: '#05070c', transparent: true, opacity: shade, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, side: THREE.DoubleSide })
  const solid = [block(3.4, 0.45, 0.62, 0, 0.42, 0), block(1.6, 0.3, 0.3, 2.1, 0.33, 0), block(1.9, 0.36, 1.4, -0.3, 0.38, 0), block(1.4, 0.3, 0.2, -0.6, 0.85, 0), block(0.55, 0.06, 1.9, 2.8, 0.18, 0), block(0.5, 0.08, 1.08, -2.42, 0.98, 0), block(0.5, 0.6, 0.05, -2.42, 0.72, 0.54), block(0.5, 0.6, 0.05, -2.42, 0.72, -0.54), ...WHEELS.map(([x, z, w]) => new THREE.CylinderGeometry(RADIUS, RADIUS, w, 10).rotateX(Math.PI / 2).translate(x, RADIUS, z))]
  const cast = many(mergeGeometries(solid.map(plain)), flat)
  cast.renderOrder = 1
  const slant = new THREE.Matrix4().set(1, -sun.x / sun.y, 0, 0, 0, 0, 0, 0, 0, -sun.z / sun.y, 1, 0, 0, 0, 0, 1)
  // And the dark right underneath it.
  const under = many(new THREE.PlaneGeometry(1.3 * 5.6, 0.6 * 5.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot('0,0,0', 0.8), transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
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
  const all = [body, wheels, cast, under]
  for (const p of all) for (let i = 0; i < p.count; i++) p.setMatrixAt(i, nothing)
  for (let i = 0; i < max * 4; i++) wheels.setColorAt(i, c.set('#ffffff'))
  for (let i = 0; i < max; i++) body.setColorAt(i, c.set('#ffffff'))
  return {
    group, over,
    flat: [cast, under], // what lies on the road, and has no place in a mirror
    paint(i, car) {
      const key = `${car.color}|${car.accent}|${car.mark}|${car.code}|${car.tyre}|${car.style}`
      if (dressed[i] === key) return
      dressed[i] = key
      body.setColorAt(i, c.set(car.color))
      c.set(car.mark && car.mark !== car.color ? car.mark : car.accent).toArray(seconds.array, i * 3)
      dress.setXY(i, car.style ?? 0, i)
      for (let k = 0; k < 4; k++) wheels.setColorAt(i * 4 + k, c.set(TYRE_COLORS[car.tyre] ?? '#8b919b'))
      for (const p of [body.instanceColor, wheels.instanceColor, seconds, dress]) p.needsUpdate = true
      const name = `${car.code}|${car.mark}`
      if (labels[i]?.name === name) return
      if (labels[i]) { labels[i].material.map.dispose(); labels[i].material.dispose(); over.remove(labels[i]) }
      const [px, py] = [(i % 4) * 128, Math.floor(i / 4) * 64]
      pen.fillStyle = '#000'
      pen.fillRect(px, py, 128, 64)
      pen.fillStyle = '#fff'
      pen.font = `italic 900 54px 'Archivo Variable', system-ui, sans-serif`
      pen.textAlign = 'center'
      pen.textBaseline = 'middle'
      pen.fillText(car.code, px + 64, py + 35, 118)
      names.needsUpdate = true
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(car.code, car.mark ?? 'rgba(12,14,18,.82)', car.mark ? ink(car.mark) : '#ffffff'), depthTest: false, sizeAttenuation: false, transparent: true, fog: false, toneMapped: false }))
      s.name = name
      s.center.set(0.5, 0)
      s.renderOrder = car.mark ? 12 : 10
      s.visible = false
      over.add(s)
      labels[i] = s
    },
    // `pose`: where the car is and which way it points, how it leans (`roll`,
    // `pitch`), and the turn of its wheels (`steer`, `spin`).
    move(i, pose, size, label) {
      const y = pose.y + 0.23
      const ry = Math.atan2(-pose.hz, pose.hx)
      o.position.set(pose.x, y, pose.z)
      o.rotation.set(pose.roll ?? 0, ry, pose.pitch ?? 0)
      o.scale.setScalar(size * SCALE)
      o.updateMatrix()
      body.setMatrixAt(i, o.matrix)
      o.rotation.set(0, ry, 0)
      o.updateMatrix()
      WHEELS.forEach(([x, z, wide], k) => {
        w.position.set(x, RADIUS, z)
        w.rotation.set(0, k < 2 ? pose.steer ?? 0 : 0, -(pose.spin ?? 0))
        w.scale.set(1, 1, wide)
        w.updateMatrix()
        m.multiplyMatrices(o.matrix, w.matrix)
        wheels.setMatrixAt(i * 4 + k, m)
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
      for (const p of [body, cast, under]) p.setMatrixAt(i, nothing)
      for (let k = 0; k < 4; k++) wheels.setMatrixAt(i * 4 + k, nothing)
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
