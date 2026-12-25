// The drive on screen (Drive.jsx, VISUALS.md V11): puts your car, the ghost or
// the rivals where drive.js says they are, and the camera behind you.

import * as THREE from 'three'
import { EDGE, LEVELS, STEP, goodHand, goodLap, newCar, newRace, roadFor, stepCar, stepRace, trailAt, trailTime } from './drive.js'
import { BRAKES, TAIL } from './raceCar.js'
import { buildStage } from './stage.js'
import { clamp } from './trackLine.js'

const half = (deg) => Math.tan((deg * Math.PI) / 360)
const ease = (dt, tau) => 1 - Math.exp(-dt / tau)
const TICK = 1 / 120 // the car is moved on in steps this long, however fast the pictures come
const MARKS = 34 // coloured marks on the road ahead
const SKIDS = 1400 // how many pieces of tyre mark stay on the road
const TAPE = 1 / 20 // seconds between the pictures kept for the replay
const KEEP = ['f', 'lat', 'v', 'angle', 'braking', 'steer', 'slide', 'boost', 'off'] // of each car

// `hand()` gives the steering, gas and brakes; `tell(what)` says what happens
// (`hud` every frame, and `go`, `line`, `split`, `pass`, `lost`, `hit`, `done`, `replayed`).
export function startDrive(el, { trackId, wet, me, others, teams, stand, signs, hand, tell }) {
  const stage = buildStage(el, { trackId, wet, garage: teams, stand, signs, cars: 14 })
  const { circuit, line, field, bright, puffs, show, camera, still, scene } = stage
  const road = roadFor(trackId, wet)
  const good = goodLap(trackId, wet)
  const wall = (f, s) => circuit.wall(f, s)

  // The line to take: green for flat out, yellow for easing off, red for braking.
  const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.25, 0.34).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), MARKS)
  marks.frustumCulled = false
  marks.renderOrder = 2
  const COLORS = [new THREE.Color('#1fd66a'), new THREE.Color('#ffc814'), new THREE.Color('#ff2a1f')]
  for (let i = 0; i < MARKS; i++) marks.setColorAt(i, COLORS[0])
  scene.add(marks)
  stage.unseen.push(marks)
  const o = new THREE.Object3D()

  // Black marks where tyres slid or locked.
  const skids = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.26).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0b0c0f', transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), SKIDS)
  skids.count = 0
  skids.frustumCulled = false
  skids.renderOrder = 1
  scene.add(skids)
  stage.unseen.push(skids)
  let rubber = 0 // the next piece to lay

  let mode = 'menu' // menu, count, lap, race, over, replay
  let level = LEVELS.normal
  let cam = 'chase'
  let car = newCar(-0.004, line.racingLine(0))
  let race = null
  let clock = 0 // seconds into the lap or the race
  let count = 0
  let rest = 0
  let ghost = null // { trail, slower }
  let trail = []
  let splits = 0
  let paused = false
  let shake = 0
  let camLat = 0
  let cut = true
  let party = false
  let place = 0
  let ranks = [] // which rivals are ahead of you
  let tow = 0
  let fov = 60
  let tape = [] // where everyone was, for the replay
  let play = null // { t, real, shot, cut }: the replay being shown
  const poses = Array.from({ length: 14 }, () => ({ laid: null, spin: 0, roll: 0, pitch: 0, steer: 0, heat: 0 }))
  const look = new THREE.Vector3()
  const from = new THREE.Vector3()
  const spot = new THREE.Vector3()
  const p = {}
  const glide = (f, span, lat, out) => {
    let x = 0, y = 0, z = 0
    for (let k = -4; k <= 4; k++) { const q = line.place(f + (k * span) / 4, lat, p); x += q.x; y += q.y; z += q.z }
    return out.set(x / 9, y / 9, z / 9)
  }

  const set = (i, c, dress, dt) => {
    const q = poses[i]
    line.place(c.f, c.lat, p)
    const [cos, sin] = [Math.cos(c.angle), Math.sin(c.angle)]
    const bend = line.turn[line.wrap(Math.round(c.f * line.n))]
    const soon = ease(dt, 0.09)
    q.roll += (clamp(bend * 0.9 * Math.min(1, c.v / 30), -0.07, 0.07) - q.roll) * soon
    q.pitch += (-0.024 * c.braking - q.pitch) * soon
    q.steer += (clamp(-c.steer * 0.22 - bend * 1.6, -0.45, 0.45) - q.steer) * soon
    q.heat += (c.braking * Math.min(1, c.v / 25) - q.heat) * ease(dt, 0.12)
    q.spin = (q.spin + Math.min(c.v / road.unit / 0.28, 34) * dt) % (Math.PI * 2)
    Object.assign(q, { on: true, c, x: p.x, y: p.y, z: p.z, hx: p.tx * cos - p.tz * sin, hz: p.tz * cos + p.tx * sin })
    field.paint(i, dress)
  }
  const unset = (i) => { if (poses[i].on) { poses[i].on = false; field.hide(i) } }

  // ---- What happens ----

  const pose = () => { play = null; tape = []; skids.count = rubber = 0; rest = 0; cut = true; party = false; tow = 0; shake = 0 }
  const api = {
    menu() { pose(); mode = 'menu'; race = null; ghost = null; car = newCar(-0.004, line.racingLine(0)) },
    lap(levelName, best) {
      pose()
      level = LEVELS[levelName]
      race = null
      car = newCar(-0.05, line.racingLine(-0.05), 42)
      ghost = best ? { trail: best, slower: 1 } : { trail: good.trail, slower: 1.06 }
      clock = 0
      splits = 0
      trail = []
      mode = 'lap'
      tell('go')
    },
    race(levelName) {
      pose()
      level = LEVELS[levelName]
      ghost = null
      race = newRace(trackId, wet, { rivals: others.length, pace: { easy: 0.84, normal: 0.88, hard: 0.915 }[levelName] })
      car = race.me
      clock = 0
      place = others.length + 1
      ranks = race.cars.map(() => true)
      passed.clear()
      count = 3.1 // five lights, then away
      mode = 'count'
      tell('lights')
    },
    // The drive again, as television would show it; `false` goes back to the result.
    replay(on = true) {
      if (on === !!play || (on && tape.length < 40)) return
      if (on) { play = { t: 0, real: car, shot: null, cut: 0 }; mode = 'replay'; party = false } else { car = play.real; play = null; mode = 'over' }
      cut = true
      for (const q of poses) q.laid = null
    },
    camera: (c) => { cam = c; cut = true },
    pause: (on) => { paused = on },
    photo: (f) => { stage.wants = f },
    dispose: () => stage.dispose(),
  }

  const over = (what) => { mode = 'over'; party = what.party; tell('done', what) }
  const keep = () => {
    if (clock < tape.length * TAPE) return
    const all = race ? [car, ...race.cars] : [car]
    const shot = new Float32Array(all.length * KEEP.length)
    all.forEach((c, i) => KEEP.forEach((k, j) => { shot[i * KEEP.length + j] = +c[k] }))
    tape.push(shot)
  }
  // Everyone as they were `at` seconds in.
  const recall = (at) => {
    const x = clamp(at / TAPE, 0, tape.length - 1.001)
    const [a, b, k] = [tape[Math.floor(x)], tape[Math.floor(x) + 1], x % 1]
    return Array.from({ length: a.length / KEEP.length }, (_, i) => Object.fromEntries(KEEP.map((name, j) => { const [p0, p1] = [a[i * KEEP.length + j], b[i * KEEP.length + j]]; return [name, j > 6 ? p0 > 0.5 : p0 + (p1 - p0) * k] })))
  }
  const passed = new Map() // when each rival was last talked about
  const move = (dt) => {
    if (mode === 'replay') return
    if (mode === 'count') { count -= dt; if (count <= 0) { mode = 'race'; tell('go') } }
    if (mode === 'menu' || mode === 'count') return
    const h = mode === 'over' ? goodHand(car, road, { care: 0.7 }) : hand()
    const options = mode === 'over' ? { wall } : { pull: level.pull, brakes: level.brakes, wall }
    const was = car.f
    if (race) {
      const out = stepRace(race, h, dt, options)
      tow = out.tow
      if (mode === 'race') {
        if (out.place !== place) race.cars.forEach((c, k) => {
          const ahead = c.f > car.f
          if (ahead === ranks[k]) return
          ranks[k] = ahead
          if (clock > 2 && clock - (passed.get(k) ?? -9) > 2.5) { passed.set(k, clock); tell(ahead ? 'lost' : 'pass', { code: others[k].code, place: out.place }) }
        })
        place = out.place
        clock += dt
        keep()
      }
      if (out.bump > 0.6 && shake < 0.4) { tell('hit', out.bump); shake = Math.min(1, out.bump / 4) }
      if (mode === 'race' && car.f >= race.laps) over({ kind: 'race', place, of: race.cars.length + 1, time: clock, party: place <= 3 })
    } else {
      stepCar(car, h, dt, road, options)
      if (mode === 'lap') {
        if (car.f >= 0) {
          if (was < 0) { clock = ((car.f / Math.max(1e-9, car.f - was)) * dt); trail = [[car.f, car.lat]]; tell('line') } else clock += dt
          if (clock >= trail.length * STEP) trail.push([car.f, car.lat])
          keep()
          // How the lap compares, a third and two thirds of the way round.
          if (splits < 2 && car.f >= (splits + 1) / 3) { splits++; tell('split', clock - trailTime(ghost.trail, car.f, ghost.slower)) }
          if (car.f >= 1) {
            const time = clock - ((car.f - 1) / Math.max(1e-9, car.f - was)) * dt
            trail.push([car.f, car.lat])
            over({ kind: 'lap', time, trail, good: good.time, party: time <= good.time * 1.03 })
          }
        }
      }
    }
    if (car.hit) { tell('hit', car.hit); shake = Math.min(1, 0.25 + car.hit / 6); sparks(car, 26) }
  }
  const turned = (q, [along, up, across]) => [q.x + q.hx * along - q.hz * across, q.y + 0.23 + up, q.z + q.hz * along + q.hx * across]
  const sparks = (c, n) => {
    const q = poses[0]
    const s = Math.sign(c.lat)
    if (q.on) for (let k = 0; k < n; k++) { const [x, y, z] = turned(q, [(Math.random() - 0.3) * 3, 0.2 + Math.random() * 0.4, s * 0.95]); puffs.throwOut({ x, y, z, vx: q.hx * c.v * 0.12 + (Math.random() - 0.5) * 6, vy: 1 + Math.random() * 5, vz: q.hz * c.v * 0.12 + (Math.random() - 0.5) * 6, fall: 10, drag: 0.8, life: 0.4 + Math.random() * 0.5, size: 0.2, color: k % 3 ? '#ffb347' : '#fff0c4', alpha: 1, glow: true }) }
  }

  // ---- What is seen ----

  const chance = (perSecond, dt) => Math.random() < perSecond * dt
  // Lays tyre marks behind a car that slides or locks its wheels.
  const lay = (q) => {
    const { c } = q
    const hard = !wet && !c.off && c.v > 9 && (c.slide > 0.3 || c.braking > 0.92)
    const was = q.laid
    q.laid = hard ? { x: q.x, y: q.y, z: q.z } : null
    if (!hard || !was) return
    const [dx, dz] = [q.x - was.x, q.z - was.z]
    const long = Math.hypot(dx, dz)
    if (long > 12) return
    if (long < 0.3) { q.laid = was; return }
    for (const side of [-0.75, 0.75]) {
      o.position.set(q.x - dx / 2 - q.hx * 1.45 - q.hz * side, q.y + 0.185, q.z - dz / 2 - q.hz * 1.45 + q.hx * side)
      o.rotation.set(0, Math.atan2(-dz, dx), 0)
      o.scale.set(long * 1.04, 1, 1)
      o.updateMatrix()
      skids.setMatrixAt(rubber, o.matrix)
      rubber = (rubber + 1) % SKIDS
      skids.count = Math.max(skids.count, rubber)
    }
    skids.instanceMatrix.needsUpdate = true
  }
  const cars = (dt) => {
    if (play) {
      play.t += dt
      if (play.t > tape.length * TAPE + 0.4) { api.replay(false); tell('replayed'); return cars(0) }
      const all = recall(play.t)
      car = all[0]
      all.forEach((c, i) => set(i, c, i ? others[i - 1] : me, dt))
      for (let i = all.length; i < 14; i++) unset(i)
      return 1
    }
    set(0, car, me, dt)
    let near = 1
    if (race) race.cars.forEach((c, k) => set(k + 1, c, others[k], dt))
    else for (let i = 1; i < 14; i++) if (i > 1 || !ghost || mode === 'menu' || car.f < 0) unset(i)
    if (!race && ghost && car.f >= 0 && mode !== 'menu') {
      const g = trailAt(ghost.trail, clock, ghost.slower)
      const away = Math.abs(g.f - car.f) * line.length
      if (g.f < 1 && away > 3.4 && mode === 'lap') set(1, { ...newCar(g.f, g.lat, 60), angle: 0 }, { color: '#e6edf6', accent: '#7f95b2', mark: null, code: 'GHO', tyre: 'S', style: 1 }, dt)
      else unset(1)
      near = away
    }
    if (mode !== 'menu') for (let i = 0; i <= (race ? race.cars.length : 0); i++) lay(poses[i])
    return near
  }
  const labels = () => {
    camera.updateMatrixWorld()
    const px = (n) => (n / stage.height) * 2 * half(camera.fov)
    poses.forEach((q, i) => {
      if (!q.on) return
      const d = Math.hypot(camera.position.x - q.x, camera.position.z - q.z)
      field.move(i, q, 1, i > 0 && d > 9 && d < 75 && mode !== 'menu' && !play ? px(14) : 0)
    })
    field.done()
  }
  // The replay's cameras: beside the track where the car is about to pass, from
  // the air, on the car, and just ahead of it looking back.
  const ORDER = ['side', 'front', 'side', 'air', 'side', 'board', 'side', 'low']
  const televise = (ms, dt, q) => {
    const f = car.f
    if (!play.shot || play.t > play.until) {
      play.shot = ORDER[play.cut++ % ORDER.length]
      play.until = play.t + (play.shot === 'side' ? 6 : 4.5)
      if (play.shot === 'side') {
        // Where it will be in three seconds, on the outside of the bend, inside the barrier.
        const then = recall(play.t + 3).at(0).f
        const bend = line.turn[line.wrap(Math.round(then * line.n))]
        const s = Math.abs(bend) > 0.002 ? -Math.sign(bend) : play.cut % 4 ? 1 : -1
        const lat = s * Math.max(EDGE, wall(((then % 1) + 1) % 1, s) - 1.2)
        line.place(then, lat, p)
        play.at = { x: p.x, y: p.y + 2.1 + (play.cut % 3) * 0.9, z: p.z }
      }
      fov = play.shot === 'side' ? 26 : play.shot === 'board' ? 74 : 46
    }
    look.set(q.x, q.y + 0.6, q.z)
    if (play.shot === 'side') {
      from.copy(play.at)
      const d = Math.hypot(from.x - q.x, from.z - q.z)
      fov += (clamp((Math.atan(4.6 / Math.max(d, 5)) * 360) / Math.PI, 9, 56) - fov) * ease(dt, 0.22)
    } else if (play.shot === 'air') {
      const a = ms * 0.0002
      from.set(q.x + Math.cos(a) * 16, q.y + 15, q.z + Math.sin(a) * 16)
    } else if (play.shot === 'board') {
      from.set(q.x - q.hx * 0.32, q.y + 1.29, q.z - q.hz * 0.32)
      glide(f + 10 / line.length, 3 / line.length, car.lat * 0.5, look)
      look.y = q.y + 0.6
    } else {
      // Ahead of the car, looking back; `low` sits by its front wheel.
      const [along, up, lat] = play.shot === 'front' ? [9, 1.5, 0.9] : [4.6, 0.7, 2.7]
      glide(f + along / line.length, 2 / line.length, clamp(car.lat + lat, -3.4, 3.4), from)
      from.y += up
    }
  }
  const aim = (ms, dt) => {
    const q = poses[0]
    const quick = Math.min(1, car.v / 95)
    if (mode === 'menu') {
      // In front of the car, swaying from side to side of the road.
      const a = Math.atan2(q.hz, q.hx) - line.pit * 0.12 + (still ? 0.45 : 0.42 * Math.sin(ms * 0.00016 + 1.2))
      look.set(q.x, q.y + 0.7, q.z)
      from.set(q.x + Math.cos(a) * 7.2, q.y + 1.5 + Math.sin(ms * 0.0002) * 0.35, q.z + Math.sin(a) * 7.2)
      fov = 42
    } else if (play) {
      televise(ms, dt, q)
    } else if (mode === 'over') {
      // The camera draws away and goes round while the car carries on.
      const a = ms * 0.00022
      look.set(q.x, q.y + 1, q.z)
      from.set(q.x + Math.cos(a) * 15, q.y + 6, q.z + Math.sin(a) * 15)
      fov += (46 - fov) * ease(dt, 0.4)
    } else if (cam === 'board' || cam === 'nose') {
      const at = (along, up, out) => out.set(q.x + q.hx * along, q.y + 0.23 + up, q.z + q.hz * along)
      at(cam === 'board' ? -0.32 : 1.5, cam === 'board' ? 1.06 : 0.62, from)
      glide(car.f + 10 / line.length, 3 / line.length, car.lat * 0.5, look)
      look.lerp(at(10, 0.5, spot), 0.45)
      look.y = q.y + (cam === 'board' ? 0.55 : 0.75)
      fov += (72 + 13 * quick + (car.boost ? 7 : 0) - fov) * ease(dt, 0.25)
    } else {
      camLat += (car.lat - camLat) * ease(dt, 0.16)
      if (cut) camLat = car.lat
      const back = line.behind(car.f, 9.6)
      glide(car.f - back / line.length, (back * 0.35) / line.length, camLat * 0.8, from)
      glide(car.f + 8 / line.length, 5 / line.length, camLat * 0.55, look)
      from.y += 2.75
      look.y += 0.95
      fov += (58 + 14 * quick + (car.boost ? 8 : 0) - fov) * ease(dt, 0.3)
      // In a hairpin the road ahead is off to one side: never look so far round that the car leaves the picture.
      const [ax, az, cx, cz] = [look.x - from.x, look.z - from.z, q.x - from.x, q.z - from.z]
      const off = Math.atan2(cx * az - cz * ax, cx * ax + cz * az)
      const most = Math.atan(half(fov) * stage.aspect) * 0.42
      if (Math.abs(off) > most) { const [s, c] = [Math.sin(Math.sign(off) * most), Math.cos(most)]; look.x = from.x + cx * c - cz * s; look.z = from.z + cx * s + cz * c }
    }
    if (cut) { fov = mode === 'menu' ? 40 : cam === 'chase' ? 60 : 74; cut = false }
    camera.fov = stage.aspect < 0.9 ? Math.min(95, fov * 1.22) : fov
    camera.position.copy(from)
    camera.lookAt(look)
    // The menu has the left of the picture, or on a phone the foot; the result has the foot.
    if (mode === 'menu') { if (stage.aspect > 1.1) camera.rotateY(0.24); else camera.rotateX(-0.2) } else if (mode === 'over') camera.rotateX(-0.2)
    if (!still && mode !== 'menu' && !play) {
      shake = Math.max(0, shake - dt * 2.2)
      const v = quick ** 2 * 0.0017 + (car.off ? 0.007 * Math.min(1, car.v / 20) : car.kerb ? 0.003 : 0) + shake * 0.03
      camera.rotateX(Math.sin(ms * 0.061) * v)
      camera.rotateZ(Math.sin(ms * 0.043) * v + poses[0].roll * (cam === 'chase' ? 0.5 : 1))
    }
    camera.near = play ? 0.3 : cam === 'chase' || mode === 'menu' || mode === 'over' ? 0.6 : 0.1
    camera.updateProjectionMatrix()
  }
  const hints = () => {
    marks.visible = level.hint && (mode === 'lap' || mode === 'race' || mode === 'count')
    if (!marks.visible) return
    const gap = 3.1 / line.length
    const first = Math.ceil((car.f + 5 / line.length) / gap) * gap
    for (let i = 0; i < MARKS; i++) {
      const f = first + i * gap
      line.place(f, line.racingLine(f), p)
      o.position.set(p.x, p.y + 0.2, p.z)
      o.rotation.set(0, Math.atan2(-p.tz, p.tx), 0)
      o.scale.setScalar(clamp((MARKS - i) / 8, 0.05, 1))
      o.updateMatrix()
      marks.setMatrixAt(i, o.matrix)
      const hot = car.v / road.targetAt(f)
      marks.setColorAt(i, COLORS[hot > 1.04 ? 2 : hot > 0.96 ? 1 : 0])
    }
    marks.instanceMatrix.needsUpdate = true
    marks.instanceColor.needsUpdate = true
  }
  const dust = (ms, dt) => {
    poses.forEach((q, i) => {
      if (!q.on || (i === 1 && ghost && !play)) return
      const { c } = q
      const d = Math.hypot(camera.position.x - q.x, camera.position.z - q.z)
      if (d > 160) return
      const mine = i === 0
      const units = c.v / road.unit
      if (wet && c.v > 12) for (let k = 0; k < (mine ? 3 : 2); k++) {
        const s = Math.random() < 0.5 ? -0.75 : 0.75
        const [x, y, z] = turned(q, [-1.6 - Math.random() * units * dt, 0.25, s])
        puffs.throwOut({ x, y, z, vx: q.hx * 5 - q.hz * s * 2.2, vy: 1.6 + Math.random() * 1.6, vz: q.hz * 5 + q.hx * s * 2.2, drag: 1.6, fall: 0.6, life: 0.55 + Math.random() * 0.4, size: 1, grow: 4.2, color: circuit.night ? '#8f99aa' : '#cdd5dc', alpha: 0.05 + 0.12 * Math.min(1, c.v / 85) })
      }
      if (c.off && c.v > 6) for (let k = 0; k < 2; k++) { const [x, y, z] = turned(q, [-1.5, 0.1, k ? 0.7 : -0.7]); puffs.throwOut({ x, y, z, vx: q.hx * units * 0.3 + (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 2, vz: q.hz * units * 0.3 + (Math.random() - 0.5) * 2, drag: 1, fall: 2, life: 0.9, size: 0.7, grow: 3.4, color: k ? '#8c7a55' : '#6f7a45', alpha: 0.4 }) }
      if (c.slide > 0.25 && !wet && !c.off) for (let k = 0; k < 2; k++) { const [x, y, z] = turned(q, [-1.4, 0.1, k ? 0.75 : -0.75]); puffs.throwOut({ x, y, z, vx: q.hx * 3, vy: 1, vz: q.hz * 3, drag: 1.2, life: 1, size: 0.7, grow: 3.2, color: '#e8eaec', alpha: 0.3 * c.slide }) }
      if (!wet && c.v > 80 && chance(4, dt)) for (let k = 0; k < 14; k++) { const [x, y, z] = turned(q, [-1.6 - Math.random() * 1.5, 0.05, (Math.random() - 0.5) * 0.8]); puffs.throwOut({ x, y, z, vx: q.hx * units * 0.5 + (Math.random() - 0.5) * 5, vy: 1.2 + Math.random() * 4, vz: q.hz * units * 0.5 + (Math.random() - 0.5) * 5, fall: 10, drag: 0.8, life: 0.3 + Math.random() * 0.4, size: 0.18, color: k % 3 ? '#ffb347' : '#fff0c4', alpha: 1, glow: true }) }
      if (q.heat > 0.12) for (const at of BRAKES) { const [x, y, z] = turned(q, at); bright.put(x, y, z, 0.8, '#ff5a14', q.heat * 0.8) }
      const flash = wet ? (ms % 260 < 150 ? 1 : 0.1) : q.heat > 0.3 ? 0.7 : 0
      const [x, y, z] = turned(q, TAIL)
      if (flash) { bright.put(x, y, z, 1.2, '#ff1a22', flash); bright.put(x, y, z, 0.35, '#ff9a9a', flash) }
      if (c.boost) { bright.put(x, y, z, 1.7 + Math.random() * 0.5, '#39c8ff', 0.8); bright.put(x, y, z, 0.6, '#e2f7ff', 1) }
    })
  }

  api.menu()
  stage.run((ms, dt) => {
    if (!paused) {
      rest = Math.min(rest + dt, 0.12)
      while (rest >= TICK) { move(TICK); rest -= TICK }
    }
    const near = cars(paused ? 0 : dt)
    aim(ms, dt)
    labels()
    hints()
    if (!paused) dust(ms, dt)
    const first = race && !play ? Math.max(car.f, ...race.cars.map((c) => c.f)) : null
    show.tick(ms, dt, { lead: mode === 'count' ? -0.01 : first, party, look, puffs, wide: mode === 'menu' })
    stage.dust(ms, dt, look, false)
    stage.shoot(ms, dt, { rush: mode === 'menu' || mode === 'over' || paused || (play && play.shot !== 'board') ? 0 : clamp((car.v - 30) / 65, 0, 1) ** 2 * (car.boost ? 1.7 : 1), drops: wet && mode !== 'menu' && (!play || play.shot === 'board') })
    tell('hud', {
      mode, v: car.v, clock: play ? play.t : clock, charge: car.charge, boost: car.boost, place, count, tow, off: car.off && Math.abs(car.lat) > EDGE, slide: car.slide, f: car.f, laps: race?.laps ?? 1, near,
      delta: mode === 'lap' && car.f > 0.01 ? clock - trailTime(ghost.trail, car.f, ghost.slower) : null, dots: race ? race.cars.map((c) => c.f) : ghost && car.f >= 0 ? [trailAt(ghost.trail, clock, ghost.slower).f] : [],
    })
  })
  return api
}

