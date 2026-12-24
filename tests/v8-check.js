// Visuals V8 check: the race as a broadcast.
//   1. Every circuit is built, dry and wet, for a computer and for a phone:
//      no broken shapes, nothing standing on the road or in the pit lane, and
//      not too much to draw.
//   2. A circuit is the same every time it is built.
//   3. The cars carry the tyres they are on and their team's second colour.
//   (How it looks is judged in the browser.)
// Usage: node tests/v8-check.js

import { Matrix4, Vector3 } from 'three'
import { startSeason } from '../src/engine/game.js'
import { beginWeekend, incidentDue, resolveIncident, beginPractice, toQualifying, runQualifying, startRace, nextLap, followStrategist } from '../src/engine/live.js'
import { TRACKS } from '../src/engine/data/tracks.js'
import { SCENERY } from '../src/ui/data/scenery.js'
import { HALF } from '../src/ui/trackLine.js'
import { frameSnapshot, sceneCars } from '../src/ui/circuit.js'
import { testGame, check, summarize } from './helpers.js'

// Pictures are painted on a canvas, which only a browser has. A stand-in that
// takes every brush stroke and keeps nothing will do for the shapes.
const brush = () => new Proxy({}, {
  get: (o, k) => k in o ? o[k]
    : k === 'createImageData' || k === 'getImageData' ? (...a) => { const [w, h] = a.slice(-2); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } }
      : k === 'measureText' ? (s) => ({ width: String(s).length * 10 })
        : () => ({ addColorStop() {} }),
  set: (o, k, v) => { o[k] = v; return true },
})
globalThis.document = { createElement: () => { const c = { width: 0, height: 0, style: {} }; const b = brush(); c.getContext = () => b; return c } }
const { buildCircuit, disposeScene } = await import('../src/ui/trackScene.js')

const teams = ['#ff8000', '#e8002d', '#27f4d2', '#3671c6', '#229971', '#ff87bc', '#64c4ff', '#6692ff', '#b6babd', '#d4a373', '#ffd700', '#ff5a36']
const names = ['Riverton Foods', 'Apex Composites', 'Cobalt Software']

// Goes over every corner of everything in a scene, in place.
function corners(group, see) {
  let triangles = 0
  group.updateMatrixWorld(true)
  const at = new Matrix4()
  const v = new Vector3()
  group.traverse((o) => {
    if (!o.isMesh) return
    const pos = o.geometry.attributes.position
    const count = o.isInstancedMesh ? o.count : 1
    triangles += ((o.geometry.index?.count ?? pos.count) / 3) * count
    for (let i = 0; i < count; i++) {
      if (o.isInstancedMesh) { o.getMatrixAt(i, at); at.premultiply(o.matrixWorld) } else at.copy(o.matrixWorld)
      for (let k = 0; k < pos.count; k++) see(v.fromBufferAttribute(pos, k).applyMatrix4(at), o)
    }
  })
  return triangles
}

const broken = []
const blocked = []
const heavy = []
const differs = []
let most = 0
for (const { id } of TRACKS) {
  for (const [wet, lite] of [[false, false], [true, true]]) {
    const at = `${id}${wet ? ' wet' : ''}`
    const c = buildCircuit(id, { teams, stand: teams[0], wet, names, lite })
    const { line } = c
    c.tick(5000)
    // The road, in squares, to find what is over it.
    const road = new Map()
    for (let i = 0; i < line.n; i++) {
      const key = `${Math.floor(line.X[i] / 8)},${Math.floor(line.Z[i] / 8)}`
      if (!road.has(key)) road.set(key, [])
      road.get(key).push(i)
    }
    let nan = 0
    let over = 0
    let sum = 0
    const triangles = corners(c.group, (p) => {
      if (!Number.isFinite(p.x + p.y + p.z)) { nan++; return }
      sum = (sum * 31 + Math.round(p.x * 100) + Math.round(p.y * 100) * 7 + Math.round(p.z * 100) * 13) % 1e9
      const gx = Math.floor(p.x / 8)
      const gz = Math.floor(p.z / 8)
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of road.get(`${gx + a},${gz + b}`) ?? []) {
        // From above the kerbs to above a car; Suzuka's bridge passes over at 4 and more.
        const up = p.y - line.Y[i]
        if (up > 0.6 && up < 2.6 && Math.hypot(p.x - line.X[i], p.z - line.Z[i]) < HALF - 0.3) { over++; return }
      }
    })
    if (nan) broken.push(`${at}: ${nan} corners`)
    if (over) blocked.push(`${at}: ${over} corners`)
    if (triangles > (lite ? 400000 : 600000)) heavy.push(`${at}: ${Math.round(triangles / 1000)}k`)
    most = Math.max(most, triangles)
    if (id === 'monza' && !wet) {
      let again = 0
      const twin = buildCircuit(id, { teams, stand: teams[0], wet, names, lite })
      twin.tick(5000)
      corners(twin.group, (p) => { again = (again * 31 + Math.round(p.x * 100) + Math.round(p.y * 100) * 7 + Math.round(p.z * 100) * 13) % 1e9 })
      if (again !== sum) differs.push(id)
      disposeScene(twin.group)
    }
    disposeScene(c.group)
  }
}
check('every circuit is built without broken shapes', broken.length === 0, broken.join(', '))
check('nothing stands on the road', blocked.length === 0, blocked.join(', '))
check('no circuit is too much to draw', heavy.length === 0, heavy.length ? heavy.join(', ') : `at most ${Math.round(most / 1000)}k triangles`)
check('a circuit is the same every time', differs.length === 0)
const hex = /^#[0-9a-f]{6}$/i
const odd = TRACKS.map((t) => t.id).filter((id) => { const s = SCENERY[id]; return !['gold', 'cloud', 'dusk', undefined].includes(s.light) || (s.runoff && !s.runoff.every((c) => hex.test(c))) || (s.kerb && !hex.test(s.kerb)) })
check('every circuit has a time of day and colours that exist', odd.length === 0, odd.join(', '))

// 3. The cars.
const g = testGame(4)
startSeason(g)
beginWeekend(g)
const incident = () => { if (incidentDue(g)) resolveIncident(g, 'a') }
incident()
beginPractice(g)
incident()
toQualifying(g)
incident()
runQualifying(g)
incident()
startRace(g)
let wrong = 0
let seen = 0
for (let i = 0; i < 90 && g.weekend.phase === 'race'; i++) {
  followStrategist(g)
  nextLap(g)
  const st = g.weekend.state
  const frame = g.weekend.frames.at(-1)
  for (const car of sceneCars(g, st.track.id, frameSnapshot(st, frame, 1)).cars) {
    seen++
    const real = st.cars.find((c) => c.id === car.id)
    if (!['S', 'M', 'H', 'I', 'W'].includes(car.tyre) || !hex.test(car.accent) || (real.status === 'running' && car.tyre !== frame.tyre1?.[real.idx])) wrong++
  }
}
check('every car has the tyres it is on, and a second colour', seen > 500 && wrong === 0, `${wrong} of ${seen}`)

summarize()
