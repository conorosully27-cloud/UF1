// Building blocks for the 3D views (trackScene.js, raceCar.js): shapes made in
// code, and pictures painted on a canvas to lay on them.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// A strip along the circuit between two rails, each `(i) => [lateral, height]`
// for sample `i`, in one flat colour a piece. `color(i)` may return null to
// leave a gap.
export function strip(line, from, to, railA, railB, color) {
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

export const block = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

// Shapes that never move, gathered by colour and drawn as one mesh.
export function painted(list) {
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

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export const softDot = (rgb, strength) => canvasTexture(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31)
  g.addColorStop(0, `rgba(${rgb},${strength})`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
})

// Many copies of one shape: `items` of `{ x, y, z, sx, sy, sz, ry, color }`.
export function copies(geometry, material, items) {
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

// A smooth carpet along the circuit: `lats(i)` gives the points across it at
// sample `i`, `tint(i, k)` the colour of point `k`, `y` its height and `scale` the
// size in metres of the picture laid on it. `skip(i)` leaves a gap.
export function carpet(line, from, to, lats, y, tint, { scale = 8, skip = () => false } = {}) {
  const pos = [], col = [], uv = [], index = []
  const c = new THREE.Color()
  const across = lats(from).length
  const q = {}
  for (let i = from; i <= to; i++) {
    const row = lats(i)
    for (let k = 0; k < across; k++) {
      line.place(i / line.n, row[k], q)
      pos.push(q.x, q.y + y, q.z)
      c.set(tint(i, k, row[k]))
      col.push(c.r, c.g, c.b)
      uv.push(row[k] / scale, (i * line.step) / scale)
    }
    if (i === to || skip(i)) continue
    const a = (i - from) * across
    for (let k = 0; k < across - 1; k++) {
      // Wound to face up, whichever way round the points run.
      if (row[k + 1] > row[k]) index.push(a + k, a + k + 1, a + across + k, a + k + 1, a + across + k + 1, a + across + k)
      else index.push(a + k, a + across + k, a + k + 1, a + k + 1, a + across + k, a + across + k + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}

// An upright strip with a picture on it, facing the track. `lat(i)` is where it
// stands, `tile(i)` the piece of the picture for the step from `i`: `[u0, u1, v0, v1]`,
// or null for a gap.
export function hoarding(line, from, to, lat, y0, y1, tile) {
  const pos = [], uv = [], nor = []
  const at = (i, y) => { const p = line.place(i / line.n, lat(i)); return [p.x, p.y + y, p.z] }
  for (let i = from; i < to; i++) {
    const t = tile(i)
    if (!t) continue
    const [a, b, c, d] = [at(i, y0), at(i + 1, y0), at(i, y1), at(i + 1, y1)]
    const q = line.place(i / line.n, 0)
    const s = lat(i) > 0 ? 1 : -1
    // Read from the track, the way of travel runs to the left on its right-hand side.
    const [u0, u1] = s > 0 ? [1 - t[0], 1 - t[1]] : [t[0], t[1]]
    const v = [[a, u0, t[2]], [b, u1, t[2]], [c, u0, t[3]], [b, u1, t[2]], [d, u1, t[3]], [c, u0, t[3]]]
    for (const [p, u, w] of s > 0 ? [v[0], v[2], v[1], v[3], v[5], v[4]] : v) { pos.push(...p); uv.push(u, w); nor.push(s * q.tz, 0, -s * q.tx) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return g
}

// Grain to lay over a flat colour: speckles about white, `rough` strong, with
// `more(x, size)` to paint on top. Tiles.
export function grain(size, rough, rnd, more) {
  const t = canvasTexture(size, size, (x) => {
    const img = x.createImageData(size, size)
    for (let i = 0; i < size * size; i++) { const v = 255 - rnd() * rough; img.data.set([v, v, v, 255], i * 4) }
    x.putImageData(img, 0, 0)
    more?.(x, size)
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

// A ribbon along the circuit with a cross-section: `rails` are functions of a
// sample giving `[lateral, height]`, the picture runs across once and repeats
// every `long` metres. `skip(i)` leaves a gap.
export function ribbon(line, from, to, rails, long, skip = () => false) {
  const pos = [], uv = [], index = []
  const across = rails.length
  const q = {}
  for (let i = from; i <= to; i++) {
    rails.forEach((r, k) => {
      const [lat, y] = r(i)
      line.place(i / line.n, lat, q)
      pos.push(q.x, q.y + y, q.z)
      uv.push(k / (across - 1), (i * line.step) / long)
    })
    if (i === to || skip(i)) continue
    const a = (i - from) * across
    const right = rails[across - 1](i)[0] > rails[0](i)[0]
    for (let k = 0; k < across - 1; k++) {
      const [p, r, s, t] = [a + k, a + k + 1, a + across + k, a + across + k + 1]
      if (right) index.push(p, r, s, r, t, s); else index.push(p, s, r, r, s, t)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
