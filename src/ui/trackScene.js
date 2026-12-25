// The circuits in 3D (VISUALS.md, V6 and V8): everything but the cars, built from
// shapes in code out of the same outlines as the track map (trackLine.js), with
// each circuit's surroundings from data/scenery.js and its light from sky.js.
// Track3D.jsx moves the cars (raceCar.js) and the camera.
//
// The track is drawn wider and the cars bigger than life, as a model would be,
// so both can be seen.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TRACK_BY_ID } from '../engine/data/tracks.js'
import { SCENERY } from './data/scenery.js'
import { bladePicture, buildCrowd, crown, facade, grounded, leafy, noiseTexture, tarmac, tuft } from './nature.js'
import { block, canvasTexture, carpet, copies, grain, hoarding, painted, ribbon, softDot, strip } from './shapes.js'
import { buildSky } from './sky.js'
import { getProfile } from './speedProfile.js'
import { HALF, clamp, dice, smooth, trackLine } from './trackLine.js'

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

// Everything but the cars. `teams` are the garage colours along the pit lane,
// `stand` your team's, `names` go on the boards round the track; `wet` darkens the
// sky and shines the road. `lite` leaves some of it out for a phone; `mirror`
// (mirror.js) is what the road reflects.
export function buildCircuit(trackId, { teams = [], stand = '#ff5a36', wet = false, names = [], lite = false, mirror = null } = {}) {
  const look = SCENERY[trackId]
  const line = trackLine(trackId)
  const { n, place, pit, distance, wrap } = line
  const rnd = dice(trackId)
  const group = new THREE.Group()
  const sky = buildSky(look.night ? 'night' : look.light ?? 'day', wet, trackId)
  const night = sky.dark
  const lamplit = night || look.light === 'dusk'
  group.add(sky.group)
  const clock = { value: 0 } // seconds, for what waves and bobs
  const joy = { value: 0.15 } // how much the crowd has to cheer about
  const noise = noiseTexture()
  const flat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const add = (mesh, cast = false, take = true) => { mesh.castShadow = cast; mesh.receiveShadow = take; group.add(mesh); return mesh }

  // A material whose copies move a little: `code` may shift `transformed`, with
  // `clock` in seconds and `ph` different for every copy.
  const alive = (material, code) => {
    material.onBeforeCompile = (s) => {
      s.uniforms.clock = clock
      s.vertexShader = `uniform float clock;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        { float ph = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.61; ${code} }
        #endif`)
    }
    material.customProgramCacheKey = () => code
    return material
  }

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

  // Land, in patches of its two colours, with a grain: mown stripes on grass, dust in a town.
  const land = new THREE.PlaneGeometry(1900, 1600, 150, 126).rotateX(-Math.PI / 2)
  const p = land.attributes.position
  const paint = []
  const c1 = new THREE.Color(look.ground[0]).offsetHSL(0, -0.07, 0.01)
  const c2 = new THREE.Color(look.ground[1]).offsetHSL(0, -0.07, 0.01)
  const c = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const m = 0.5 + 0.35 * Math.sin(x * 0.021 + 1.3 * Math.sin(z * 0.017)) + 0.25 * Math.sin(z * 0.043 + x * 0.013) + (rnd() - 0.5) * 0.3
    c.copy(c1).lerp(c2, clamp(m, 0, 1)).multiplyScalar(0.94 + rnd() * 0.12)
    paint.push(c.r, c.g, c.b)
  }
  land.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3))
  const soil = grounded(new THREE.MeshLambertMaterial({ vertexColors: true }), noise, { mown: look.walls ? 0 : 0.09 })
  add(new THREE.Mesh(land, soil))

  // Water with small waves that drift, so it catches the sky.
  const ripples = canvasTexture(128, 128, (x, w) => {
    const img = x.createImageData(w, w)
    const waves = Array.from({ length: 14 }, () => [Math.round((rnd() - 0.5) * 14), Math.round((rnd() - 0.5) * 14), rnd() * 6.3, 0.4 + rnd()])
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      let nx = 0, nz = 0
      for (const [a, b, f, s] of waves) { const k = Math.cos(((a * i + b * j) / w) * Math.PI * 2 + f) * s; nx += a * k; nz += b * k }
      img.data.set([128 + nx * 1.6, 128 + nz * 1.6, 255, 255], (j * w + i) * 4)
    }
    x.putImageData(img, 0, 0)
  })
  ripples.colorSpace = THREE.NoColorSpace
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping
  const waterMat = new THREE.MeshStandardMaterial({ color: night ? '#16395c' : wet ? '#40596a' : look.walls ? '#17709b' : '#2b7ba6', roughness: wet ? 0.35 : 0.1, metalness: 0, envMapIntensity: 0.9, emissive: night ? '#0b1a2c' : '#000000', normalMap: ripples, normalScale: new THREE.Vector2(0.42, 0.42), side: THREE.DoubleSide })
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
      g.setAttribute('normal', new THREE.Float32BufferAttribute(list.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(list.flatMap((v, k) => (k % 3 === 0 ? [v / 26, list[k + 2] / 26] : [])), 2))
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
    for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, g.attributes.position.getX(i) / 26, g.attributes.position.getZ(i) / 26)
    add(new THREE.Mesh(g, waterMat))
    claim(mid.x, mid.z, R + 2)
  }

  // Beside the track: gravel on the outside of corners, painted tarmac where the
  // circuit has that, or a pavement in a town.
  const sharp = (i) => Math.abs(line.turn[wrap(i)])
  const outer = (i) => -Math.sign(line.turn[wrap(i)] || 1)
  const even = (list, w) => list.map((_, i) => { let t = 0; for (let k = -w; k <= w; k++) t += list[wrap(i + k)]; return t / (2 * w + 1) })
  // How far the ground opens up on each side: smooth all the way round, so nothing beside the track is broken up.
  const room = Object.fromEntries([-1, 1].map((s) => [s, even(Array.from({ length: n }, (_, i) => (look.walls || outer(i) !== s ? 0 : smooth((Math.max(sharp(i - 7), sharp(i), sharp(i + 7)) - 0.018) / 0.05))), 6)]))
  const strips = []
  const verge = night ? '#6d8053' : look.walls ? '#8a8c8c' : look.ground[1]
  const stones = grain(256, 90, rnd)
  add(new THREE.Mesh(carpet(line, 0, n, () => [-HALF - 1.6, HALF + 1.6], 0.06, () => verge, { scale: 9 }), soil))
  for (const s of look.walls ? [] : [-1, 1]) {
    const w = (i) => HALF + 6.6 * room[s][wrap(i)]
    if (look.runoff) {
      for (let k = 0; k < 6; k++) strips.push(strip(line, 0, n, (i) => [s * (HALF + (w(i) - HALF) * (k / 6)), 0.1], (i) => [s * (HALF + (w(i) - HALF) * ((k + 1) / 6)), 0.1], (i) => (w(i) > HALF + 0.3 ? look.runoff[k % look.runoff.length] : null)))
    } else {
      const sand = ['#cbb68a', '#d8c59b', '#cdb98d']
      add(new THREE.Mesh(carpet(line, 0, n, (i) => [HALF, HALF + (w(i) - HALF) * 0.5, w(i)].map((v) => v * s), 0.1, (i, k) => sand[k], { scale: 5, skip: (i) => w(i) < HALF + 0.3 }), grounded(new THREE.MeshLambertMaterial({ vertexColors: true, map: stones }), noise, { rough: 0.6 })))
    }
  }
  // The road: grain in the tarmac, rubber laid down along the racing line, most
  // of it where cars brake and turn, and dust off the line.
  const profile = getProfile(trackId)
  const brake = even(Array.from({ length: n }, (_, i) => clamp((profile.speedAt(i / n) - profile.speedAt((i + 9) / n)) / 70, 0, 1)), 4)
  const seams = grain(512, 40, rnd, (x, w) => {
    for (let k = 0; k < 26; k++) { x.fillStyle = `rgba(${k % 2 ? '0,0,0' : '255,255,255'},.05)`; x.beginPath(); x.ellipse(rnd() * w, rnd() * w, 30 + rnd() * 70, 60 + rnd() * 120, 0, 0, 7); x.fill() }
    x.strokeStyle = 'rgba(0,0,0,.16)'
    for (const at of [0.25, 0.75]) { x.beginPath(); x.moveTo(w * at, 0); x.lineTo(w * at, w); x.stroke() }
  })
  const base = new THREE.Color(wet ? '#34373d' : night ? '#85878c' : '#6b6d72')
  const rubber = new THREE.Color(wet ? '#1d1f23' : night ? '#3b3d42' : '#2f3035')
  const tone = new THREE.Color()
  const run = (i) => line.racingLine(i / n)
  const across = Array.from({ length: 15 }, (_, k) => -HALF + (k / 14) * HALF * 2)
  const road = tarmac(new THREE.MeshStandardMaterial({ vertexColors: true, map: seams, roughness: 0.86, metalness: 0 }), noise, { wet, mirror, shine: night ? 0.55 : look.light === 'dusk' ? 0.34 : 0.12 })
  add(new THREE.Mesh(carpet(line, 0, n, () => across, 0.16, (i, k, lat) => {
    const j = wrap(i)
    const laid = 0.34 + 0.4 * Math.max(brake[j], Math.min(1, sharp(j) / 0.06))
    return tone.copy(base).multiplyScalar(0.95 + 0.1 * Math.sin(j * 0.31) * Math.sin(j * 0.053 + 1)).lerp(rubber, laid * Math.exp(-(((lat - run(j)) / 0.95) ** 2)))
  }, { scale: 6 }), road)).name = 'road'
  add(new THREE.Mesh(carpet(line, Math.floor(line.entry * n), Math.ceil(line.exit * n), (i) => { const at = line.laneAt * line.laneRamp(i / n); return (pit > 0 ? [at - 1.4, at + 1.4] : [-at - 1.4, -at + 1.4]) }, 0.13, () => tone.copy(base).multiplyScalar(1.1), { scale: 6 }), road)).name = 'road'
  // Skid marks into the corners.
  const skids = []
  for (let i = 0; i < n; i++) {
    if (brake[i] < 0.45 || rnd() > 0.16) continue
    const off = (rnd() - 0.5) * 1.5
    const long = 5 + Math.floor(rnd() * 11)
    for (const side of [-0.62, 0.62]) if (rnd() < 0.8) skids.push(strip(line, i, i + long, (j) => [clamp(run(j) + off + side - 0.11, -HALF + 0.3, HALF - 0.5), 0.185], (j) => [clamp(run(j) + off + side + 0.11, -HALF + 0.5, HALF - 0.3), 0.185], () => '#000000'))
  }
  if (skids.length && !wet) add(new THREE.Mesh(mergeGeometries(skids), new THREE.MeshBasicMaterial({ color: '#0c0c0e', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })), false, false)
  const kerbs = []
  for (const s of [-1, 1]) {
    strips.push(strip(line, 0, n, () => [s * (HALF - 0.2), 0.21], () => [s * HALF, 0.21], () => (night ? '#ffffff' : '#eceef1')))
    // Kerbs: raised, red and white.
    const flat0 = (i) => Math.max(sharp(i - 4), sharp(i), sharp(i + 4)) <= 0.034
    kerbs.push(ribbon(line, 0, n, [[-0.04, 0.17], [0.16, 0.27], [0.5, 0.33], [0.74, 0.33], [0.95, 0.1]].map(([out, y]) => () => [s * (HALF + out), y]), 3.2, flat0))
  }
  const stripes = canvasTexture(64, 256, (x, w, h) => {
    for (const [y, color] of [[0, look.kerb ?? '#cf1f1a'], [h / 2, '#f2f2ef']]) {
      x.fillStyle = color
      x.fillRect(0, y, w, h / 2)
      x.fillStyle = 'rgba(0,0,0,.28)'
      x.fillRect(0, y, w, 5)
      for (let k = 0; k < 120; k++) { x.fillStyle = `rgba(20,20,22,${rnd() * 0.3})`; x.fillRect(rnd() * w, y + rnd() * (h / 2), 1 + rnd() * 2, 3 + rnd() * 16) }
    }
  })
  stripes.wrapT = THREE.RepeatWrapping
  stripes.anisotropy = 8
  add(new THREE.Mesh(mergeGeometries(kerbs), new THREE.MeshStandardMaterial({ map: stripes, roughness: wet ? 0.2 : 0.55 })))
  if (line.over != null) {
    // Suzuka's bridge: solid sides up to the crossing, with room for the track below.
    for (const s of [-1, 1]) {
      strips.push(strip(line, 0, n, () => [s * (HALF + 0.6), 0.8], (i) => [s * (HALF + 0.6), Math.abs(i / n - line.over) < 0.007 ? -0.9 : -line.Y[wrap(i)]], (i) => (line.Y[wrap(i)] > 0.25 ? '#b9bdc4' : null)))
    }
  }
  // Barriers all the way round, where nothing else is in the way, carrying
  // boards; in the tight corners tyres are stacked in front of them.
  const pitZone = (i) => { const f = ((i / n + 0.5) % 1) - 0.5; return f > line.entry - 0.004 && f < line.exit + 0.004 }
  const signs = names.length ? names : ['UF1']
  const INKS = [['#f3f4f6', '#14161b'], ['#12315f', '#ffffff'], ['#f3f4f6', '#b3201f'], ['#14161b', '#f3f4f6'], ['#c4281f', '#ffffff'], ['#f3f4f6', '#12315f'], ['#0f5f45', '#ffffff'], ['#f2c230', '#14161b']]
  const boards = canvasTexture(1024, signs.length * 96, (x) => signs.forEach((name, r) => {
    const [back, ink] = INKS[r % INKS.length]
    x.fillStyle = back
    x.fillRect(0, r * 96, 1024, 96)
    x.fillStyle = ink
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    let size = 74
    do x.font = `800 ${size}px 'Archivo Variable', system-ui, sans-serif`; while (x.measureText(name.toUpperCase()).width > 940 && (size -= 4) > 20)
    x.fillText(name.toUpperCase(), 512, r * 96 + 51)
  }))
  boards.anisotropy = 8
  // How far from the middle of the road the barrier stands, on each side.
  const wall = (f, s) => {
    const i = wrap(Math.round(f * n))
    return line.Y[i] > 0.2 || (s === pit && pitZone(i)) ? HALF + 1.5 : look.walls ? HALF + 1.2 : HALF + 2.2 + 6.8 * room[s][i]
  }
  const adverts = []
  const glows = []
  const tyres = []
  const mesh = []
  const posts = []
  const BOARD = 6 // samples to a board
  const lamp = night ? 0.55 : 0
  for (const s of [-1, 1]) {
    const lat = (i) => s * (look.walls ? HALF + 1.2 : HALF + 2.2 + 6.8 * room[s][wrap(i)])
    const clear = (i) => { const q = place(i / n, lat(i)); return distance(q.x, q.z) > HALF + 0.9 && 1 - s * line.turn[wrap(i)] * Math.abs(lat(i)) > 0.25 }
    const open = Array.from({ length: n + 1 }, (_, i) => line.Y[wrap(i)] > 0.2 || (s === pit && pitZone(i)) || !clear(i))
    const gap = (i) => open[wrap(i)] || open[wrap(i + 1)]
    adverts.push(hoarding(line, 0, n, lat, 0, 1, (i) => {
      if (gap(i)) return null
      const b = Math.floor(i / BOARD)
      const r = (b * 7 + (b >> 3) * 3 + (s > 0 ? 2 : 0)) % signs.length
      const u = (i % BOARD) / BOARD
      return [u, u + 1 / BOARD, 1 - (r + 1) / signs.length, 1 - r / signs.length]
    }))
    strips.push(strip(line, 0, n, (i) => [lat(i) + s * 0.1, 0], (i) => [lat(i) + s * 0.1, 1.02], (i) => (gap(i) ? null : '#868c95')))
    strips.push(strip(line, 0, n, (i) => [lat(i) - s * 0.02, 1.02], (i) => [lat(i) + s * 0.12, 1.02], (i) => (gap(i) ? null : '#d5d9df')))
    // By night a line of light runs along the foot and the top of the wall.
    if (night) for (const [y, h] of [[1.03, 0.055], [0.02, 0.05]]) glows.push(strip(line, 0, n, (i) => [lat(i) - s * 0.04, y], (i) => [lat(i) - s * 0.04, y + h], (i) => (gap(i) ? null : y > 1 ? '#ffffff' : stand)))
    // A fence over the barrier in a town, and in front of the main stand.
    const fenced = (i) => !gap(i) && (look.walls || (s === -pit && (i < 0.024 * n || i > 0.976 * n)))
    mesh.push(hoarding(line, 0, n, (i) => lat(i) + s * 0.06, 1, 3, (i) => (fenced(i) ? [(i * line.step) / 2, ((i + 1) * line.step) / 2, 0, 1] : null)))
    for (let i = 0; i < n; i += 3) if (fenced(i)) { const q = place(i / n, lat(i) + s * 0.06); posts.push({ x: q.x, y: 1, z: q.z, sx: 0.09, sy: 2.1, sz: 0.09 }) }
    if (!look.walls) for (let i = 0; i < n; i++) {
      if (gap(i) || outer(i) !== s || Math.max(sharp(i - 3), sharp(i), sharp(i + 3)) < 0.05) continue
      for (let k = 0; k < line.step / 0.66; k++) { const q = place((i + (k * 0.66) / line.step) / n, lat(i) - s * 0.42); tyres.push({ x: q.x, z: q.z, color: Math.floor(i / 4) % 3 ? '#1d1f23' : '#e8e9ea' }) }
    }
  }
  add(new THREE.Mesh(mergeGeometries(adverts), new THREE.MeshLambertMaterial({ map: boards, emissive: '#ffffff', emissiveMap: boards, emissiveIntensity: lamp * 0.5, side: THREE.DoubleSide })), true)
  if (glows.length) add(new THREE.Mesh(mergeGeometries(glows), new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.35, 1.35, 1.35), side: THREE.DoubleSide })), false, false)
  // Tyres, four high.
  add(copies(new THREE.LatheGeometry([[0.12, 0.02], ...[0, 1, 2, 3].flatMap((k) => [[0.29, k * 0.23 + 0.01], [0.345, k * 0.23 + 0.07], [0.345, k * 0.23 + 0.16], [0.29, k * 0.23 + 0.22]]), [0.17, 0.91], [0.15, 0.8]].map(([r, y]) => new THREE.Vector2(r, y)), 9), new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide }), tyres), true)
  if (posts.length) {
    const wire = canvasTexture(64, 64, (x) => { x.strokeStyle = 'rgba(205,212,222,.62)'; x.lineWidth = 2.4; for (let k = -64; k <= 64; k += 16) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 64, 64); x.moveTo(k + 64, 0); x.lineTo(k, 64); x.stroke() } })
    wire.wrapS = wire.wrapT = THREE.RepeatWrapping
    wire.anisotropy = 8
    add(new THREE.Mesh(mergeGeometries(mesh), new THREE.MeshLambertMaterial({ map: wire, transparent: true, depthWrite: false, side: THREE.DoubleSide })), false, false)
    add(copies(block(1, 1, 1, 0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#9aa2ad' }), posts))
  }

  // The pits: a wall, a garage and a board in each team's colour, crews
  // outside, a glass floor over them, and the trucks in the paddock behind.
  const a0 = Math.ceil((line.entry * 0.72) * n)
  const a1 = Math.floor((line.exit * 0.72) * n)
  const solid = []
  const people = []
  const flags = []
  const lat0 = line.laneAt + 2
  const clearPit = (i) => { const q = place(i / n, pit * (lat0 + 7)); const r = place(i / n, pit * lat0); return distance(q.x, q.z, wrap(i), 40) > HALF + 2 && distance(r.x, r.z, wrap(i), 40) > HALF + 2 }
  const pits = (i) => clearPit(i) && clearPit(i + 1)
  const only = (color) => (i) => (pits(i) ? (typeof color === 'function' ? color(i) : color) : null)
  const front = (y0, y1, color, out = 0) => solid.push(strip(line, a0, a1, () => [pit * (lat0 - out), y0], () => [pit * (lat0 - out), y1], only(color)))
  const garages = Math.max(1, teams.length)
  const teamAt = (i) => (teams.length ? teams[clamp(Math.floor(((i - a0) / (a1 - a0)) * garages), 0, garages - 1)] : '#3a3f48')
  strips.push(strip(line, a0, a1, () => [pit * (HALF + 1.1), 0], () => [pit * (HALF + 1.1), 0.8], () => '#dfe3e8'))
  strips.push(strip(line, a0, a1, () => [pit * (HALF + 1.1), 0.8], () => [pit * (HALF + 1.3), 0.8], () => '#c4282a'))
  front(0, 4.6, '#e9ecf0')
  front(0.05, 2.05, '#1b1e24', 0.05)
  front(2.12, 2.72, teamAt, 0.12)
  front(3, 4.1, '#2d4a63', 0.05)
  solid.push(strip(line, a0, a1, () => [pit * (lat0 - 0.7), 4.62], () => [pit * (lat0 + 6.2), 4.9], only('#f7f8fa')))
  solid.push(strip(line, a0, a1, () => [pit * (lat0 - 0.7), 4.3], () => [pit * (lat0 - 0.7), 4.62], only(stand)))
  solid.push(strip(line, a0, a1, () => [pit * (lat0 + 6), 0], () => [pit * (lat0 + 6), 4.85], only('#cfd4db')))
  solid.push(strip(line, a0, a1, () => [pit * (lat0 + 6.05), 1.4], () => [pit * (lat0 + 6.05), 3.6], only('#54708a')))
  const yaw = (q) => Math.atan2(-q.tz, q.tx)
  const pillars = []
  const trucks = []
  for (let g = 0; g <= garages; g++) {
    const at = a0 + (g / garages) * (a1 - a0)
    if (!pits(Math.floor(at))) continue
    const q = place(at / n, pit * (lat0 - 0.08))
    pillars.push({ x: q.x, z: q.z, sx: 0.4, sy: 2.75, sz: 0.3, ry: yaw(q) })
    if (g === garages) break
    const color = teams[g] ?? '#9aa2ad'
    for (let k = 0; k < 4; k++) { const m = place((at + ((k + 0.7) / 4.4) * ((a1 - a0) / garages)) / n, pit * (lat0 - 0.45 - rnd() * 0.35)); people.push({ x: m.x, y: 0.06, z: m.z, color }) }
    flags.push({ ...place((at + 1) / n, pit * (lat0 - 0.4)), y: 4.6, color })
    for (const [back, k] of [[9.2, 0.35], [11.4, 0.75]]) {
      const m = place((at + k * ((a1 - a0) / garages)) / n, pit * (lat0 + back))
      if (distance(m.x, m.z) < HALF + 4 || sea(m.x, m.z, 4)) continue
      trucks.push({ x: m.x, z: m.z, ry: yaw(m) + Math.PI / 2, color: k < 0.5 ? color : '#eef0f3' })
      claim(m.x, m.z, 2.4)
    }
  }
  add(copies(block(1, 1, 1, 0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#f4f5f7' }), pillars))
  add(copies(mergeGeometries([block(3.4, 1.5, 1.2, -0.3, 1.1, 0), block(0.8, 1.2, 1.15, 1.95, 0.85, 0)]), new THREE.MeshLambertMaterial(), trucks), true)
  for (let i = a0 - 6; i <= a1 + 6; i += 3) { const q = place(i / n, pit * (lat0 + 3)); claim(q.x, q.z, 6.5, 5) }

  // Stands opposite the pits and on the outside of the sharpest corners, full of people.
  const stands = [{ from: Math.round(-0.022 * n), to: Math.round(0.02 * n), s: -pit, off: HALF + 2.6 }]
  if (!look.walls) {
    const corners = Array.from({ length: n }, (_, i) => i).sort((a, b) => sharp(b) - sharp(a))
    for (const i of corners) {
      if (stands.length > 5) break
      if (stands.some((t) => Math.abs(wrap(i - (t.from + t.to) / 2 + n / 2) - n / 2) < 55)) continue
      stands.push({ from: i - 8, to: i + 8, s: outer(i), off: HALF + 10.5 })
    }
  } else stands.push({ from: Math.round(0.46 * n), to: Math.round(0.49 * n), s: pit, off: HALF + 2 })
  const crowd = ['#e8e8ea', '#c9ccd2', '#e0a37e', '#3b6fb5', '#c43c39', '#f0c23b', '#2f8f5b', stand, stand, '#8d5b3f', '#20242c', '#f29a3f']
  const SEATS = [['#2f62a8', '#e4e8ee'], ['#b9322d', '#e4e8ee'], [stand, '#30353e'], ['#1f7a57', '#e4e8ee']]
  const [ROWS, DEEP, RISE] = [8, 0.8, 0.62]
  const lift = (i) => 1.25 + i * RISE
  const heads = Math.max(2, Math.round(line.step / (lite ? 0.95 : 0.56)))
  const columns = []
  const roofLights = []
  stands.forEach((t, which) => {
    const ok = (i) => { const q = place(i / n, t.s * (t.off + 5.5)); const r = place(i / n, t.s * t.off); return line.Y[wrap(i)] < 0.1 && distance(q.x, q.z, wrap(i)) > HALF + 2 && distance(r.x, r.z, wrap(i), 14) > HALF + 1.5 && !sea(q.x, q.z, 1) && !(look.lake && Math.hypot(q.x - mid.x, q.z - mid.z) < mid.r - 9) }
    const on = (color) => (i) => (ok(i) && ok(i + 1) ? (typeof color === 'function' ? color(i) : color) : null)
    const seats = SEATS[which % SEATS.length]
    for (let k = 0; k < ROWS; k++) {
      const o = t.off + k * DEEP
      const y = lift(k)
      solid.push(strip(line, t.from, t.to, () => [t.s * o, y - RISE], () => [t.s * o, y], on('#9ba2ac')))
      solid.push(strip(line, t.from, t.to, () => [t.s * o, y], () => [t.s * (o + DEEP), y], on((i) => seats[Math.floor((i - t.from) / 4) % 2])))
      for (let i = t.from; i < t.to; i++) {
        if (!ok(i) || !ok(i + 1)) continue
        for (let j = 0; j < heads; j++) if (rnd() < 0.86) { const q = place((i + (j + 0.5 + (rnd() - 0.5) * 0.5) / heads) / n, t.s * (o + DEEP * 0.5 + rnd() * 0.15)); people.push({ x: q.x, y: y - 0.12, z: q.z, tall: 0.9 + rnd() * 0.2, color: crowd[Math.floor(rnd() * crowd.length)] }) }
      }
    }
    solid.push(strip(line, t.from, t.to, () => [t.s * (t.off + 6.45), 0], () => [t.s * (t.off + 6.45), 8.2], on((i) => (i % 4 ? '#8a929d' : '#6d747f'))))
    solid.push(strip(line, t.from, t.to, () => [t.s * (t.off + 0.0), 0], () => [t.s * (t.off + 0.0), 1.25], on(seats[0])))
    // The roof: a thin wing that leans out over the seats, on slim columns.
    solid.push(strip(line, t.from, t.to, () => [t.s * (t.off + 6.9), 8.3], () => [t.s * (t.off + 0.7), 9.5], on('#f5f6f8')))
    solid.push(strip(line, t.from, t.to, () => [t.s * (t.off + 6.9), 8.1], () => [t.s * (t.off + 0.7), 9.3], on('#c3cad3')))
    solid.push(strip(line, t.from, t.to, () => [t.s * (t.off + 0.7), 9.55], () => [t.s * (t.off + 0.7), 9.0], on(seats[0])))
    if (lamplit) roofLights.push(strip(line, t.from, t.to, () => [t.s * (t.off + 1.2), 9.12], () => [t.s * (t.off + 1.5), 9.06], on('#fff2d4')))
    for (let i = t.from; i <= t.to; i += 6) if (ok(i)) { const q = place(i / n, t.s * (t.off + 5.9)); columns.push({ x: q.x, z: q.z, sx: 0.16, sy: 8.6, sz: 0.16 }) }
    for (let i = t.from; i <= t.to; i += 4) if (ok(i)) { const q = place(i / n, t.s * (t.off + 6.4)); flags.push({ x: q.x, y: 8.4, z: q.z, color: [seats[0], '#ffffff', stand][(i >> 2) % 3 < 0 ? 0 : (i >> 2) % 3] }) }
    for (let i = t.from - 2; i <= t.to + 2; i += 3) { const q = place(i / n, t.s * (t.off + 3)); claim(q.x, q.z, 5.4, 9.4) }
  })
  add(copies(block(1, 1, 1, 0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#dfe3e8' }), columns), true)
  if (roofLights.length) add(new THREE.Mesh(mergeGeometries(roofLights), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.3), side: THREE.DoubleSide })), false, false)
  add(new THREE.Mesh(mergeGeometries(strips), flat))
  add(new THREE.Mesh(mergeGeometries(solid), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: night ? '#33353a' : '#000000' })), true)
  // The crowd, some of it on its feet, and flags in the wind.
  add(buildCrowd(people, clock, joy, { dim: night ? 0.62 : wet ? 0.6 : lamplit ? 0.7 : 1.15 }), false, false)
  add(copies(new THREE.PlaneGeometry(1.5, 0.85, 6, 1).translate(0.78, 1.75, 0), alive(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'transformed.z += sin(position.x * 3.6 - clock * 7.0 + ph * 6.0) * 0.14 * position.x; transformed.y -= 0.05 * position.x;'), flags.map((f) => ({ ...f, ry: 0.5 }))), false, false)
  add(copies(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 5).translate(0, 1.1, 0), new THREE.MeshLambertMaterial({ color: '#dfe3e8' }), flags.map((f) => ({ ...f, color: null }))), false, false)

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
  const gate = new THREE.Group()
  gate.add(new THREE.Mesh(painted([...[-1, 1].flatMap((s) => [[block(0.5, 6.7, 0.5, 0, 3.35, s * (HALF + 1.1)), '#2b2f37'], [block(0.56, 0.5, 0.56, 0, 1.2, s * (HALF + 1.1)), stand]]), [block(0.7, 1.7, HALF * 2 + 2.7, 0, 6, 0), '#15171c'], [block(0.8, 0.12, HALF * 2 + 2.8, 0, 6.9, 0), stand], [block(0.8, 0.12, HALF * 2 + 2.8, 0, 5.1, 0), stand]]), flat))
  const title = canvasTexture(1024, 200, (x) => {
    x.fillStyle = '#15171c'
    x.fillRect(0, 0, 1024, 200)
    x.fillStyle = '#ffffff'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    let size = 130
    const text = (TRACK_BY_ID[trackId]?.name ?? 'UF1').toUpperCase()
    do x.font = `800 ${size}px 'Archivo Variable', system-ui, sans-serif`; while (x.measureText(text).width > 960 && (size -= 6) > 30)
    x.fillText(text, 512, 106)
  })
  for (const s of [-1, 1]) gate.add(new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 2.5, 1.55).rotateY((s * Math.PI) / 2).translate(s * 0.37, 6, 0), new THREE.MeshLambertMaterial({ map: title, emissive: '#ffffff', emissiveMap: title, emissiveIntensity: 0.25 })))
  const g0 = place(6 / line.length)
  gate.position.set(g0.x, 0, g0.z)
  gate.rotation.y = ry(g0)
  gate.traverse((o) => { o.castShadow = o.receiveShadow = true })
  group.add(gate)

  // Big screens, facing the track from behind the barriers.
  const screen = canvasTexture(256, 144, (x) => {
    const g = x.createLinearGradient(0, 0, 256, 144)
    g.addColorStop(0, '#16233f')
    g.addColorStop(1, '#0a0f1d')
    x.fillStyle = g
    x.fillRect(0, 0, 256, 144)
    const [w, h] = [Math.max(...line.X) - Math.min(...line.X), Math.max(...line.Z) - Math.min(...line.Z)]
    const k = Math.min(190 / w, 100 / h)
    x.strokeStyle = '#ffffff'
    x.lineWidth = 5
    x.lineJoin = 'round'
    x.beginPath()
    line.X.forEach((v, i) => x[i ? 'lineTo' : 'moveTo'](128 + (v - Math.min(...line.X) - w / 2) * k, 76 + (line.Z[i] - Math.min(...line.Z) - h / 2) * k))
    x.closePath()
    x.stroke()
    x.fillStyle = stand
    x.fillRect(0, 0, 256, 9)
  })
  let screens = 0
  for (let i = Math.round(n * 0.12); i < n && screens < 4; i += 3) {
    for (const s of [outer(i), -outer(i)]) {
      const q = place(i / n, s * (HALF + (look.walls ? 5.5 : 13.5)))
      if (distance(q.x, q.z) < HALF + (look.walls ? 4 : 9) || sea(q.x, q.z, 5) || !free(q.x, q.z, 4)) continue
      const m = new THREE.Group()
      m.add(new THREE.Mesh(painted([[block(7.4, 4.4, 0.5, 0, 4.7, -0.3), '#79818c'], [block(0.3, 2.6, 0.3, -2.4, 1.3, -0.3), '#5b636e'], [block(0.3, 2.6, 0.3, 2.4, 1.3, -0.3), '#5b636e']]), flat))
      m.add(new THREE.Mesh(new THREE.PlaneGeometry(7, 3.95).translate(0, 4.7, 0), new THREE.MeshBasicMaterial({ map: screen, toneMapped: false })))
      const to = place(i / n)
      m.position.set(q.x, 0, q.z)
      m.rotation.y = Math.atan2(to.x - q.x, to.z - q.z)
      m.traverse((o) => { o.castShadow = true })
      group.add(m)
      claim(q.x, q.z, 4.5, 7)
      screens++
      i += Math.round(n * 0.2)
      break
    }
  }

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
      const m = new THREE.Mesh(painted(LANDMARKS[look.landmark]()), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
      if (lamplit) { m.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${night ? '1.5' : '0.7'};`) } }
      m.position.set(spot.x, 0, spot.z)
      add(m, true)
      claim(spot.x, spot.z, 15)
    }
  }

  // Buildings: close together in a town, and a few farms and houses elsewhere.
  const blocks = []
  const beacons = []
  const cottages = []
  const urban = look.town > 0.2
  const TOWN = night ? ['#59616f', '#6b7280', '#4b5563', '#7a6f63'] : trackId === 'monaco' ? ['#f0dcb8', '#e8c39a', '#f5ead6', '#dba981', '#f2e2c4'] : ['#d9dce1', '#c3c9d1', '#e8e3d8', '#aeb7c2', '#cdbfae']
  for (let x = -330; x <= 330; x += 11) for (let z = -260; z <= 230; z += 11) {
    const px = x + (rnd() - 0.5) * 5
    const pz = z + (rnd() - 0.5) * 5
    const d = distance(px, pz)
    const w = 5 + rnd() * 4
    // Outside a town, houses gather in a few villages.
    const dense = urban ? look.town * (0.75 + 0.45 * Math.sin(px * 0.03 + 2) * Math.cos(pz * 0.035)) * (d > 90 ? 0.55 : 1) : look.town * 9 * smooth((Math.sin(px * 0.019 + 2.2) * Math.cos(pz * 0.023 + 0.6) - 0.62) / 0.2)
    if (rnd() > dense || d < HALF + 3 + w * 0.72 || sea(px, pz, w) || !free(px, pz, w * 0.7)) continue
    if (!urban) {
      cottages.push({ x: px, z: pz, sx: 3.4 + rnd() * 1.8, sy: 2.6 + rnd(), sz: 2.8 + rnd() * 0.8, ry: rnd() * 6.3, color: ['#f1ece0', '#e6d8c0', '#f7f5f0', '#d9c6ab'][Math.floor(rnd() * 4)], roof: ['#a5482f', '#8f3f2b', '#6b4a3c', '#5a6069'][Math.floor(rnd() * 4)] })
      claim(px, pz, 3.4, 4.2)
      continue
    }
    // Low by the track and in the middle of it, so the cars stay in view; towers further out.
    const tall = smooth((d - 16) / 60) * (inside(px, pz) ? 0.25 : 1) * (pz > 60 ? 0.35 : 1)
    const h = 2.4 + rnd() * (d < 18 ? 1.6 : 4.5) + tall * rnd() * rnd() * (night ? 62 : trackId === 'monaco' ? 24 : 38)
    blocks.push({ x: px, y: 0, z: pz, sx: w, sy: h, sz: 5 + rnd() * 4, ry: rnd() * 0.3, color: TOWN[Math.floor(rnd() * TOWN.length)] })
    claim(px, pz, w * 0.6, h)
  }
  const house = block(1, 1, 1, 0, 0.5, 0)
  if (blocks.length) {
    add(copies(house, facade(new THREE.MeshStandardMaterial({ roughness: 0.85 }), noise, { lit: night ? 1.05 : lamplit ? 0.9 : wet ? 0.5 : 0 }), blocks), true)
    // Red lamps on the tallest roofs, and signs in light down some of the walls.
    if (lamplit) {
      for (const b of blocks) if (b.sy > 22) beacons.push({ x: b.x, y: b.sy + 1.6, z: b.z })
      const NEON = ['#ff2d6b', '#21d4fd', '#ffb52e', '#7c4dff', '#2bff9a', stand]
      const signs1 = blocks.filter((b, i) => b.sy > 7 && i % 3 === 0).map((b, i) => ({ x: b.x + Math.sin(b.ry) * (b.sz / 2 + 0.08), y: b.sy * 0.55, z: b.z + Math.cos(b.ry) * (b.sz / 2 + 0.08), sx: i % 2 ? 0.5 : b.sx * 0.7, sy: i % 2 ? b.sy * 0.6 : 0.7, sz: 0.12, ry: b.ry, color: NEON[i % NEON.length] }))
      add(copies(block(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.9, 1.9) }), signs1), false, false)
    }
    // Plant on the roofs, and a parapet.
    add(copies(block(1, 1, 1, 0, 0.5, 0), new THREE.MeshLambertMaterial({ color: night ? '#3c434e' : '#b4bac2' }), blocks.map((b, i) => ({ x: b.x + (i % 3 - 1) * 0.8, y: b.sy, z: b.z + (i % 2 ? 0.7 : -0.5), sx: b.sx * 0.35, sy: 0.7 + (i % 3) * 0.35, sz: b.sz * 0.3, ry: b.ry }))), true)
  }
  if (cottages.length) {
    const gable = new THREE.BufferGeometry()
    const e = 0.56
    const [a, b, d, f, r1, r2] = [[-e, 0.62, -e], [e, 0.62, -e], [e, 0.62, e], [-e, 0.62, e], [-e, 1.05, 0], [e, 1.05, 0]]
    gable.setAttribute('position', new THREE.Float32BufferAttribute([f, d, r2, f, r2, r1, b, a, r1, b, r1, r2, a, f, r1, d, b, r2].flat(), 3))
    gable.computeVertexNormals()
    add(copies(gable, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), cottages.map((h) => ({ ...h, color: h.roof }))), true)
    const walls = block(1, 0.64, 1, 0, 0.32, 0)
    add(copies(walls, new THREE.MeshLambertMaterial(), cottages), true)
  }

  // Car parks, full on a race day.
  const parked = []
  const PAINT = ['#d8dce2', '#23262c', '#8d96a2', '#b3292a', '#2f5fa5', '#f4f5f7', '#5b6470', '#3c6b52']
  for (let tries = 0, lots = 0; tries < 500 && lots < (look.walls ? 1 : 4); tries++) {
    const x = (rnd() - 0.5) * 440
    const z = (rnd() - 0.5) * 320
    const d = distance(x, z)
    if (d < 20 || d > 60 || sea(x, z, 16) || !free(x, z, 15)) continue
    const turned = rnd() * 6.3
    const [cos, sin] = [Math.cos(turned), Math.sin(turned)]
    for (let a = 0; a < 6; a++) for (let b = 0; b < 13; b++) {
      if (rnd() < 0.12) continue
      const [u, v] = [(b - 6) * 1.75, (a - 2.5) * 3.4 + (a % 2 ? -0.5 : 0.5)]
      parked.push({ x: x + u * cos + v * sin, z: z - u * sin + v * cos, ry: turned + Math.PI / 2, color: PAINT[Math.floor(rnd() * PAINT.length)] })
    }
    claim(x, z, 15)
    lots++
  }
  add(copies(mergeGeometries([block(2.3, 0.5, 1, 0, 0.5, 0), block(1.2, 0.4, 0.86, -0.12, 0.92, 0)]), new THREE.MeshLambertMaterial(), parked), true)

  // Trees, in woods and on their own, and bushes at their feet.
  const woods = []
  const bushes = []
  const GREENS = { pine: ['#46743f', '#3b6b3c', '#528248', '#5a8a4a'], round: ['#6a9c46', '#588c3f', '#7aa94f', '#8aa84c', '#9aa648'], palm: ['#6aa352', '#77b05a'] }[look.kind]
  const most = lite ? 900 : 1500
  for (let k = 0; k < 5200 && woods.length < most; k++) {
    const x = (rnd() - 0.5) * 760
    const z = (rnd() - 0.5) * 600
    const d = distance(x, z)
    const patch = 0.5 + 0.5 * Math.sin(x * 0.028 + 4 + 1.5 * Math.sin(z * 0.023)) * Math.cos(z * 0.031 + 1)
    if (rnd() > look.trees * patch * 1.3 || d < HALF + (look.walls ? 3.2 : 9.5) || sea(x, z, 3) || !free(x, z, 1.5)) continue
    const size = 1.1 + rnd() * 1.1 - (d < 16 ? 0.4 : 0)
    woods.push({ x, z, sx: size, sy: size * (0.85 + rnd() * 0.35), ry: rnd() * 6.3, color: GREENS[Math.floor(rnd() * GREENS.length)] })
    if (d < 70 && rnd() < 0.5) bushes.push({ x: x + (rnd() - 0.5) * 4, z: z + (rnd() - 0.5) * 4, sx: 0.5 + rnd() * 0.7, ry: rnd() * 6, color: GREENS[Math.floor(rnd() * GREENS.length)] })
  }
  const wind = 'transformed.x += sin(clock * 1.3 + ph * 6.0) * 0.012 * position.y * position.y; transformed.z += cos(clock * 1.7 + ph * 9.0 + position.x) * 0.02 * position.y;'
  // Thick with leaves beside the track, plainer in the distance.
  const by = [woods.filter((t) => distance(t.x, t.z) < 42), woods.filter((t) => distance(t.x, t.z) >= 42)]
  by.forEach((some, far) => {
    const { m, dress } = leafy(look.kind, sky.sunDir)
    add(copies(crown(look.kind, far ? (lite ? 0.14 : 0.27) : lite ? 0.42 : 0.9), dress(alive(m, wind)), some), true, false)
  })
  const trunk = look.kind === 'palm' ? new THREE.CylinderGeometry(0.13, 0.24, 4.5, 7).translate(0, 2.25, 0) : new THREE.CylinderGeometry(0.09, 0.19, 2.6, 7).translate(0, 1.3, 0)
  add(copies(trunk, new THREE.MeshLambertMaterial({ color: look.kind === 'palm' ? '#8a7154' : '#6a5340' }), woods.map((t) => ({ ...t, color: null }))), look.kind === 'palm', false)
  {
    const { m, dress } = leafy('round', sky.sunDir)
    add(copies(crown('round', 0.32).translate(0, -1.5, 0).scale(0.62, 0.5, 0.62), dress(alive(m, 'transformed.x += sin(clock * 1.9 + ph * 7.0) * 0.03 * position.y;')), bushes.filter((b) => distance(b.x, b.z) > HALF + (look.walls ? 3 : 8.5))), true, false)
  }

  // Long grass beside the road, and flowers in it on a fine day.
  if (!lite && !look.walls) {
    const blades = []
    const inks = [c1, c2].map((k) => k.clone())
    const FLOWERS = ['#f7f3e3', '#ffd84a', '#e8527c']
    for (let k = 0; k < 19000; k++) {
      const i = rnd() * n
      const s = rnd() < 0.5 ? -1 : 1
      const j = wrap(Math.floor(i))
      const edge = HALF + 2.2 + 6.8 * room[s][j]
      const lat = rnd() < 0.6 ? edge + 0.4 + rnd() * rnd() * 11 : HALF + 1.5 + rnd() * (edge - HALF - 1.7)
      if (room[s][j] > 0.04 && lat < edge) continue
      const q = place(i / n, s * lat)
      if (line.Y[j] > 0.2 || sea(q.x, q.z, 2) || distance(q.x, q.z) < Math.min(lat - 0.4, HALF + 1.3) || (s === pit && pitZone(j)) || !free(q.x, q.z, 0.3)) continue
      const flower = !wet && lat > edge && rnd() < 0.05
      c.copy(inks[0]).lerp(inks[1], rnd()).multiplyScalar(1.5 + rnd() * 0.6)
      blades.push({ x: q.x, y: 0.02, z: q.z, sx: 0.55 + rnd() * 0.5, sy: (lat < edge ? 0.45 : 0.8) + rnd() * 0.6, ry: rnd() * 3.1, color: flower ? FLOWERS[Math.floor(rnd() * 3)] : `#${c.getHexString()}` })
    }
    const { m, dress } = leafy(bladePicture(), sky.sunDir)
    const field = add(copies(tuft(), dress(alive(m, 'transformed.x += (sin(clock * 2.1 + ph * 5.0) * 0.12 + sin(clock * 5.3 + ph * 11.0) * 0.04) * position.y;')), blades))
    field.name = 'grass'
  }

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
  // The land rises towards the horizon: mountains where there are some, a gentle
  // roll where not, wooded lower down and paler with distance.
  const [HX, HR] = lite ? [128, 9] : [256, 16]
  const ridge = []
  const tints = []
  const waves = Array.from({ length: 9 }, (_, k) => [2 + k * 3 + Math.floor(rnd() * 3), rnd() * 6.3, rnd() * 6.3, 1 / (1 + k * 0.75)])
  const [forest, bare] = [new THREE.Color(look.hills ? '#40603a' : look.ground[1]), new THREE.Color(look.hills ? '#8b8a72' : look.ground[0])]
  for (let r = 0; r <= HR; r++) for (let k = 0; k <= HX; k++) {
    const u = r / HR
    const a = ((k % HX) / HX) * Math.PI * 2
    const far = 420 + u * 560
    const x = Math.cos(a) * far
    const z = Math.sin(a) * far * 0.9
    let h = 0
    let total = 0
    for (const [f, p0, p1, w] of waves) { h += (1 - Math.abs(Math.sin(a * f * 0.5 + p0 + u * 4 * Math.sin(p1)))) * w; total += w }
    h = (h / total) ** 1.5 * 1.75
    const wetland = sea(x, z, 40)
    const tall = wetland ? 0 : smooth((u - 0.04) / 0.72) * (look.hills ? 175 : 24) * (0.1 + h)
    ridge.push(x, r === 0 || wetland ? -2 : tall, z)
    c.copy(c1).lerp(forest, smooth(u / 0.3)).lerp(bare, look.hills ? smooth((tall - 95) / 70) * 0.8 : 0).multiplyScalar(0.86 + 0.26 * h)
    tints.push(c.r, c.g, c.b)
  }
  const faces = []
  for (let r = 0; r < HR; r++) for (let k = 0; k < HX; k++) { const a = r * (HX + 1) + k; faces.push(a, a + 1, a + HX + 1, a + 1, a + HX + 2, a + HX + 1) }
  const hills = new THREE.BufferGeometry()
  hills.setAttribute('position', new THREE.Float32BufferAttribute(ridge, 3))
  hills.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3))
  hills.setIndex(faces)
  hills.computeVertexNormals()
  add(new THREE.Mesh(hills, grounded(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), noise, { rough: 0.3 })), false, false)

  // Floodlights: a mast every so often, and the pool of light under it.
  const lamps = []
  if (lamplit) {
    const masts = []
    const pools = []
    for (let i = 0; i < n; i += 13) {
      const s = (i / 13) % 2 ? 1 : -1
      const q = place(i / n, s * (HALF + (look.walls ? 1.9 : 3.4 + 6.8 * room[s][i])))
      if (distance(q.x, q.z) < HALF + 1.3) continue
      const m = place(i / n)
      masts.push({ x: q.x, z: q.z, ry: Math.atan2(-(m.z - q.z), m.x - q.x) })
      const l = Math.hypot(m.x - q.x, m.z - q.z)
      lamps.push({ x: q.x + ((m.x - q.x) / l) * 1.4, y: 8.9, z: q.z + ((m.z - q.z) / l) * 1.4 })
      pools.push({ x: m.x, y: 0.29, z: m.z, sx: 21, color: '#fff1d2' })
    }
    add(copies(mergeGeometries([new THREE.CylinderGeometry(0.09, 0.15, 9, 6).translate(0, 4.5, 0), block(1.5, 0.12, 0.12, 0.7, 9, 0)]), new THREE.MeshLambertMaterial({ color: '#7f8894' }), masts))
    add(copies(block(0.9, 0.16, 1.5, 1.4, 8.92, 0), new THREE.MeshBasicMaterial({ color: '#fff6dc', toneMapped: false }), masts))
    const pool = copies(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot('255,255,255', night ? 0.26 : 0.12), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), pools)
    pool.renderOrder = 1
    add(pool, false, false)
  }

  // An airship over the circuit on a fine day.
  const airship = new THREE.Group()
  if (!wet) {
    const side = canvasTexture(256, 96, (x) => { x.fillStyle = '#fff'; x.font = `italic 900 92px 'Archivo Variable', system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('UF1', 128, 52) })
    airship.add(new THREE.Mesh(painted([[new THREE.SphereGeometry(1, 20, 12).scale(13, 3.8, 3.8), stand], [block(4, 1.3, 1.5, 1, -4.1, 0), '#e8ebef'], [block(3.4, 5.6, 0.25, -11, 0, 0), '#f4f5f7'], [block(3.4, 0.25, 5.6, -11, 0, 0), '#f4f5f7']]), new THREE.MeshLambertMaterial({ vertexColors: true })))
    for (const s of [-1, 1]) airship.add(new THREE.Mesh(new THREE.PlaneGeometry(9, 3.4).rotateY(s > 0 ? 0 : Math.PI).translate(0.5, 0.3, s * 3.86), new THREE.MeshBasicMaterial({ map: side, transparent: true, depthWrite: false })))
    group.add(airship)
  }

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

  return {
    group, line, night, sky, sun: sky.sun, blocked, lamps, beacons, fog: sky.fog, brake, joy, wet, wall,
    // Moves what moves by itself: flags, the crowd, water, the airship.
    tick(ms) {
      clock.value = (ms / 1000) % 3600
      ripples.offset.set((ms * 0.000012) % 1, (ms * 0.00002) % 1)
      const a = ms * 0.00002 + 2
      airship.position.set(Math.cos(a) * 210, 74 + Math.sin(ms * 0.0003) * 1.5, Math.sin(a) * 150 - 60)
      airship.rotation.y = -a - Math.PI / 2
    },
  }
}

// Frees everything a scene holds on the graphics card.
export function disposeScene(scene) {
  scene.traverse((o) => {
    o.geometry?.dispose()
    for (const m of [o.material].flat()) if (m) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose() }
    o.dispose?.()
  })
}
