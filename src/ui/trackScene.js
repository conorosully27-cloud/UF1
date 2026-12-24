// The circuits in 3D (VISUALS.md, V6): everything that stands still, and the
// cars. Built from shapes in code out of the same outlines as the track map,
// with each circuit's surroundings from data/scenery.js. Track3D.jsx moves
// the cars and the camera.
//
// Units are the map's: x runs right, z runs down the map, y is up, with the
// middle of the map at the origin. The track is drawn wider and the cars
// bigger than life, as a model would be, so both can be seen.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MAP_BOX } from './data/trackMaps.js'
import { SCENERY } from './data/scenery.js'
import { getOutline } from './circuit.js'
import { getProfile } from './speedProfile.js'

const HALF = 2.7 // half the track's width
export const CAR_LENGTH = 4.3

// Random numbers for the scenery only, the same every time for a circuit.
function dice(text) {
  let a = 1779033703
  for (const ch of text) a = Math.imul(a ^ ch.charCodeAt(0), 3432918353)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const smooth = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k) }

// ---- The line of the circuit ----

const LINES = new Map()

// The centre line as evenly spaced samples: position, direction, how sharply
// it turns, how high it is (only Suzuka's bridge leaves the ground) and the
// line a racing car takes: wide, in to the corner, and wide again.
export function trackLine(trackId) {
  if (LINES.has(trackId)) return LINES.get(trackId)
  const outline = getOutline(trackId)
  const pts = getProfile(trackId).points
  const n = pts.length
  const wrap = (i) => ((i % n) + n) % n
  const X = pts.map((p) => p[0] - MAP_BOX.w / 2)
  const Z = pts.map((p) => p[1] - MAP_BOX.h / 2)
  const TX = [], TZ = []
  let length = 0
  for (let i = 0; i < n; i++) {
    const dx = X[wrap(i + 1)] - X[wrap(i - 1)]
    const dz = Z[wrap(i + 1)] - Z[wrap(i - 1)]
    const l = Math.hypot(dx, dz) || 1
    TX.push(dx / l)
    TZ.push(dz / l)
    length += Math.hypot(X[wrap(i + 1)] - X[i], Z[wrap(i + 1)] - Z[i])
  }
  const step = length / n
  const turn = X.map((_, i) => {
    const a = wrap(i - 2), b = wrap(i + 2)
    return Math.atan2(TX[a] * TZ[b] - TZ[a] * TX[b], TX[a] * TX[b] + TZ[a] * TZ[b]) / (4 * step)
  })
  const average = (list, w) => list.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += list[wrap(i + k)]; return s / (2 * w + 1) })
  const near = average(turn, 5)
  const far = average(turn, 26)
  const racing = average(near.map((k, i) => clamp(k * 38 - far[i] * 30, -1.7, 1.7)), 5)
  const over = outline.bridge?.over
  const Y = X.map((_, i) => (over == null ? 0 : 7 * smooth(1 - Math.abs(((i / n - over + 1.5) % 1) - 0.5) / 0.055)))
  // The pit side as a sign: +1 to the right of the way the cars go, -1 to the left.
  const pit = -TZ[0] * outline.side[0] + TX[0] * outline.side[1] > 0 ? 1 : -1

  // The point `f` laps round, `lat` to the right of the centre line.
  const place = (f, lat = 0, out = {}) => {
    const x = (((f % 1) + 1) % 1) * n
    const i = Math.floor(x) % n
    const j = wrap(i + 1)
    const k = x - Math.floor(x)
    const tx = TX[i] + (TX[j] - TX[i]) * k
    const tz = TZ[i] + (TZ[j] - TZ[i]) * k
    out.x = X[i] + (X[j] - X[i]) * k - tz * lat
    out.z = Z[i] + (Z[j] - Z[i]) * k + tx * lat
    out.y = Y[i] + (Y[j] - Y[i]) * k
    out.tx = tx
    out.tz = tz
    return out
  }
  const racingLine = (f) => racing[Math.floor((((f % 1) + 1) % 1) * n) % n]

  // How far a point is from the track, leaving out the part within `skip`
  // samples of sample `own` (to ask about the rest of the circuit).
  const distance = (x, z, own = null, skip = 26) => {
    let best = Infinity
    for (let i = 0; i < n; i += 2) {
      if (own !== null && Math.abs(wrap(i - own + n / 2) - n / 2) < skip) continue
      const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2
      if (d < best) best = d
    }
    return Math.sqrt(best)
  }

  // The pit lane, as far from the track as the rest of the circuit leaves room for.
  let laneAt = 8
  const roomy = (lat) => {
    for (let f = outline.laneEntry; f <= outline.laneExit; f += 0.004) {
      const p = place(f, pit * lat)
      if (distance(p.x, p.z, wrap(Math.round(f * n)), 40) < HALF + 1.6) return false
    }
    return true
  }
  while (laneAt > 4.8 && !roomy(laneAt)) laneAt -= 0.4
  const laneRamp = (f) => { const x = (f - outline.laneEntry) / (outline.laneExit - outline.laneEntry); return smooth(Math.min(x, 1 - x) / 0.24) }
  const lane = (f, out) => place(f, pit * laneAt * laneRamp(f), out)

  // How far back a camera can follow, up to `back`, and still see the car from
  // behind: it closes in at a hairpin, or it would look back at the car's nose.
  const behind = (f, back) => {
    let d = back
    for (let far = 6; far <= back; far += 2) {
      // Judged a little up the road as well, so the camera starts closing in early.
      for (const at of [f, f + 6 / length]) {
        const c = place(at)
        let x = 0
        let z = 0
        for (let k = -4; k <= 4; k++) { const q = place(at - (far + k * far * 0.1) / length); x += q.x / 9; z += q.z / 9 }
        const dx = c.x - x
        const dz = c.z - z
        if (dx * c.tx + dz * c.tz < 0.55 * Math.hypot(dx, dz)) { d = Math.min(d, far - 2) }
      }
      if (d < far) break
    }
    return Math.max(6, d)
  }

  const line = { behind, n, X, Y, Z, turn: near, length, step, wrap, place, lane, laneAt, laneRamp, pit, racingLine, distance, entry: outline.laneEntry, exit: outline.laneExit, over }
  LINES.set(trackId, line)
  return line
}

// ---- Shapes ----

// A strip along the circuit between two rails, each `(i) => [lateral, height]`
// for sample `i`, in one flat colour a piece. `color(i)` may return null to
// leave a gap.
function strip(line, from, to, railA, railB, color) {
  const pos = []
  const col = []
  const c = new THREE.Color()
  const at = (i, [lat, y]) => { const p = line.place(i / line.n, lat); return [p.x, p.y + y, p.z] }
  for (let i = from; i < to; i++) {
    const paint = color(i)
    if (!paint) continue
    const a = at(i, railA(i)), b = at(i, railB(i)), d = at(i + 1, railA(i + 1)), e = at(i + 1, railB(i + 1))
    pos.push(...a, ...b, ...d, ...b, ...e, ...d)
    c.set(paint)
    for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

const block = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

// Shapes that never move, gathered by colour and drawn as one mesh.
function painted(list) {
  const c = new THREE.Color()
  return mergeGeometries(list.map(([g, color]) => {
    const q = g.index ? g.toNonIndexed() : g
    for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k)
    c.set(color)
    const n = q.attributes.position.count
    q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3))
    return q
  }))
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const softDot = (rgb, strength) => canvasTexture(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31)
  g.addColorStop(0, `rgba(${rgb},${strength})`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
})

// Many copies of one shape: `items` of `{ x, y, z, sx, sy, sz, ry, color }`.
function copies(geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length))
  mesh.count = items.length
  const o = new THREE.Object3D()
  const c = new THREE.Color()
  items.forEach((it, i) => {
    o.position.set(it.x, it.y ?? 0, it.z)
    o.rotation.set(0, it.ry ?? 0, 0)
    o.scale.set(it.sx ?? 1, it.sy ?? it.sx ?? 1, it.sz ?? it.sx ?? 1)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
    if (it.color) mesh.setColorAt(i, c.set(it.color))
  })
  mesh.frustumCulled = false
  return mesh
}

const LANDMARKS = {
  wheel: () => {
    const list = [[new THREE.TorusGeometry(15, 0.5, 6, 36).translate(0, 18, 0), '#e8ecf2'], [new THREE.TorusGeometry(13.2, 0.25, 5, 36).translate(0, 18, 0), '#c9d2de']]
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2
      list.push([block(1.6, 1.8, 1.6, Math.cos(a) * 15, 18 + Math.sin(a) * 15, 0), ['#ff5a5f', '#ffd23f', '#3ddc84', '#4aa8ff'][k % 4]])
      if (k < 9) list.push([block(29, 0.2, 0.2).rotateZ(a).translate(0, 18, 0), '#c9d2de'])
    }
    for (const s of [-1, 1]) list.push([block(0.9, 20, 0.9).rotateZ(s * 0.35).translate(s * 3.3, 9, 0), '#aeb8c6'])
    return list
  },
  tower: () => [[new THREE.CylinderGeometry(0.9, 1.6, 24, 8).translate(0, 12, 0), '#d9dee6'], [new THREE.CylinderGeometry(4.2, 2.6, 2.6, 12).translate(0, 24, 0), '#e03a3e'], [new THREE.CylinderGeometry(3.4, 4.2, 1.2, 12).translate(0, 25.9, 0), '#f4f5f7'], [new THREE.CylinderGeometry(0.15, 0.3, 7, 5).translate(0, 30, 0), '#f4f5f7']],
  flames: () => [[-7, 0, 27], [0, 5, 33], [7, 0, 24]].map(([x, z, h], i) => [new THREE.LatheGeometry([[0, 0], [3.6, 0], [4.3, h * 0.3], [3.2, h * 0.7], [1.3, h * 0.92], [0, h]].map(([a, b]) => new THREE.Vector2(a, b)), 7).translate(x, 0, z), ['#5fa3c7', '#6fb3d6', '#5a98bb'][i]]),
  dome: () => [[new THREE.IcosahedronGeometry(9, 2).translate(0, 5, 0), '#c7d3dc'], [new THREE.CylinderGeometry(9.5, 9.5, 1, 24).translate(0, 0.5, 0), '#9aa6b2']],
  stadium: () => [[new THREE.CylinderGeometry(17, 13, 8, 28, 1, true).translate(0, 4, 0), '#eef1f4'], [new THREE.CylinderGeometry(13, 11, 7, 28, 1, true).translate(0, 3.5, 0), '#19a3a8'], [new THREE.CircleGeometry(11, 24).rotateX(-Math.PI / 2).translate(0, 0.3, 0), '#5fae4d'], ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [block(0.8, 19, 0.8, a * 14, 9, b * 14), '#f4f5f7'])],
}

// ---- The circuit ----

// Everything that stands still. `teams` are the garage colours along the pit
// lane; `wet` darkens the sky and shines the track.
export function buildCircuit(trackId, { teams = [], stand = '#ff5a36', wet = false } = {}) {
  const look = SCENERY[trackId]
  const line = trackLine(trackId)
  const { n, place, pit, distance, wrap } = line
  const rnd = dice(trackId)
  const group = new THREE.Group()
  const night = !!look.night
  const flat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const add = (mesh, cast = false, take = true) => { mesh.castShadow = cast; mesh.receiveShadow = take; group.add(mesh); return mesh }

  // Which ground is taken, so nothing stands on anything else.
  const taken = []
  const free = (x, z, r) => taken.every((t) => (t.x - x) ** 2 + (t.z - z) ** 2 > (t.r + r) ** 2)
  const claim = (x, z, r, h = 0) => taken.push({ x, z, r, h })

  // Open water: how far the land reaches on each side of the circuit that has any.
  const shores = (look.water ?? []).map((side) => {
    const s = side === 's' ? 1 : -1
    const reach = []
    for (let x = -700; x <= 700; x += 10) {
      let far = -Infinity
      let close = Infinity
      for (let i = 0; i < n; i += 2) {
        const d = Math.abs(line.X[i] - x)
        if (d < 24) far = Math.max(far, s * line.Z[i])
        else if (d < close && far === -Infinity) close = d
      }
      reach.push(far)
    }
    let last = reach.find((v) => v > -Infinity)
    const filled = reach.map((v) => (v > -Infinity ? (last = v) : last))
    const land = filled.map((_, i) => { let t = 0; for (let k = -4; k <= 4; k++) t += Math.max(filled[clamp(i + k, 0, filled.length - 1)], filled[i]); return t / 9 + 15 + Math.sin(i * 0.9) * 2 + Math.sin(i * 0.37) * 3 })
    return { s, at: (x) => land[clamp(Math.round((x + 700) / 10), 0, land.length - 1)], land }
  })
  const sea = (x, z, gap = 0) => shores.some((w) => w.s * z > w.at(x) - gap)

  // Land, in patches of its two colours.
  const land = new THREE.PlaneGeometry(1800, 1500, 90, 75).rotateX(-Math.PI / 2).toNonIndexed()
  const p = land.attributes.position
  const paint = []
  const c1 = new THREE.Color(look.ground[0])
  const c2 = new THREE.Color(look.ground[1])
  const c = new THREE.Color()
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const m = 0.5 + 0.35 * Math.sin(x * 0.021 + 1.3 * Math.sin(z * 0.017)) + 0.25 * Math.sin(z * 0.043 + x * 0.013) + (rnd() - 0.5) * 0.35
    c.copy(c1).lerp(c2, clamp(m, 0, 1))
    for (let k = 0; k < 3; k++) paint.push(c.r, c.g, c.b)
  }
  land.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3))
  land.computeVertexNormals()
  add(new THREE.Mesh(land, flat))

  const waterColor = night ? '#0f2742' : wet ? '#4d6c7d' : '#2f86b5'
  const waterMat = new THREE.MeshStandardMaterial({ color: waterColor, roughness: 0.25, metalness: 0.1, side: THREE.DoubleSide })
  for (const w of shores) {
    const shape = []
    const beach = []
    for (let i = 0; i < w.land.length - 1; i++) {
      const x0 = -700 + i * 10
      const x1 = x0 + 10
      const [a, b] = [w.s * w.land[i], w.s * w.land[i + 1]]
      shape.push(x0, 0.12, a, x1, 0.12, b, x0, 0.12, w.s * 900, x1, 0.12, b, x1, 0.12, w.s * 900, x0, 0.12, w.s * 900)
      beach.push(x0, 0.16, a - w.s * 1.2, x1, 0.16, b - w.s * 1.2, x0, 0.16, a + w.s * 0.8, x1, 0.16, b - w.s * 1.2, x1, 0.16, b + w.s * 0.8, x0, 0.16, a + w.s * 0.8)
    }
    for (const [list, mat] of [[shape, waterMat], [beach, new THREE.MeshLambertMaterial({ color: look.walls ? '#c9c6bb' : '#d9c79a', side: THREE.DoubleSide })]]) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3))
      g.computeVertexNormals()
      add(new THREE.Mesh(g, mat))
    }
  }

  // The point in the infield furthest from the track: room for a lake.
  let mid = { r: 0 }
  const inside = (x, z) => { let on = false; for (let i = 0, j = n - 1; i < n; j = i++) if (line.Z[i] > z !== line.Z[j] > z && x < ((line.X[j] - line.X[i]) * (z - line.Z[i])) / (line.Z[j] - line.Z[i]) + line.X[i]) on = !on; return on }
  for (let x = -190; x <= 190; x += 8) for (let z = -115; z <= 115; z += 8) if (inside(x, z)) { const r = distance(x, z); if (r > mid.r) mid = { x, z, r } }
  if (look.lake && mid.r > 14) {
    const shape = new THREE.Shape()
    const R = Math.min(34, mid.r - 9)
    for (let k = 0; k <= 26; k++) { const a = (k / 26) * Math.PI * 2; const r = R * (0.88 + 0.12 * Math.sin(a * 3 + 1)); shape[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r) }
    const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(mid.x, 0.14, mid.z)
    add(new THREE.Mesh(g, waterMat))
    claim(mid.x, mid.z, R + 2)
  }

  // Beside the track: gravel on the outside of corners, or walls in a town.
  const sharp = (i) => Math.abs(line.turn[wrap(i)])
  const outer = (i) => -Math.sign(line.turn[wrap(i)] || 1)
  const strips = []
  const verge = night ? '#5b6b4a' : look.walls ? '#7c7f80' : look.ground[1]
  strips.push(strip(line, 0, n, () => [-HALF - 1.5, 0.06], () => [HALF + 1.5, 0.06], () => verge))
  if (!look.walls) {
    const wide = (i) => HALF + 1.2 + 6.5 * smooth((Math.max(sharp(i - 7), sharp(i), sharp(i + 7)) - 0.018) / 0.05)
    strips.push(strip(line, 0, n, (i) => [outer(i) * HALF, 0.1], (i) => [outer(i) * wide(i), 0.1], (i) => (wide(i) > HALF + 1.5 && outer(i) === outer(i + 1) ? (i % 6 < 3 ? '#cdb88a' : '#d6c296') : null)))
  }
  // The road, with a darker line where the cars run, white edges and kerbs.
  const road = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: wet ? 0.28 : 0.95, metalness: wet ? 0.25 : 0, side: THREE.DoubleSide })
  const tar = wet ? ['#2a2d33', '#24272c'] : night ? ['#4a4d55', '#40434a'] : ['#4a4c52', '#3f4147']
  const run = (i) => line.racingLine(i / n)
  add(new THREE.Mesh(mergeGeometries([
    strip(line, 0, n, () => [-HALF, 0.16], () => [HALF, 0.16], () => tar[0]),
    strip(line, 0, n, (i) => [run(i) - 0.85, 0.2], (i) => [run(i) + 0.85, 0.2], () => tar[1]),
    strip(line, Math.floor(line.entry * n), Math.ceil(line.exit * n), (i) => [pit * (line.laneAt * line.laneRamp(i / n) - 1.3), 0.13], (i) => [pit * (line.laneAt * line.laneRamp(i / n) + 1.3), 0.13], () => (night ? '#6a6e78' : tar[0])),
  ]), road))
  for (const s of [-1, 1]) {
    strips.push(strip(line, 0, n, () => [s * (HALF - 0.22), 0.22], () => [s * HALF, 0.22], () => '#e9ebee'))
    strips.push(strip(line, 0, n, () => [s * HALF, 0.24], () => [s * (HALF + 0.75), 0.18], (i) => (Math.max(sharp(i - 4), sharp(i + 4)) > 0.034 ? (Math.floor(i / 2) % 2 ? '#d8322f' : '#f2f2f0') : null)))
  }
  if (line.over != null) {
    // Suzuka's bridge: solid sides up to the crossing, with room for the track below.
    for (const s of [-1, 1]) {
      strips.push(strip(line, 0, n, () => [s * (HALF + 0.6), 0.8], (i) => [s * (HALF + 0.6), Math.abs(i / n - line.over) < 0.007 ? -0.9 : -line.Y[wrap(i)]], (i) => (line.Y[wrap(i)] > 0.25 ? '#b9bdc4' : null)))
    }
  }
  // Barriers, where nothing else is in the way.
  const pitZone = (i) => { const f = ((i / n + 0.5) % 1) - 0.5; return f > line.entry - 0.004 && f < line.exit + 0.004 }
  const BOARDS = ['#e9ebee', '#e9ebee', '#1f5fbf', '#e9ebee', '#d8322f', '#e9ebee', '#1d7f4f']
  for (const s of [-1, 1]) {
    const lat = (i) => s * (look.walls ? HALF + 1.15 : HALF + 2.2 + (outer(i) === s ? 6.6 * smooth((Math.max(sharp(i - 7), sharp(i), sharp(i + 7)) - 0.018) / 0.05) : 0))
    const clear = (i) => { const q = place(i / n, lat(i)); return distance(q.x, q.z, wrap(i)) > HALF + 0.9 && 1 - s * line.turn[wrap(i)] * Math.abs(lat(i)) > 0.25 }
    strips.push(strip(line, 0, n, (i) => [lat(i), 0], (i) => [lat(i), 0.95], (i) => (line.Y[wrap(i)] > 0.2 || (s === pit && pitZone(i)) || (!look.walls && outer(i) !== outer(i + 1)) || !clear(i) || !clear(i + 1) ? null : BOARDS[Math.floor(i / 5) % BOARDS.length])))
  }

  // The pits: a wall, garages in the teams' colours, and the building over them.
  const a0 = Math.ceil((line.entry * 0.72) * n)
  const a1 = Math.floor((line.exit * 0.72) * n)
  const solid = []
  const lat0 = line.laneAt + 2
  const clearPit = (i) => { const q = place(i / n, pit * (lat0 + 7)); const r = place(i / n, pit * lat0); return distance(q.x, q.z, wrap(i), 40) > HALF + 2 && distance(r.x, r.z, wrap(i), 40) > HALF + 2 }
  const pits = (i) => (clearPit(i) && clearPit(i + 1) ? '#e4e7ec' : null)
  strips.push(strip(line, a0, a1, () => [pit * (HALF + 1.1), 0], () => [pit * (HALF + 1.1), 0.8], () => '#dfe3e8'))
  solid.push(strip(line, a0, a1, () => [pit * lat0, 0], () => [pit * lat0, 4.2], pits))
  solid.push(strip(line, a0, a1, () => [pit * lat0, 4.2], () => [pit * (lat0 + 6), 4.6], (i) => pits(i) && '#f4f6f9'))
  solid.push(strip(line, a0, a1, () => [pit * (lat0 + 6), 0], () => [pit * (lat0 + 6), 4.6], (i) => pits(i) && '#cfd4db'))
  const garages = Math.max(1, teams.length)
  solid.push(strip(line, a0, a1, () => [pit * (lat0 - 0.06), 0.1], () => [pit * (lat0 - 0.06), 2], (i) => pits(i) && ((i - a0) % 1 === 0 && teams.length ? teams[Math.floor(((i - a0) / (a1 - a0)) * garages)] : '#3a3f48')))
  solid.push(strip(line, a0, a1, () => [pit * (lat0 - 0.06), 2.7], () => [pit * (lat0 - 0.06), 3.7], (i) => pits(i) && '#54708a'))
  for (let i = a0 - 6; i <= a1 + 6; i += 3) { const q = place(i / n, pit * (lat0 + 3)); claim(q.x, q.z, 6.5, 5) }

  // Stands opposite the pits and on the outside of the sharpest corners, full of people.
  const people = []
  const stands = [{ from: Math.round(-0.022 * n), to: Math.round(0.02 * n), s: -pit, off: HALF + 2.6 }]
  if (!look.walls) {
    const corners = Array.from({ length: n }, (_, i) => i).sort((a, b) => sharp(b) - sharp(a))
    for (const i of corners) {
      if (stands.length > 5) break
      if (stands.some((t) => Math.abs(wrap(i - (t.from + t.to) / 2 + n / 2) - n / 2) < 55)) continue
      stands.push({ from: i - 8, to: i + 8, s: outer(i), off: HALF + 10.5 })
    }
  } else stands.push({ from: Math.round(0.46 * n), to: Math.round(0.49 * n), s: pit, off: HALF + 2 })
  const crowd = ['#e8e8ea', '#c9ccd2', '#e0a37e', '#3b6fb5', '#c43c39', '#f0c23b', '#2f8f5b', stand, stand, '#8d5b3f']
  for (const t of stands) {
    const ok = (i) => { const q = place(i / n, t.s * (t.off + 5.5)); const r = place(i / n, t.s * t.off); return line.Y[wrap(i)] < 0.1 && distance(q.x, q.z, wrap(i)) > HALF + 2 && distance(r.x, r.z, wrap(i), 14) > HALF + 1.5 && !sea(q.x, q.z, 1) && !(look.lake && Math.hypot(q.x - mid.x, q.z - mid.z) < mid.r - 9) }
    const on = (color) => (i) => (ok(i) && ok(i + 1) ? color : null)
    for (let k = 0; k < 5; k++) {
      const o = t.off + k * 1.1
      const y = 0.9 + k * 0.85
      solid.push(strip(line, t.from, t.to, () => [t.s * o, y - 0.85], () => [t.s * o, y], on('#8e959f')))
      solid.push(strip(line, t.from, t.to, () => [t.s * o, y], () => [t.s * (o + 1.1), y], on('#b5bac3')))
      for (let i = t.from; i < t.to; i++) {
        if (!ok(i) || !ok(i + 1)) continue
        for (const j of [0.17, 0.5, 0.83]) if (rnd() < 0.86) { const q = place((i + j) / n, t.s * (o + 0.45 + rnd() * 0.3)); people.push({ x: q.x, y: y + 0.24, z: q.z, sx: 0.27, sy: 0.48, sz: 0.27, color: crowd[Math.floor(rnd() * crowd.length)] }) }
      }
    }
    solid.push(strip(line, t.from, t.to, () => [t.s * (t.off + 5.5), 0], () => [t.s * (t.off + 5.5), 6.6], on('#7d8590')))
    solid.push(strip(line, t.from, t.to, () => [t.s * (t.off + 5.8), 6.9], () => [t.s * (t.off + 1.5), 7.5], on('#f0f2f5')))
    for (let i = t.from - 2; i <= t.to + 2; i += 3) { const q = place(i / n, t.s * (t.off + 3)); claim(q.x, q.z, 5, 7.5) }
  }
  add(new THREE.Mesh(mergeGeometries(strips), flat))
  add(new THREE.Mesh(mergeGeometries(solid), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: night ? '#2a2c30' : '#000000' })), true)
  add(copies(block(1, 1, 1), new THREE.MeshLambertMaterial(), people))

  // The start: a chequered line, grid boxes and a gantry over the track.
  const ry = (q) => Math.atan2(-q.tz, q.tx)
  const s0 = place(0)
  const flagTexture = canvasTexture(32, 128, (x) => { for (let a = 0; a < 4; a++) for (let b = 0; b < 16; b++) { x.fillStyle = (a + b) % 2 ? '#111' : '#fff'; x.fillRect(a * 8, b * 8, 8, 8) } })
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(1.3, HALF * 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: flagTexture }))
  finish.position.set(s0.x, 0.27, s0.z)
  finish.rotation.y = ry(s0)
  add(finish)
  const slots = []
  for (let k = 0; k < 24; k++) { const q = place(-0.0035 * k - 0.004 + 2.5 / line.length, k % 2 ? 1.25 : -1.25); slots.push({ x: q.x, y: 0.25, z: q.z, sx: 0.16, sy: 0.02, sz: 1.9, ry: ry(q), color: '#f2f2f2' }) }
  add(copies(block(1, 1, 1), new THREE.MeshLambertMaterial(), slots))
  const gate = new THREE.Mesh(painted([[block(0.5, 6, 0.5, 0, 3, -HALF - 1.1), '#2b2f37'], [block(0.5, 6, 0.5, 0, 3, HALF + 1.1), '#2b2f37'], [block(0.7, 1.5, HALF * 2 + 2.7, 0, 6, 0), stand], [block(0.76, 0.3, HALF * 2 + 2.7, 0, 5.3, 0), '#15171c']]), flat)
  const g0 = place(6 / line.length)
  gate.position.set(g0.x, 0, g0.z)
  gate.rotation.y = ry(g0)
  add(gate, true)

  // A landmark, just outside the circuit or in the middle of it.
  if (look.landmark) {
    let spot = mid.r > 26 && !look.lake ? { x: mid.x, z: mid.z } : null
    let best = Infinity
    if (!spot) for (let x = -230; x <= 230; x += 10) for (let z = -160; z <= 160; z += 10) {
      const d = distance(x, z)
      const from = Math.hypot(x - s0.x, z - s0.z) + z * 0.6
      if (d > 20 && d < 34 && !sea(x, z, 12) && free(x, z, 14) && from < best) { best = from; spot = { x, z } }
    }
    if (spot) {
      const m = new THREE.Mesh(painted(LANDMARKS[look.landmark]()), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: night ? '#4a4a55' : '#000' }))
      m.position.set(spot.x, 0, spot.z)
      add(m, true)
      claim(spot.x, spot.z, 15)
    }
  }

  // Buildings, close together in a town, a few elsewhere.
  const blocks = []
  const TOWN = night ? ['#59616f', '#6b7280', '#4b5563', '#7a6f63'] : trackId === 'monaco' ? ['#f0dcb8', '#e8c39a', '#f5ead6', '#dba981', '#f2e2c4'] : ['#d9dce1', '#c3c9d1', '#e8e3d8', '#aeb7c2', '#cdbfae']
  for (let x = -330; x <= 330; x += 11) for (let z = -260; z <= 230; z += 11) {
    const px = x + (rnd() - 0.5) * 5
    const pz = z + (rnd() - 0.5) * 5
    const d = distance(px, pz)
    const w = 5 + rnd() * 4
    const dense = look.town * (0.75 + 0.45 * Math.sin(px * 0.03 + 2) * Math.cos(pz * 0.035)) * (d > 90 ? 0.55 : 1)
    if (rnd() > dense || d < HALF + 3 + w * 0.72 || sea(px, pz, w) || !free(px, pz, w * 0.7)) continue
    // Low by the track and in the middle of it, so the cars stay in view; towers further out.
    const tall = look.town > 0.5 ? smooth((d - 16) / 60) * (inside(px, pz) ? 0.25 : 1) * (pz > 60 ? 0.35 : 1) : 0
    const h = 2.4 + rnd() * (d < 18 ? 1.6 : 4.5) + tall * rnd() * rnd() * (night ? 62 : 38)
    blocks.push({ x: px, y: 0, z: pz, sx: w, sy: h, sz: 5 + rnd() * 4, ry: rnd() * 0.3, color: TOWN[Math.floor(rnd() * TOWN.length)] })
    claim(px, pz, w * 0.6, h)
  }
  const windows = (lit) => canvasTexture(64, 128, (x, w, h) => {
    x.fillStyle = lit ? '#000' : '#fff'
    x.fillRect(0, 0, w, h)
    for (let a = 0; a < 5; a++) for (let b = 0; b < 10; b++) {
      const on = ((a * 7 + b * 13) % 5) < 3
      x.fillStyle = lit ? (on ? ['#ffd98a', '#fff0c9', '#9fc6ff'][(a + b) % 3] : '#0a0c10') : '#8fa0b3'
      x.fillRect(6 + a * 11, 8 + b * 12, 7, 7)
    }
  })
  const house = block(1, 1, 1, 0, 0.5, 0)
  for (let k = 8; k < 16; k++) house.attributes.uv.setXY(k, 0.01, 0.01) // no windows on the roof
  add(copies(house, new THREE.MeshLambertMaterial(night ? { emissive: '#ffffff', emissiveMap: windows(true) } : { map: windows(false) }), blocks), true)

  // Trees, in woods and on their own.
  const woods = []
  const GREENS = { pine: ['#3f6b3a', '#355f36', '#4a7841'], round: ['#5d8f3f', '#4e8038', '#6c9c48', '#7a9a45'], palm: ['#5f9a4a', '#6ca651'] }[look.kind]
  for (let k = 0; k < 5200 && woods.length < 1500; k++) {
    const x = (rnd() - 0.5) * 760
    const z = (rnd() - 0.5) * 600
    const d = distance(x, z)
    const patch = 0.5 + 0.5 * Math.sin(x * 0.028 + 4 + 1.5 * Math.sin(z * 0.023)) * Math.cos(z * 0.031 + 1)
    if (rnd() > look.trees * patch * 1.3 || d < HALF + (look.walls ? 3.2 : 8.5) || sea(x, z, 3) || !free(x, z, 1.5)) continue
    woods.push({ x, z, sx: 1.1 + rnd() * 1.1 - (d < 16 ? 0.4 : 0), ry: rnd() * 6.3, color: GREENS[Math.floor(rnd() * GREENS.length)] })
  }
  const crown = look.kind === 'pine' ? mergeGeometries([new THREE.ConeGeometry(1.5, 3, 6).translate(0, 2.4, 0), new THREE.ConeGeometry(1.1, 2.4, 6).translate(0, 4, 0)])
    : look.kind === 'palm' ? mergeGeometries([0, 1, 2, 3, 4, 5].map((k) => block(1.9, 0.12, 0.5, 1, 0, 0).rotateZ(-0.35).rotateY((k * Math.PI) / 3).translate(0, 4.4, 0)))
      : mergeGeometries([new THREE.IcosahedronGeometry(1.6, 0).translate(0, 2.9, 0), new THREE.IcosahedronGeometry(1.1, 0).translate(0.8, 2.2, 0.4)])
  add(copies(crown, new THREE.MeshLambertMaterial({ flatShading: true }), woods), true, false)
  add(copies(new THREE.CylinderGeometry(0.16, 0.24, look.kind === 'palm' ? 4.4 : 1.7, 5).translate(0, look.kind === 'palm' ? 2.2 : 0.85, 0), new THREE.MeshLambertMaterial({ color: '#7a5b3e' }), woods.map((t) => ({ ...t, color: null }))), look.kind === 'palm', false)

  if (look.boats) {
    const boats = []
    for (let k = 0; k < 400 && boats.length < 34; k++) {
      const x = shores.length ? (rnd() - 0.5) * 420 : mid.x + (rnd() - 0.5) * mid.r * 1.3
      const z = shores.length ? shores[0].s * (shores[0].at(x) + 5 + rnd() * rnd() * 70) : mid.z + (rnd() - 0.5) * mid.r * 1.1
      if (!shores.length && Math.hypot(x - mid.x, z - mid.z) > (mid.r - 9) * 0.7) continue
      if (boats.some((b) => Math.hypot(b.x - x, b.z - z) < 6)) continue
      boats.push({ x, z, y: 0.1, sx: 0.8 + rnd() * 0.9, ry: (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.5 })
    }
    const hull = painted([[new THREE.CylinderGeometry(0.9, 0.55, 1, 4, 1).rotateY(Math.PI / 4).scale(3, 1, 1).translate(0, 0.5, 0), '#ffffff'], [block(2, 0.6, 0.9, -0.3, 1.3, 0), '#e4ebf2'], [block(1.1, 0.5, 0.7, -0.5, 1.8, 0), '#3d566e']])
    add(copies(hull, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), boats))
  }
  if (look.hills) {
    const hills = []
    for (let k = 0; k < 42; k++) { const a = (k / 42) * Math.PI * 2 + rnd() * 0.1; const r = 470 + rnd() * 190; const x = Math.cos(a) * r; const z = Math.sin(a) * r * 0.85; if (!sea(x, z, 60)) hills.push({ x, z, y: -4, sx: 80 + rnd() * 70, sy: 34 + rnd() * 62, ry: rnd() * 6, color: ['#7c9a72', '#6f8d6c', '#879f7c'][k % 3] }) }
    add(copies(new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ flatShading: true }), hills), false, false)
  }
  if (night) {
    // Floodlights: a lamp every so often, and the pool of light under it.
    const lamps = []
    const pools = []
    for (let i = 0; i < n; i += 14) {
      const s = (i / 14) % 2 ? 1 : -1
      const q = place(i / n, s * (HALF + 1.9))
      if (distance(q.x, q.z, i) < HALF + 1.3) continue
      const m = place(i / n)
      lamps.push({ x: q.x, z: q.z })
      pools.push({ x: m.x, y: 0.3, z: m.z, sx: 19, color: '#fff3d6' })
    }
    add(copies(new THREE.CylinderGeometry(0.09, 0.13, 7, 5).translate(0, 3.5, 0), new THREE.MeshLambertMaterial({ color: '#7f8894' }), lamps))
    add(copies(block(1, 0.3, 1, 0, 7, 0), new THREE.MeshBasicMaterial({ color: '#fff6dc' }), lamps))
    const pool = copies(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot('255,255,255', 0.34), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), pools)
    pool.renderOrder = 1
    add(pool, false, false)
  }

  // Light and sky.
  const sky = night ? ['#060a18', '#27304c'] : wet ? ['#6f7c8b', '#a9b3bc'] : ['#4a96d9', '#d7e8f3']
  const dome = new THREE.SphereGeometry(1300, 24, 12)
  const dp = dome.attributes.position
  const top = new THREE.Color(sky[0])
  const low = new THREE.Color(sky[1])
  dome.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: dp.count }).flatMap((_, i) => { c.copy(low).lerp(top, smooth(dp.getY(i) / 700)); return [c.r, c.g, c.b] }), 3))
  const heaven = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
  heaven.renderOrder = -1
  group.add(heaven)
  group.add(new THREE.HemisphereLight(night ? '#7f8fc0' : '#eaf4ff', night ? '#2a2c38' : '#6f7560', night ? 1.5 : wet ? 2.1 : 1.6))
  const sun = new THREE.DirectionalLight(night ? '#a9b9ff' : wet ? '#dfe6ee' : '#fff1d8', night ? 1.7 : wet ? 0.9 : 2.7)
  sun.position.set(-190, 230, 130)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 210, bottom: -210, near: 20, far: 720 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.4
  group.add(sun, sun.target)

  // Whether something stands between two points, for the cameras.
  // Buildings count a little bigger than they are, to keep their roofs out of the picture.
  const solids = [...taken.filter((t) => t.h).map((t) => ({ ...t, r: t.r + 2.5, h: t.h + 2 })), ...woods.map((t) => ({ x: t.x, z: t.z, r: 1.5 * t.sx, h: 4.4 * t.sx }))]
  for (let i = a0; i <= a1; i++) if (pits(i)) { const q = place(i / n, pit * (lat0 + 3)); solids.push({ x: q.x, z: q.z, r: 3.6, h: 5.6 + q.y }) }
  const blocked = (a, b) => {
    const dx = b.x - a.x
    const dz = b.z - a.z
    const l2 = dx * dx + dz * dz || 1
    return solids.some((t) => {
      const k = clamp(((t.x - a.x) * dx + (t.z - a.z) * dz) / l2, 0, 0.93)
      return a.y + (b.y - a.y) * k < t.h && (a.x + dx * k - t.x) ** 2 + (a.z + dz * k - t.z) ** 2 < t.r * t.r
    })
  }

  return { group, line, night, sun, blocked, fog: new THREE.Fog(sky[1], wet ? 160 : 330, wet ? 760 : 1050) }
}

// ---- The cars ----

// A low-poly car in three parts: what takes the team colour, what is always
// dark, and what takes the second colour. Nose along +x, wheels on the ground.
function carShapes() {
  const taper = (x0, x1, w0, h0, w1, h1, y0, y1) => {
    const g = new THREE.BoxGeometry(1, 1, 1)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const [x, w, h, y] = p.getX(i) > 0 ? [x1, w1, h1, y1] : [x0, w0, h0, y0]; p.setXYZ(i, x, y + p.getY(i) * h, p.getZ(i) * w) }
    return g
  }
  const wheel = (x, z, w) => new THREE.CylinderGeometry(0.36, 0.36, w, 12).rotateX(Math.PI / 2).translate(x, 0.36, z)
  const body = [taper(1.2, 2.8, 0.5, 0.42, 0.2, 0.16, 0.44, 0.27), taper(-0.6, 1.2, 0.8, 0.5, 0.5, 0.42, 0.46, 0.44), taper(-1.9, -0.3, 0.2, 0.3, 0.62, 0.72, 0.55, 0.62), ...[-1, 1].map((s) => taper(-1.7, 0.6, 0.18, 0.28, 0.5, 0.46, 0.34, 0.38).translate(0, 0, s * 0.55)), block(0.5, 0.05, 1.8, 2.95, 0.16, 0), block(0.12, 0.5, 0.04, -2.45, 0.72, 0.5), block(0.12, 0.5, 0.04, -2.45, 0.72, -0.5)]
  const dark = [block(3.6, 0.07, 1.5, -0.5, 0.13, 0), wheel(1.75, 0.8, 0.32), wheel(1.75, -0.8, 0.32), wheel(-1.75, 0.78, 0.4), wheel(-1.75, -0.78, 0.4), block(0.5, 0.05, 1.05, -2.5, 0.62, 0), block(0.06, 0.22, 0.06, 0.62, 0.78, 0), block(0.75, 0.06, 0.06, 0.28, 0.9, 0.22), block(0.75, 0.06, 0.06, 0.28, 0.9, -0.22), block(3.5, 0.03, 0.06, 0, 0.36, 0.72).scale(0.98, 1, 1)]
  const second = [new THREE.IcosahedronGeometry(0.2, 1).translate(0.18, 0.84, 0), block(0.42, 0.06, 1.05, -2.5, 0.95, 0), block(0.2, 0.06, 1.8, 2.66, 0.24, 0), block(1.1, 0.03, 0.12, -1.1, 0.99, 0).rotateZ(0.17).translate(-0.16, 0.02, 0), ...[-1, 1].map((s) => block(0.3, 0.2, 0.04, 2.9, 0.26, s * 0.9))]
  const k = CAR_LENGTH / 5.6
  return [body, dark, second].map((l) => mergeGeometries(l.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q })).scale(k, k, k))
}

const LABEL = { w: 128, h: 48 }
function labelTexture(text, back, ink) {
  const t = canvasTexture(LABEL.w, LABEL.h, (x) => {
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
  return t
}

// The field: `move(i, pose)` puts a car somewhere, `paint(i, car)` dresses it.
export function buildField(max, ink) {
  const group = new THREE.Group()
  const shapes = carShapes()
  const mats = [new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.15, flatShading: true }), new THREE.MeshStandardMaterial({ color: '#17191d', roughness: 0.75, flatShading: true }), new THREE.MeshStandardMaterial({ roughness: 0.5, flatShading: true })]
  const parts = shapes.map((g, k) => { const m = new THREE.InstancedMesh(g, mats[k], max); m.frustumCulled = false; group.add(m); return m })
  // A soft shadow under each car: the scenery's shadows are drawn once, before the cars move.
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.35 * CAR_LENGTH, 0.62 * CAR_LENGTH).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot('0,0,0', 0.75), transparent: true, depthWrite: false }), max)
  shade.frustumCulled = false
  shade.renderOrder = 2
  group.add(shade)
  const o = new THREE.Object3D()
  const c = new THREE.Color()
  const dressed = []
  const labels = []
  const hide = new THREE.Matrix4().makeScale(0, 0, 0)
  for (const p of [...parts, shade]) for (let i = 0; i < max; i++) p.setMatrixAt(i, hide)
  return {
    group,
    paint(i, car) {
      const key = `${car.color}|${car.accent}|${car.mark}|${car.code}`
      if (dressed[i] === key) return
      dressed[i] = key
      parts[0].setColorAt(i, c.set(car.color))
      parts[1].setColorAt(i, c.set('#ffffff'))
      parts[2].setColorAt(i, c.set(car.mark ?? car.accent))
      for (const p of parts) p.instanceColor.needsUpdate = true
      if (labels[i]) { labels[i].material.map.dispose(); labels[i].material.dispose(); group.remove(labels[i]) }
      const back = car.mark ?? 'rgba(12,14,18,.82)'
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(car.code, back, car.mark ? ink(car.mark) : '#ffffff'), depthTest: false, sizeAttenuation: false, transparent: true, fog: false }))
      s.center.set(0.5, 0)
      s.renderOrder = car.mark ? 12 : 10
      s.visible = false
      group.add(s)
      labels[i] = s
    },
    move(i, pose, size, label) {
      o.position.set(pose.x, pose.y + 0.22, pose.z)
      o.rotation.set(0, Math.atan2(-pose.hz, pose.hx), 0)
      o.scale.setScalar(size)
      o.updateMatrix()
      for (const p of parts) p.setMatrixAt(i, o.matrix)
      o.position.y += 0.02
      o.updateMatrix()
      shade.setMatrixAt(i, o.matrix)
      const s = labels[i]
      s.visible = label > 0
      if (label > 0) { s.position.set(pose.x, pose.y + 1.9 * size, pose.z); s.scale.set((label * LABEL.w) / LABEL.h, label, 1) }
    },
    hide(i) { for (const p of [...parts, shade]) p.setMatrixAt(i, hide); if (labels[i]) labels[i].visible = false },
    done() { for (const p of [...parts, shade]) p.instanceMatrix.needsUpdate = true },
  }
}

// The safety car: silver, with amber lights on the roof.
export function buildSafetyCar() {
  const group = new THREE.Group()
  const wheel = (x, z) => new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10).rotateX(Math.PI / 2).translate(x, 0.36, z)
  group.add(new THREE.Mesh(painted([[block(4.4, 0.6, 1.8, 0, 0.62, 0), '#d5dae1'], [block(2.1, 0.5, 1.5, -0.3, 1.12, 0), '#20242b'], [block(1.7, 0.08, 1.4, -0.3, 1.4, 0), '#d5dae1'], ...[[1.4, 0.8], [1.4, -0.8], [-1.4, 0.8], [-1.4, -0.8]].map(([x, z]) => [wheel(x, z), '#17191d'])]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 })))
  const lamp = new THREE.Mesh(block(0.3, 0.24, 1.1, -0.3, 1.56, 0), new THREE.MeshBasicMaterial({ color: '#ffb020' }))
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot('255,176,32', 0.95), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  glow.position.set(-0.3, 1.7, 0)
  glow.scale.set(6, 6, 1)
  group.add(lamp, glow)
  group.scale.setScalar(CAR_LENGTH / 5.6)
  return { group, flash(ms) { const on = Math.floor(ms / 220) % 2 === 0; glow.visible = on; lamp.material.color.set(on ? '#ffd27a' : '#b36a00') } }
}

// Loose specks: rain, spray behind the cars, smoke from a stopped one.
export function buildSpecks(count, rgb, size, opacity) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3).fill(-999), 3))
  const m = new THREE.Points(g, new THREE.PointsMaterial({ map: softDot(rgb, 0.9), size, transparent: true, opacity, depthWrite: false }))
  m.frustumCulled = false
  m.renderOrder = 3
  return m
}

export function buildRain(count = 900) {
  const g = new THREE.BufferGeometry()
  const p = new Float32Array(count * 6)
  const rnd = dice('rain')
  const drops = Array.from({ length: count }, () => [rnd() - 0.5, rnd(), rnd() - 0.5])
  g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#dfe9f3', transparent: true, opacity: 0.38, fog: false }))
  lines.frustumCulled = false
  return {
    lines,
    // Falls in a box `w` wide around the point looked at.
    fall(ms, at, w, share) {
      const n = Math.floor(count * share)
      for (let i = 0; i < n; i++) {
        const [x, y, z] = drops[i]
        const h = (((y - ms * 0.0011) % 1) + 1) % 1
        const px = at.x + x * w, py = h * w * 0.6, pz = at.z + z * w
        p.set([px, py, pz, px + w * 0.004, py + w * 0.028, pz], i * 6)
      }
      g.setDrawRange(0, n * 2)
      g.attributes.position.needsUpdate = true
    },
  }
}

// Frees everything a scene holds on the graphics card.
export function disposeScene(scene) {
  scene.traverse((o) => {
    o.geometry?.dispose()
    for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose() }
    o.dispose?.()
  })
}
