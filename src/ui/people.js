// People in 3D, in metres, for the podium and the pit crew: a body of ten parts
// that bend at the joints, dressed in the team's colours, with the face and hair
// the driver has everywhere else (faces.js). They stand on y = 0 and face +z.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { HAIR, SKIN } from './faces.js'

// Colours every triangle of a shape: `paint` is a colour, or gives one for a point.
function dyed(g, paint) {
  const q = g.index ? g.toNonIndexed() : g
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k)
  const p = q.attributes.position
  const out = new Float32Array(p.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < p.count; i += 3) {
    const at = [0, 1, 2].map((k) => (p.getComponent(i, k) + p.getComponent(i + 1, k) + p.getComponent(i + 2, k)) / 3)
    c.set(typeof paint === 'function' ? paint(...at) : paint)
    for (let v = 0; v < 3; v++) c.toArray(out, (i + v) * 3)
  }
  q.setAttribute('color', new THREE.BufferAttribute(out, 3))
  return q
}
const join = (list) => mergeGeometries(list.map(([g, paint]) => dyed(g, paint)))
const ball = (r, x = 1, y = 1, z = 1, a = 18, b = 14) => new THREE.SphereGeometry(r, a, b).scale(x, y, z)
const dark = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getStyle()

// A head looking along +z, its middle at the origin.
function headShape({ skin = 2, hair = 'brown', style = 'short', facial = 'none', glasses = false, joy = 1 } = {}) {
  const tone = SKIN[skin] ?? SKIN[2]
  const top = HAIR[hair] ?? HAIR.brown
  const list = [
    [ball(0.125, 0.92, 1.12, 1, 24, 18), tone],
    [ball(0.096, 0.98, 0.86, 0.94).translate(0, -0.075, 0.014), facial === 'stubble' ? (x, y, z) => (y < -0.075 && z > -0.02 ? dark(tone, 0.72) : tone) : tone],
    [ball(0.02, 0.85, 1.15, 1).translate(0, -0.018, 0.128), dark(tone, 0.95)],
    [new THREE.CylinderGeometry(0.055, 0.062, 0.14, 14).translate(0, -0.16, -0.012), dark(tone, 0.92)],
  ]
  for (const s of [-1, 1]) {
    list.push([ball(0.028, 0.5, 1, 0.8, 10, 8).translate(s * 0.118, -0.012, -0.002), dark(tone, 0.94)])
    list.push([ball(0.025, 1.08, 0.95, 0.5, 14, 12).translate(s * 0.047, 0.02, 0.105), '#f7f7f5'])
    list.push([ball(0.0145, 1, 1.05, 0.6, 12, 10).translate(s * 0.045, 0.02, 0.1158), '#241a14'])
    list.push([new THREE.CapsuleGeometry(0.0062, 0.032, 3, 6).rotateZ(Math.PI / 2 + s * -0.14).translate(s * 0.047, 0.06, 0.111), dark(top, 0.7)])
    if (glasses) list.push([new THREE.TorusGeometry(0.031, 0.0045, 6, 18).translate(s * 0.046, 0.02, 0.124), '#15171c'], [new THREE.BoxGeometry(0.004, 0.006, 0.12).translate(s * 0.112, 0.024, 0.06), '#15171c'])
  }
  // A smile: teeth inside a curve of lip.
  const grin = 0.037 + 0.008 * joy
  list.push([new THREE.CircleGeometry(grin, 16, Math.PI, Math.PI).scale(1, 0.62, 1).rotateX(0.18).translate(0, -0.068, 0.1195), '#ffffff'])
  list.push([new THREE.TorusGeometry(grin, 0.0048, 5, 16, Math.PI).rotateZ(Math.PI).scale(1, 0.62, 1).rotateX(0.18).translate(0, -0.068, 0.119), dark(tone, 0.55)])
  if (['short', 'beard', 'goatee'].includes(facial)) {
    const round = new THREE.SphereGeometry(facial === 'beard' ? 0.108 : 0.101, 20, 12, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44).scale(facial === 'goatee' ? 0.5 : 1, facial === 'beard' ? 1.08 : 0.94, 0.97).translate(0, -0.072, facial === 'goatee' ? 0.026 : 0.016)
    list.push([round, dark(top, 0.85)])
  }
  if (['moustache', 'beard', 'goatee', 'short'].includes(facial)) list.push([new THREE.CapsuleGeometry(0.0085, 0.05, 3, 8).rotateZ(Math.PI / 2).translate(0, -0.05, 0.121), dark(top, 0.8)])
  // Hair: a cap of it, tipped back off the forehead, and what the style adds.
  if (style !== 'bald') {
    const r = { buzz: 0.129, slick: 0.133, receding: 0.131, bun: 0.133 }[style] ?? 0.138
    const cap = (tip, down = 0.56) => new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, Math.PI * down).scale(0.95, 1.1, 1.03).rotateX(-tip).translate(0, 0.008, -0.006)
    list.push([cap(style === 'receding' ? 0.78 : 0.52), top])
    const lump = (x, y, z, s, k = 1) => list.push([ball(s, 1.2 * k, 0.8, 1, 9, 7).translate(x, y, z), top])
    if (style === 'quiff') for (const x of [-0.05, 0, 0.05]) lump(x, 0.13, 0.075, 0.045)
    if (style === 'side') { lump(-0.03, 0.125, 0.07, 0.05, 1.3); lump(0.05, 0.115, 0.066, 0.04) }
    if (style === 'short') for (const x of [-0.045, 0.045]) lump(x, 0.118, 0.07, 0.04)
    if (style === 'curly') for (let k = 0; k < 34; k++) { const y = 1 - (k / 34) * 0.95; const a = k * 2.4; const q = Math.sqrt(1 - y * y); const z = Math.sin(a) * q; if (z < 0.75 || y > 0.55) list.push([ball(0.036, 1, 1, 1, 7, 6).translate(Math.cos(a) * q * 0.125, 0.02 + y * 0.135, z * 0.125 - 0.01), top]) }
    if (style === 'messy') for (let k = 0; k < 16; k++) { const a = k * 2.4; const q = Math.sqrt(k / 16) * 0.1; list.push([new THREE.ConeGeometry(0.026, 0.075, 5).rotateX(Math.sin(a) * 0.8).rotateZ(-Math.cos(a) * 0.8).translate(Math.cos(a) * q, 0.15 - q * 0.45, Math.sin(a) * q + 0.01), top]) }
    if (style === 'long') list.push([ball(0.13, 1.02, 1.35, 0.72).translate(0, -0.06, -0.055), top])
    if (style === 'bun') list.push([ball(0.05).translate(0, 0.1, -0.13), top])
  }
  return join(list)
}

// A helmet with its visor down, for the pit crew.
const helmetShape = (color, second) => join([
  [ball(0.152, 0.94, 1.02, 1.06, 24, 18), (x, y) => (Math.abs(x) < 0.03 && y > 0.02 ? second : y < -0.075 ? '#15171c' : color)],
  [new THREE.SphereGeometry(0.156, 24, 8, Math.PI * 0.16, Math.PI * 0.68, Math.PI * 0.4, Math.PI * 0.2).scale(0.94, 1.02, 1.07), '#0d1420'],
  [new THREE.BoxGeometry(0.15, 0.05, 0.05).translate(0, -0.085, 0.125), color],
  [new THREE.CylinderGeometry(0.06, 0.066, 0.12, 12).translate(0, -0.16, -0.012), '#15171c'],
])

// Looks already made, so a whole crew shares one set of shapes.
function shapes({ suit, second, helmet, gloves, face }) {
  const line = [[0.142, -0.1], [0.148, -0.02], [0.14, 0.05], [0.15, 0.13], [0.168, 0.21], [0.182, 0.29], [0.187, 0.36], [0.172, 0.42], [0.12, 0.465], [0.065, 0.49], [0.058, 0.53]].map(([r, y]) => new THREE.Vector2(r, y))
  const soft = new THREE.SplineCurve(line).getPoints(34)
  const body = join([
    [new THREE.LatheGeometry(soft, 40).scale(1.06, 1, 0.68), (x, y, z) => (y > 0.485 ? '#15171c' : y > -0.005 && y < 0.03 ? '#15171c' : Math.abs(z) < 0.034 && Math.abs(x) > 0.08 && y < 0.4 ? second : y > 0.245 && y < 0.31 && Math.abs(x) < 0.17 ? second : suit)],
    ...[-1, 1].map((s) => [ball(0.071, 1, 1, 1, 14, 10).translate(s * 0.182, 0.4, 0), suit]),
    [ball(0.142, 1.04, 0.72, 0.7).translate(0, -0.1, 0), suit],
  ])
  // A rounded limb hanging from the origin, thinner at the far end.
  const limb = (r0, r1, long, paint) => {
    const pts = []
    for (let k = 0; k <= 5; k++) { const a = ((k / 5) * Math.PI) / 2; pts.push(new THREE.Vector2(Math.sin(a) * r0 + 1e-4, Math.cos(a) * r0)) }
    for (let k = 1; k <= 8; k++) pts.push(new THREE.Vector2(r0 + (r1 - r0) * (k / 8), (-long * k) / 8))
    for (let k = 1; k <= 4; k++) { const a = ((k / 4) * Math.PI) / 2; pts.push(new THREE.Vector2(Math.cos(a) * r1 + 1e-4, -long - Math.sin(a) * r1)) }
    return [new THREE.LatheGeometry(pts.reverse(), 14), paint]
  }
  const hand = gloves ?? (SKIN[face?.skin ?? 2])
  return {
    body,
    head: helmet ? helmetShape(helmet, second) : headShape(face),
    upper: join([limb(0.063, 0.052, 0.265, (x, y) => (y < -0.1 && y > -0.135 ? second : suit))]),
    fore: join([limb(0.051, 0.04, 0.215, (x, y) => (y < -0.195 ? second : suit)), [ball(0.045, 0.85, 1.2, 0.95, 12, 10).translate(0, -0.27, 0.005), hand], [ball(0.018, 1, 1.7, 1, 8, 6).translate(0.034, -0.25, 0.02), hand]]),
    thigh: join([limb(0.088, 0.068, 0.41, (x) => (Math.abs(x) > 0.07 ? second : suit))]),
    shin: join([limb(0.066, 0.046, 0.36, suit), [ball(0.062, 0.86, 0.72, 1.85, 14, 10).translate(0, -0.42, 0.045), '#17191e'], [new THREE.BoxGeometry(0.1, 0.02, 0.22).translate(0, -0.458, 0.045), '#f2f3f5']]),
  }
}

export const REST = { up: 0, lean: 0, side: 0, turn: 0, nod: 0, look: 0, aL: [0.08, 0.14, 0.25], aR: [0.08, 0.14, 0.25], lL: [0, 0.05, 0], lR: [0, 0.05, 0] }
const HIP = 0.885

// Someone. `set(pose, k)` moves them a part `k` of the way to a pose: how high
// the hips are above standing (`up`), leaning, and for each arm and leg how far it
// swings forward, out to the side, and bends. `hands` are where a thing can be held.
export function buildPerson(look, made = null) {
  const parts = made ?? shapes(look)
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 })
  const mesh = (g) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; return q }
  const group = new THREE.Group()
  const hips = new THREE.Group()
  const chest = new THREE.Group()
  const head = new THREE.Group()
  group.add(hips)
  hips.add(chest)
  chest.add(mesh(parts.body), head)
  // Heads a little larger than life, as on a model figure, so faces can be read.
  head.position.set(0, 0.69, 0.012)
  head.scale.setScalar(1.16)
  head.add(mesh(parts.head))
  const joint = (parent, x, y, a, b, long) => {
    const near = new THREE.Group()
    const far = new THREE.Group()
    near.position.set(x, y, 0)
    far.position.y = -long
    near.add(mesh(a), far)
    far.add(mesh(b))
    parent.add(near)
    return { near, far, s: Math.sign(x) }
  }
  const arms = [joint(chest, 0.2, 0.4, parts.upper, parts.fore, 0.265), joint(chest, -0.2, 0.4, parts.upper, parts.fore, 0.265)]
  const legs = [joint(hips, 0.085, -0.02, parts.thigh, parts.shin, 0.41), joint(hips, -0.085, -0.02, parts.thigh, parts.shin, 0.41)]
  const hands = arms.map((a) => { const h = new THREE.Group(); h.position.set(0, -0.28, 0.01); a.far.add(h); return h })
  const now = structuredClone(REST)
  const set = (to, k = 1) => {
    const p = { ...REST, ...to }
    for (const key of ['up', 'lean', 'side', 'turn', 'nod', 'look']) now[key] += (p[key] - now[key]) * k
    for (const key of ['aL', 'aR', 'lL', 'lR']) for (let i = 0; i < 3; i++) now[key][i] += (p[key][i] - now[key][i]) * k
    hips.position.y = HIP + now.up
    chest.rotation.set(now.lean, now.turn, now.side)
    head.rotation.set(now.nod, now.look, 0)
    ;[now.aL, now.aR].forEach(([fwd, out, bend], i) => { arms[i].near.rotation.set(-fwd, 0, arms[i].s * out); arms[i].far.rotation.x = -bend })
    ;[now.lL, now.lR].forEach(([fwd, out, bend], i) => { legs[i].near.rotation.set(-fwd, 0, legs[i].s * out); legs[i].far.rotation.x = bend })
  }
  set(REST)
  return { group, set, hands, parts, now }
}

// A crew in the same clothes.
export function buildCrew(look, n) {
  const first = buildPerson(look)
  return [first, ...Array.from({ length: n - 1 }, () => buildPerson(look, first.parts))]
}
