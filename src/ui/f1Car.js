// The Formula One car, made in code: sculpted bodywork, wings with real
// sections, suspension, halo and driver. The Car page (Car3D.jsx) and the race
// (raceCar.js) both draw it, with the paint of `carPaint` below.
//
// Units are metres: the nose points along +x, y is up, z is across, and the
// wheels stand on y = 0. Every corner carries a `kind`, which tells the paint
// what it is looking at.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const PAINT = 0, CARBON = 1, ACCENT = 2, METAL = 3, GLASS = 4, RUBBER = 5, LAMP = 6, PLAIN = 7, BAND = 8, RIM = 9
export const WHEELS = [[1.72, 0.8, 0.31], [1.72, -0.8, 0.31], [-1.72, 0.78, 0.4], [-1.72, -0.78, 0.4]] // along, across, how wide
export const RADIUS = 0.365
const SIDES = [-1, 1]

// ---- Shapes ----

// Keeps where the corners are and which way they face, and says what they are.
export function tag(g, kind) {
  const q = g.index ? g.toNonIndexed() : g
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k)
  q.setAttribute('kind', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count).fill(kind), 1))
  return q
}

// A curve through a row of number lists, `n` steps between each pair.
function curve(rows, n) {
  const out = []
  const at = (i) => rows[Math.max(0, Math.min(rows.length - 1, i))]
  for (let i = 0; i < rows.length - 1; i++) for (let s = 0; s < n; s++) {
    const t = s / n
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)))
  }
  out.push([...rows.at(-1)])
  return out
}

// A closed skin over rings of points, all of the same number.
function skin(rings, { caps = true } = {}) {
  const around = rings[0].length
  const pos = rings.flat(2)
  const index = []
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < around; j++) {
    const n = (j + 1) % around
    const [a, b, c, d] = [k * around + j, k * around + n, (k + 1) * around + j, (k + 1) * around + n]
    index.push(a, b, c, b, d, c)
  }
  if (caps) for (const [k, flip] of [[0, false], [rings.length - 1, true]]) {
    // An end of its own, so its edge stays crisp.
    const from = pos.length / 3
    const mid = [0, 1, 2].map((x) => rings[k].reduce((s, p) => s + p[x], 0) / around)
    pos.push(...rings[k].flat(), ...mid)
    for (let j = 0; j < around; j++) { const [a, b, c] = [from + j, from + ((j + 1) % around), from + around]; index.push(...(flip ? [a, b, c] : [b, a, c])) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  // Which way the rings run decides which side is out: put it right by volume.
  let v = 0
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => index[i + k] * 3)
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])
  }
  if (v < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
  g.computeVertexNormals()
  return g
}

// Bodywork through sections `[x, half width, bottom, top, z, squareness above,
// squareness below, undercut]`, smoothly from one to the next.
function hull(sections, { fine = 1, around = 24 } = {}) {
  const full = sections.map(([x, w, b, t, z = 0, up = 2.4, down = 3.4, cut = 0]) => [x, w, b, t, z, up, down, cut])
  const n = Math.round(around * fine)
  const pow = (v, e) => Math.sign(v) * Math.abs(v) ** (2 / e)
  return skin(curve(full, Math.max(2, Math.round(3 * fine))).map(([x, w, b, t, z, up, down, cut]) => Array.from({ length: n }, (_, j) => {
    const a = (j / n) * Math.PI * 2
    const e = Math.sin(a) > 0 ? up : down
    const sy = pow(Math.sin(a), e)
    const wide = w * (sy < 0 ? 1 - cut * Math.abs(sy) ** 1.3 : 1)
    return [x, (b + t) / 2 + (sy * (t - b)) / 2, z + pow(Math.cos(a), e) * wide]
  })))
}

// A wing: `[z, leading edge x, its height, chord, angle]` along the span, with a
// rounded nose and a thin tail.
const SECTION = [[0, 0], [0.04, 0.05], [0.18, 0.085], [0.5, 0.07], [1, 0.012], [1, -0.006], [0.5, -0.01], [0.18, -0.035], [0.04, -0.035]]
function wing(span, { fine = 1, thick = 1 } = {}) {
  return skin(curve(span, Math.max(2, Math.round(3 * fine))).map(([z, x, y, c, a]) => SECTION.map(([u, v]) => {
    const dx = -u * c, dy = v * c * thick
    return [x + dx * Math.cos(a) + dy * Math.sin(a), y - dx * Math.sin(a) + dy * Math.cos(a), z]
  })))
}

// A plate cut to a smooth outline `[x, y]`, standing at `z`; `lean(x, y)` bends it out.
function panel(outline, z, { thick = 0.016, fine = 1, lean = () => 0 } = {}) {
  const shape = new THREE.Shape(new THREE.SplineCurve(outline.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(Math.round(outline.length * 3 * fine)))
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, steps: 1 }).translate(0, 0, z - thick / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + lean(p.getX(i), p.getY(i)))
  g.computeVertexNormals()
  return g
}

const tube = (points, r, fine = 1, around = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), Math.round(points.length * 4 * fine), r, Math.round(around * fine))

// A suspension arm, flattened to slip through the air.
function arm(a, b, r = 0.03) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
  const l = from.distanceTo(to)
  const g = new THREE.CylinderGeometry(r * 0.8, r, l, 8).scale(1, 1, 0.32).translate(0, l / 2, 0)
  // Its flat side level, its length from one point to the other.
  const up = to.clone().sub(from).normalize()
  const x = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize()
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(x, up, new THREE.Vector3().crossVectors(x, up))).translate(...a)
}
const box = (w, h, d, x, y, z, rz = 0) => new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z)

// ---- The car ----

// Every part as `{ area, g }`, by the rating it belongs to (carParts.js), with
// more of them the higher its tier. `fine` is how closely curves are followed.
export function carParts({ tiers = {}, fine = 1 } = {}) {
  const t = { aero: 3, chassis: 2, tyreCare: 3, reliability: 2, ...tiers }
  const list = { aero: [], chassis: [], tyreCare: [], reliability: [], power: [], rest: [] }
  const put = (area, kind, ...shapes) => { for (const g of shapes) list[area].push(tag(g, kind)) }
  const slim = 1 - 0.035 * t.chassis

  // Nose, cockpit and engine cover: one long skin from the wing to the gearbox.
  put('chassis', PAINT, hull([
    [3.0, 0.035, 0.2, 0.27], [2.93, 0.085, 0.175, 0.31], [2.7, 0.125, 0.18, 0.375], [2.25, 0.165, 0.21, 0.465, 0, 2.6], [1.72, 0.205, 0.24, 0.555, 0, 2.8], [1.2, 0.265, 0.2, 0.62, 0, 2.8],
    [0.8, 0.325, 0.15, 0.655, 0, 2.8], [0.35, 0.345, 0.12, 0.665, 0, 2.7], [-0.1, 0.335, 0.12, 0.7, 0, 2.4], [-0.55, 0.3 * slim, 0.13, 0.745, 0, 2.1], [-1.05, 0.235 * slim, 0.15, 0.695, 0, 2], [-1.6, 0.155 * slim, 0.19, 0.57, 0, 2], [-2.1, 0.095, 0.25, 0.46], [-2.38, 0.07, 0.29, 0.41],
  ], { fine, around: 28 }))
  // The cockpit's sides, and the headrest behind the driver.
  for (const s of SIDES) put('chassis', PAINT, hull([[0.86, 0.02, 0.6, 0.64, s * 0.24], [0.6, 0.05, 0.6, 0.72, s * 0.27], [0.2, 0.06, 0.6, 0.775, s * 0.265], [-0.1, 0.07, 0.6, 0.82, s * 0.21], [-0.3, 0.05, 0.62, 0.84, s * 0.12]], { fine, around: 12 }))
  // Sidepods: high mouths, cut away underneath, washing down to the floor.
  for (const s of SIDES) put('chassis', PAINT, hull([
    [0.74, 0.16 * slim, 0.44, 0.635, s * 0.5, 3.6, 3], [0.66, 0.205 * slim, 0.385, 0.66, s * 0.515, 3.4, 3, 0.2], [0.35, 0.25 * slim, 0.29, 0.672, s * 0.52, 3.2, 3, 0.5], [-0.1, 0.265 * slim, 0.2, 0.65, s * 0.51, 3, 3, 0.55],
    [-0.6, 0.235 * slim, 0.14, 0.56, s * 0.47, 2.8, 3, 0.4], [-1.1, 0.175 * slim, 0.12, 0.4, s * 0.41, 2.5, 3, 0.2], [-1.5, 0.115, 0.115, 0.25, s * 0.35], [-1.78, 0.05, 0.11, 0.16, s * 0.31],
  ], { fine, around: 22 }))
  // The fin down the spine.
  put('chassis', PAINT, panel([[-0.72, 0.84], [-1.1, 0.935], [-1.7, 0.915], [-2.12, 0.86], [-2.16, 0.62], [-2.1, 0.44], [-1.5, 0.56], [-0.9, 0.7], [-0.72, 0.84]], 0, { thick: 0.014, fine }))
  if (t.chassis >= 3) put('chassis', CARBON, wing([[-0.3, -1.98, 0.955, 0.1, 0.18], [0, -1.96, 0.95, 0.12, 0.18], [0.3, -1.98, 0.955, 0.1, 0.18]], { fine }))

  // Power: the airbox over the driver's head, and what comes out at the back.
  put('power', PAINT, hull([[0.0, 0.085, 0.8, 0.985, 0, 2.2, 2.4], [-0.06, 0.125, 0.76, 1.015, 0, 2.2, 2.4], [-0.35, 0.14, 0.68, 1.0, 0, 2.1, 2.4], [-0.8, 0.105, 0.62, 0.91, 0, 2], [-1.35, 0.055, 0.5, 0.76, 0, 2], [-1.9, 0.02, 0.4, 0.58, 0, 2]], { fine, around: 18 }))
  put('power', GLASS, new THREE.CircleGeometry(0.078, Math.round(18 * fine)).scale(1, 1.08, 1).rotateY(Math.PI / 2).translate(0.006, 0.895, 0))
  put('power', METAL, new THREE.CylinderGeometry(0.062, 0.07, 0.3, Math.round(14 * fine), 1, true).rotateZ(Math.PI / 2).translate(-2.45, 0.4, 0), new THREE.TorusGeometry(0.064, 0.008, 6, Math.round(16 * fine)).rotateY(Math.PI / 2).translate(-2.6, 0.4, 0))
  put('power', GLASS, new THREE.CircleGeometry(0.06, Math.round(14 * fine)).rotateY(-Math.PI / 2).translate(-2.54, 0.4, 0))

  // Reliability: the mouths of the sidepods, louvres on top, gills in the cover.
  for (const s of SIDES) {
    const mouth = new THREE.Shape()
    const [w, h, r] = [0.125 * slim, 0.075, 0.05]
    mouth.moveTo(-w + r, -h); mouth.lineTo(w - r, -h); mouth.quadraticCurveTo(w, -h, w, -h + r); mouth.lineTo(w, h - r); mouth.quadraticCurveTo(w, h, w - r, h); mouth.lineTo(-w + r, h); mouth.quadraticCurveTo(-w, h, -w, h - r); mouth.lineTo(-w, -h + r); mouth.quadraticCurveTo(-w, -h, -w + r, -h)
    put('reliability', GLASS, new THREE.ShapeGeometry(mouth, Math.round(4 * fine)).rotateY(Math.PI / 2).translate(0.746, 0.54, s * 0.5))
    const louvres = 3 + 2 * Math.min(3, t.reliability)
    for (let i = 0; i < louvres; i++) put('reliability', GLASS, box(0.045, 0.012, 0.19 - i * 0.008, 0.12 - i * 0.085, 0.671 - i * 0.0055 - i * i * 0.0014, s * 0.51, 0.1 + i * 0.03))
    if (t.reliability >= 2) for (let i = 0; i < 3; i++) put('reliability', GLASS, box(0.03, 0.11 - i * 0.015, 0.01, -0.85 - i * 0.075, 0.62 - i * 0.03, s * (0.232 - i * 0.012) * slim, 0.35))
  }

  // Aero. The floor: a fence of vanes in front, an edge that curls up, a diffuser.
  const edge = [[1.32, 0.2], [1.2, 0.36], [0.95, 0.62], [0.6, 0.74], [0.1, 0.775], [-0.7, 0.77], [-1.15, 0.7], [-1.35, 0.53], [-1.7, 0.5], [-2.0, 0.5]]
  const floor = new THREE.Shape(new THREE.SplineCurve([...edge, ...edge.map(([x, z]) => [x, -z]).reverse()].map((p) => new THREE.Vector2(...p))).getPoints(Math.round(44 * fine)))
  put('aero', CARBON, new THREE.ExtrudeGeometry(floor, { depth: 0.018, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.108, 0), box(2.7, 0.035, 0.32, -0.3, 0.075, 0))
  for (const s of SIDES) {
    put('aero', CARBON, wing([[s * 0.77, 0.45, 0.125, 1.1, 0.0]].concat([[s * 0.8, 0.42, 0.15, 1.05, 0.0]]), { fine, thick: 0.1 }))
    const vanes = 1 + Math.min(3, t.aero)
    for (let i = 0; i < vanes; i++) put('aero', CARBON, panel([[1.28 - i * 0.05, 0.1], [1.22 - i * 0.05, 0.27 - i * 0.02], [0.96 - i * 0.05, 0.24 - i * 0.02], [0.9 - i * 0.05, 0.1], [1.28 - i * 0.05, 0.1]], s * (0.3 + i * 0.11), { fine, lean: (x) => s * (1.28 - x) * 0.28 }))
    if (t.aero >= 2) put('aero', ACCENT, wing([[s * 0.735, -0.45, 0.13, 0.62, -0.02], [s * 0.8, -0.5, 0.165, 0.56, 0.02]], { fine, thick: 0.2 }))
  }
  put('aero', CARBON, skin([[-1.75, 0.1, 0.13, 0.5], [-2.1, 0.16, 0.19, 0.5], [-2.42, 0.29, 0.31, 0.49]].map(([x, b, y, w]) => [[x, b, -w], [x, b, w], [x, y, w], [x, y, -w]])))
  for (const z of t.aero >= 3 ? [-0.48, -0.3, -0.12, 0.12, 0.3, 0.48] : [-0.48, -0.2, 0.2, 0.48]) put('aero', CARBON, panel([[-1.8, 0.09], [-2.1, 0.13], [-2.44, 0.31], [-2.44, 0.1], [-1.8, 0.07], [-1.8, 0.09]], z, { thick: 0.012, fine }))
  // The front wing: a main plane under the nose, then flaps from its sides to the tips.
  put('aero', CARBON, wing([[-0.94, 2.84, 0.125, 0.3, 0.07], [-0.62, 2.96, 0.105, 0.33, 0.08], [-0.25, 3.1, 0.125, 0.33, 0.05], [0, 3.15, 0.14, 0.33, 0.02], [0.25, 3.1, 0.125, 0.33, 0.05], [0.62, 2.96, 0.105, 0.33, 0.08], [0.94, 2.84, 0.125, 0.3, 0.07]], { fine }))
  const flaps = [[PAINT, 0, 0.15, 0.22], [ACCENT, 0.155, 0.19, 0.36], [CARBON, 0.29, 0.25, 0.52]].slice(0, 1 + Math.min(2, t.aero))
  for (const s of SIDES) {
    flaps.forEach(([kind, back, up, a], i) => put('aero', kind, wing([[s * 0.1, 2.9 - back * 0.92, up + 0.02, 0.19 - i * 0.03, a * 0.7], [s * 0.35, 2.83 - back, up - 0.01, 0.2 - i * 0.03, a], [s * 0.65, 2.72 - back, up, 0.19 - i * 0.03, a], [s * 0.93, 2.59 - back, up + 0.03, 0.155 - i * 0.025, a * 0.8]], { fine })))
    put('aero', PAINT, panel([[2.92, 0.09], [2.86, 0.2], [2.68, 0.33], [2.36, 0.36], [2.3, 0.22], [2.34, 0.08], [2.65, 0.07], [2.92, 0.09]], s * 0.945, { fine, lean: (x, y) => s * ((2.92 - x) * 0.06 - (y - 0.09) * 0.12) }))
    if (t.aero >= 3) put('aero', ACCENT, wing([[s * 0.95, 2.7, 0.24, 0.24, 0.12], [s * 1.0, 2.66, 0.255, 0.2, 0.12]], { fine }))
    for (const z of [0.52]) put('aero', METAL, box(0.2, 0.03, 0.008, 2.68, 0.2, s * z, -0.3))
  }
  // The rear wing: a dipped main plane, a flap, plates that roll over at the top, and a beam below.
  put('aero', CARBON, wing([[-0.5, -2.2, 0.875, 0.32, 0.2], [-0.3, -2.18, 0.84, 0.33, 0.19], [0, -2.16, 0.815, 0.34, 0.17], [0.3, -2.18, 0.84, 0.33, 0.19], [0.5, -2.2, 0.875, 0.32, 0.2]], { fine }))
  put('aero', PAINT, wing([[-0.5, -2.47, 0.935, 0.22, 0.62], [0, -2.45, 0.905, 0.23, 0.62], [0.5, -2.47, 0.935, 0.22, 0.62]], { fine }))
  if (t.aero >= 3) put('aero', ACCENT, box(0.012, 0.035, 0.94, -2.65, 1.055, 0))
  put('aero', CARBON, wing([[-0.46, -2.22, 0.42, 0.2, 0.25], [0, -2.2, 0.4, 0.2, 0.25], [0.46, -2.22, 0.42, 0.2, 0.25]], { fine }), wing([[-0.46, -2.38, 0.49, 0.15, 0.5], [0, -2.36, 0.47, 0.15, 0.5], [0.46, -2.38, 0.49, 0.15, 0.5]], { fine }), box(0.2, 0.05, 0.05, -2.42, 0.96, 0))
  for (const s of SIDES) {
    put('aero', PAINT, panel([[-2.12, 0.8], [-2.13, 0.95], [-2.24, 1.03], [-2.5, 1.06], [-2.7, 1.045], [-2.7, 0.8], [-2.62, 0.55], [-2.52, 0.3], [-2.3, 0.26], [-2.24, 0.45], [-2.16, 0.65], [-2.12, 0.8]], s * 0.512, { fine, lean: (x, y) => -s * Math.max(0, y - 0.93) ** 2 * 2.4 }))
    put('aero', CARBON, tube([[-2.08, 0.5, s * 0.09], [-2.02, 0.78, s * 0.09], [-2.12, 0.93, s * 0.09], [-2.26, 0.9, s * 0.09]], 0.014, fine))
  }
  put('aero', LAMP, box(0.03, 0.13, 0.07, -2.62, 0.53, 0), ...SIDES.map((s) => box(0.02, 0.16, 0.016, -2.71, 0.78, s * 0.512)))
  put('aero', CARBON, box(0.24, 0.15, 0.09, -2.49, 0.53, 0))

  // Tyre Care: the arms to each wheel, brake ducts, and wings over the front tyres.
  for (const s of SIDES) {
    for (const [x, inner, w, up] of [[1.72, 0.17, 0.65, 0.52], [-1.72, 0.12, 0.58, 0.48]]) {
      const [z, zi] = [s * w, s * inner]
      const r = 0.026 + 0.004 * t.tyreCare
      put('tyreCare', CARBON, arm([x - 0.32, up, zi], [x - 0.02, 0.5, z], r), arm([x + 0.24, up - 0.02, zi], [x + 0.02, 0.5, z], r), arm([x - 0.34, 0.24, zi], [x - 0.02, 0.23, z], r), arm([x + 0.3, 0.22, zi], [x + 0.02, 0.23, z], r), arm([x + 0.03, 0.26, s * (w - 0.03)], [x - 0.04, up + 0.02, zi], r * 0.8), arm([x + 0.13, 0.36, zi], [x + 0.13, 0.36, z], r * 0.7))
      if (t.tyreCare >= 1) put('tyreCare', CARBON, new THREE.CylinderGeometry(0.19, 0.225, 0.09, Math.round(18 * fine)).rotateX((s * Math.PI) / 2).translate(x, RADIUS, s * (w + 0.0)))
    }
    if (t.tyreCare >= 2) put('tyreCare', CARBON, wing([[s * 0.655, 1.98, 0.735, 0.44, -0.12], [s * 0.72, 1.98, 0.765, 0.46, -0.12], [s * 0.82, 1.97, 0.77, 0.4, -0.12]], { fine, thick: 0.35 }), arm([1.72, 0.6, s * 0.64], [1.72, 0.745, s * 0.66], 0.03))
  }

  // The driver, the halo, mirrors and the camera on top.
  put('rest', ACCENT, new THREE.SphereGeometry(0.15, Math.round(18 * fine), Math.round(14 * fine)).scale(1.16, 1.02, 0.92).translate(0.25, 0.8, 0))
  put('rest', GLASS, new THREE.SphereGeometry(0.153, Math.round(16 * fine), Math.round(8 * fine), Math.PI * 0.68, Math.PI * 0.64, 1.18, 0.62).scale(1.17, 1.02, 0.94).translate(0.252, 0.8, 0))
  put('rest', PLAIN, hull([[0.3, 0.2, 0.5, 0.66], [0.15, 0.24, 0.5, 0.7], [0.0, 0.2, 0.5, 0.7]], { fine, around: 12 }))
  put('rest', CARBON, tube([[-0.2, 0.84, -0.24], [0.05, 0.9, -0.285], [0.4, 0.94, -0.265], [0.66, 0.945, -0.17], [0.76, 0.945, 0], [0.66, 0.945, 0.17], [0.4, 0.94, 0.265], [0.05, 0.9, 0.285], [-0.2, 0.84, 0.24]], 0.03, fine, 8), arm([0.76, 0.945, 0], [1.02, 0.62, 0], 0.045))
  for (const s of SIDES) {
    put('rest', ACCENT, hull([[0.86, 0.05, 0.69, 0.725, s * 0.5], [0.8, 0.085, 0.675, 0.745, s * 0.5], [0.74, 0.085, 0.675, 0.745, s * 0.5]], { fine, around: 12 }))
    put('rest', GLASS, box(0.004, 0.05, 0.14, 0.738, 0.71, s * 0.5))
    put('rest', CARBON, arm([0.8, 0.69, s * 0.46], [0.74, 0.6, s * 0.3], 0.018))
  }
  put('rest', CARBON, box(0.05, 0.17, 0.02, 0.62, 0.66, 0), box(0.02, 0.1, 0.02, -0.16, 1.05, 0), box(0.02, 0.09, 0.012, 1.5, 0.62, 0))
  put('rest', BAND, box(0.12, 0.045, 0.2, -0.15, 1.09, 0))
  return Object.entries(list).filter(([, g]) => g.length).map(([area, g]) => ({ area: area === 'rest' ? null : area, g: mergeGeometries(g) }))
}

// A wheel a metre wide with its axle along z, for scaling to size: a rounded
// tyre with its coloured band, and a dished rim.
export function wheelShape(fine = 1) {
  const around = Math.round(28 * fine)
  const lathe = (profile) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), around).rotateX(Math.PI / 2)
  const both = (f) => [1, -1].map((s) => { const g = f(); if (s < 0) g.rotateY(Math.PI); return g })
  const tyre = lathe([[0.236, -0.47], [0.262, -0.5], [0.3, -0.505], [0.335, -0.48], [0.356, -0.42], [RADIUS, -0.33], [RADIUS, 0.33], [0.356, 0.42], [0.335, 0.48], [0.3, 0.505], [0.262, 0.5], [0.236, 0.47]])
  const face = both(() => lathe([[0.238, 0.47], [0.228, 0.45], [0.215, 0.36], [0.12, 0.33], [0.06, 0.37], [0.045, 0.42], [0.001, 0.42]].map(([r, y]) => [r, y])))
  const spokes = both(() => mergeGeometries(Array.from({ length: 7 }, (_, k) => new THREE.BoxGeometry(0.17, 0.026, 0.05).translate(0.135, 0, 0.385).rotateZ((k / 7) * Math.PI * 2))))
  const ring = both(() => new THREE.RingGeometry(0.272, 0.322, around).translate(0, 0, 0.508))
  return mergeGeometries([tag(tyre, RUBBER), ...face.map((g) => tag(g, RIM)), ...spokes.map((g) => tag(g, METAL)), ...ring.map((g) => tag(g, BAND))])
}

// ---- Paint ----

// Lacquer over the team's colours, carbon weave, rubber and metal in one
// material. The pattern is worked out from where on the car a point is, so it is
// crisp from any distance. Six liveries: `style` picks one.
//
// Drawn many times over (raceCar.js) each copy has `second` and `style` of its own
// and its cell of `names`. On the Car page they are uniforms, and so is `show`,
// how much of a part is built: from 0, only a drawing in light, to 1.
const LIVERY = /* glsl */`
  float edge(float d) { float w = fwidth(d) * 0.8 + 1e-5; return smoothstep(-w, w, d); }
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // How much of the second colour is at a point: x, and how much bare carbon: y.
  vec2 livery(vec3 p, float style) {
    float az = abs(p.z);
    float low = 1.0 - edge(p.y - 0.19 - 0.035 * sin(p.x * 1.6 + 0.6) - 0.05 * smoothstep(0.4, -1.4, p.x));
    float second = 0.0;
    float carbon = low;
    float s = floor(style + 0.5);
    if (s < 0.5) {
      // A blade across the back, and two pinstripes ahead of it.
      float d = -p.x - 0.62 + (p.y - 0.5) * 1.5;
      second = edge(d) + (edge(d + 0.16) - edge(d + 0.1)) + (edge(d + 0.27) - edge(d + 0.24));
      second = max(second, edge(p.x - 2.62));
    } else if (s < 1.5) {
      // A stripe from the tip of the nose down the spine.
      float w = 0.055 + 0.035 * smoothstep(2.6, 0.4, p.x);
      second = 1.0 - edge(az - w);
      second *= 1.0 - (edge(az - w * 0.62) - edge(az - w * 0.5));
      second = max(second, edge(-p.x - 2.1));
    } else if (s < 2.5) {
      // Dark below a rising line, with the second colour along it.
      float d = 0.335 + 0.1 * smoothstep(0.9, -1.2, p.x) + 0.05 * smoothstep(1.4, 2.8, p.x) - 0.12 * smoothstep(1.6, 2.9, p.x) - p.y;
      carbon = max(low, edge(d));
      second = edge(d + 0.045) - edge(d);
      second = max(second, edge(-p.x - 2.1));
    } else if (s < 3.5) {
      // Chevrons, thinning towards the nose.
      float u = p.x + 0.55 - az * 0.9 - (p.y - 0.4) * 0.5;
      float k = u * 2.6;
      float thick = clamp(0.62 - 0.17 * (u + 0.9), 0.0, 0.92);
      second = edge(thick - fract(k)) * (1.0 - edge(u - 2.6));
      second = max(second, edge(-u - 1.15));
    } else if (s < 4.5) {
      // Two halves, meeting behind the cockpit in a sweep.
      float d = p.x - 0.15 - 0.22 * sin(p.y * 7.0) + (p.y - 0.4) * 0.8;
      second = edge(d) * (1.0 - edge(p.x - 2.45));
      second = max(second, edge(d + 0.12) - edge(d + 0.06));
    } else {
      // Dots that grow until they run together at the back.
      vec2 q = vec2(p.x + p.y * 0.35, abs(p.y) + az * 0.8) * 22.0;
      float grow = clamp((0.25 - p.x) / 1.7, 0.0, 1.0);
      second = edge(grow * 0.82 - length(fract(q) - 0.5));
      second = max(second, edge(-p.x - 1.75));
    }
    return vec2(clamp(second, 0.0, 1.0) * (1.0 - carbon), carbon);
  }
  vec3 weave(vec3 p) {
    vec2 q = (vec2(p.x, p.y + p.z)) * 90.0;
    float fade = 1.0 - smoothstep(0.25, 0.9, fwidth(q.x) + fwidth(q.y));
    float c = mod(floor(q.x) + floor(q.y), 2.0);
    return vec3(0.018, 0.02, 0.024) * (1.0 + (c - 0.5) * 0.9 * fade);
  }`

export function carPaint({ instanced = false, wheels = false, second = '#ffffff', style = 0, names = null, night = 0 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide })
  const u = { second: { value: new THREE.Color(second) }, style: { value: style }, show: { value: 1 }, lit: { value: new THREE.Color(0, 0, 0) }, dull: { value: 0 }, lamp: { value: 1 }, clock: { value: 0 }, names: { value: names }, night: { value: night }, blur: { value: 0 } }
  m.userData.u = u
  m.defines = { ...m.defines, ...(instanced ? { MANY: '' } : {}), ...(wheels ? { WHEELS: '' } : {}), ...(names ? { NAMES: '' } : {}) }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float kind; varying float vKind; varying vec3 vAt; varying vec3 vOut;
        #ifdef MANY
          attribute vec3 second; attribute vec2 dress; varying vec3 vSecond; varying vec2 vDress;
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vKind = kind; vAt = position; vOut = normal;
        #ifdef MANY
          vSecond = second; vDress = dress;
        #endif`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vKind; varying vec3 vAt; varying vec3 vOut;
        #ifdef MANY
          varying vec3 vSecond; varying vec2 vDress;
        #else
          uniform vec3 second; uniform float style;
        #endif
        uniform float show, dull, lamp, clock, night; uniform vec3 lit; uniform sampler2D names;
        float gLacquer; float gRough; float gMetal; vec3 gGlow;
        ${LIVERY}`)
      .replace('#include <color_fragment>', /* glsl */`
        vec3 body = diffuse;
        #ifdef USE_COLOR
          body *= vColor.rgb;
        #endif
        #ifdef MANY
          vec3 other = vSecond; float look = vDress.x;
        #else
          vec3 other = second; float look = style;
        #endif
        float k = floor(vKind + 0.5);
        gLacquer = 0.0; gRough = 0.5; gMetal = 0.0; gGlow = vec3(0.0);
        vec3 col = vec3(0.02);
        if (k < 0.5 || k == 7.0 || k == 2.0) {
          vec2 l = k < 0.5 ? livery(vAt, look) : vec2(k == 2.0 ? 1.0 : 0.0, 0.0);
          col = mix(body, other, l.x);
          // The hole the driver sits in.
          float hole = k < 0.5 ? edge(1.0 - length(vec2((vAt.x - 0.4) / 0.43, vAt.z / 0.225))) * step(0.6, vAt.y) * step(0.3, vOut.y) * step(vAt.y, 0.74) : 0.0;
          col = mix(col, weave(vAt), max(l.y, hole));
          gLacquer = 1.0 - 0.75 * max(l.y, hole);
          gRough = mix(0.32, 0.55, l.y);
          gMetal = 0.25 * (1.0 - l.y);
          #ifdef NAMES
            if (k < 0.5) {
              // Names, laid on from the side and from above.
              vec4 at = vec4(0.0); float side = sign(vOut.z);
              vec3 p = vAt;
              #ifdef MANY
                if (abs(p.z) < 0.03 && p.y > 0.6) at = vec4((p.x + 1.98) / 0.72, (p.y - 0.64) / 0.24, 0.0, 1.0);
                else if (vOut.y > 0.55 && p.x > 1.45 && abs(p.z) < 0.16) { at = vec4((p.z + 0.13) / 0.26, (p.x - 1.75) / 0.24, 1.0, 1.0); side = 1.0; }
                if (at.w > 0.0 && at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
                  float cu = side > 0.0 ? at.x : 1.0 - at.x;
                  vec2 cell = vec2(mod(vDress.y, 4.0), floor(vDress.y / 4.0));
                  float ink = texture2D(names, vec2((cell.x + cu) / 4.0, 1.0 - (cell.y + 1.0 - at.y) / 8.0)).r;
                  vec3 under = mix(body, other, l.x);
                  float bright = dot(under, vec3(0.3, 0.6, 0.1));
                  col = mix(col, bright > 0.32 ? vec3(0.01) : vec3(0.95), ink);
                }
              #else
                // Rows of the picture from the top: sidepods, rear wing, nose, front wing.
                float row = -1.0; vec2 q = vec2(0.0);
                if (abs(p.z) > 0.36 && abs(p.z) < 0.85 && abs(vOut.z) > 0.32 && p.x > -0.95 && p.x < 0.55) { row = 0.0; q = vec2((p.x + 0.86) / 1.34, (p.y - 0.33) / 0.24); }
                else if (abs(p.z) > 0.46 && p.x < -2.1) { row = 1.0; q = vec2((p.x + 2.68) / 0.52, (p.y - 0.88) / 0.12); }
                else if (abs(p.z) > 0.9 && p.x > 2.2) { row = 3.0; q = vec2((p.x - 2.33) / 0.52, (p.y - 0.13) / 0.12); }
                else if (vOut.y > 0.5 && p.x > 1.3 && p.x < 2.7 && abs(p.z) < 0.16) { row = 2.0; q = vec2((p.x - 1.42) / 1.0, (0.1 - p.z) / 0.2); side = 1.0; }
                if (row >= 0.0 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
                  if (side < 0.0) q.x = 1.0 - q.x;
                  vec4 ink = texture2D(names, vec2(q.x, 1.0 - (row + 1.0 - q.y) / 4.0));
                  vec3 under = mix(col, vec3(0.02), l.y);
                  col = mix(col, dot(under, vec3(0.3, 0.6, 0.1)) > 0.32 ? vec3(0.01) : vec3(0.96), ink.r);
                }
              #endif
            }
          #endif
          // A few seams, where the panels meet.
          if (k < 0.5) {
            float seam = min(min(abs(vAt.x - 0.92), abs(vAt.x + 0.36)), abs(vAt.x - 1.98));
            col *= mix(1.0, 0.35, (1.0 - smoothstep(0.0, 0.004 + fwidth(vAt.x), seam)) * step(abs(vAt.z), 0.36) * (1.0 - smoothstep(0.004, 0.02, fwidth(vAt.x))));
          }
        } else if (k == 1.0) { col = weave(vAt); gLacquer = 0.55; gRough = 0.42; gMetal = 0.2; }
        else if (k == 3.0) { col = vec3(0.55, 0.57, 0.6); gRough = 0.28; gMetal = 0.9; }
        else if (k == 4.0) { col = vec3(0.006, 0.007, 0.01); gRough = 0.08; gLacquer = 1.0; }
        else if (k == 5.0) {
          float r = length(vAt.xy);
          col = vec3(0.016, 0.016, 0.018); gRough = 0.88;
          // Fine lettering round the sidewall, only a hint of it.
          float side = step(0.4, abs(vAt.z)) * smoothstep(0.327, 0.33, r) * (1.0 - smoothstep(0.342, 0.345, r));
          col += side * step(0.5, fract(atan(vAt.y, vAt.x) * 3.5)) * 0.05;
        }
        else if (k == 6.0) { col = vec3(0.25, 0.0, 0.01); gGlow = vec3(3.6, 0.05, 0.08) * lamp; }
        else if (k == 8.0) {
          col = body; gRough = 0.7; gGlow = body * 0.05;
          #ifdef WHEELS
            // Broken into the maker's lettering as it goes round.
            float turn = atan(vAt.y, vAt.x);
            if (abs(abs(turn) - 1.5708) < 0.34) discard;
          #endif
        }
        else if (k == 9.0) { col = vec3(0.03, 0.032, 0.036); gRough = 0.38; gMetal = 0.6; }
        // Less light gets underneath and into the corners.
        #ifndef WHEELS
          float shut = mix(0.5, 1.0, smoothstep(0.02, 0.34, vAt.y + max(0.0, abs(vAt.x) - 1.9)));
          col *= shut;
        #endif
        col = mix(col, vec3(dot(col, vec3(0.3, 0.6, 0.1)) * 0.5 + 0.06), dull);
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(gRough, 0.8, dull);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.clearcoat *= gLacquer * (1.0 - dull);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += gGlow + lit * (0.1 + 1.6 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.4));`)
      .replace('#include <opaque_fragment>', /* glsl */`
        #ifndef MANY
          if (show < 0.999) {
            // Not made yet: a drawing in light, filling in from the ground up.
            float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.6);
            float lines = 0.5 + 0.5 * sin(vAt.y * 260.0 - clock * 5.0);
            vec3 ink = mix(vec3(0.15, 0.65, 1.0), second, 0.25);
            float top = mix(-0.05, 1.15, show);
            float built = show > 0.001 ? 1.0 - smoothstep(top - 0.004, top, vAt.y) : 0.0;
            float front = show > 0.001 ? exp(-abs(vAt.y - top) * 60.0) : 0.0;
            vec3 ghost = ink * (0.12 + 1.5 * rim + 0.12 * lines);
            outgoingLight = mix(ghost, outgoingLight, built) + ink * front * 3.0;
            diffuseColor.a = mix(0.1 + 0.75 * rim + 0.1 * lines, 1.0, max(built, front));
          }
        #endif
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => `f1-${instanced}-${wheels}-${!!names}`
  return m
}
