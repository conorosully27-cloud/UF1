// Driving a lap yourself: how the car behaves, a hand that can drive it (for
// the times to beat and the rivals), and the clock. No drawing here: that is
// Drive.jsx. Nothing in it touches the game: it is for fun.
//
// The car is kept as how far round the lap it is (`f`) and how far across the
// road (`lat`, in the map's units), so it always knows where the road goes.
// A bend pushes it outwards, harder the nearer it is to the limit of its grip;
// steering holds it in. Past the limit it slides wide and loses speed.

import { CAR, getProfile } from './speedProfile.js'
import { clamp, HALF, trackLine } from './trackLine.js'

export const EDGE = HALF + 0.95 // past the kerb: grass or gravel
const GRIP = 0.88 // the map rounds corners off a little: this brings laps back to the game's times
const WET = 0.74 // grip on a wet road
const ACROSS = 5.4 // units a second the steering can move the car across the road

export const LEVELS = {
  easy: { name: 'Easy', text: 'The car brakes for the corners by itself. You steer.', pull: 0.3, brakes: true, hint: true },
  normal: { name: 'Normal', text: 'You brake. Colours on the road show when.', pull: 0.5, brakes: false, hint: true },
  hard: { name: 'Hard', text: 'Nothing helps you, and the bends pull harder.', pull: 0.68, brakes: false, hint: false },
}
// Medals: how far off the time of a very good lap.
export const MEDALS = [['gold', 1.03], ['silver', 1.09], ['bronze', 1.18]]
export const medalFor = (time, best) => MEDALS.find(([, k]) => time <= best * k)?.[0] ?? null

// The road as the car feels it: how sharp it bends and how fast it can be taken.
const ROADS = new Map()
export function roadFor(trackId, wet = false) {
  const key = `${trackId}|${wet}`
  if (ROADS.has(key)) return ROADS.get(key)
  const line = trackLine(trackId)
  const metres = getProfile(trackId).metres
  const n = line.n
  const unit = metres / line.length // metres in a unit of the map
  const g = (wet ? WET : 1) * GRIP
  const ds = metres / n
  const bend = line.turn.map((k) => k / unit) // 1 / radius in metres; to the right is positive
  const corner = bend.map((k) => { const r = 1 / Math.max(1e-6, Math.abs(k)); const d = CAR.downforce * g * r; return d >= 0.98 ? CAR.top : Math.min(CAR.top, Math.sqrt((CAR.grip * g * r) / (1 - d))) })
  const target = [...corner]
  for (let k = 2 * n; k >= 0; k--) {
    const [i, j] = [k % n, (k + 1) % n]
    target[i] = Math.min(target[i], Math.sqrt(target[j] ** 2 + 2 * (CAR.brake + CAR.brakeDown * target[j] ** 2) * g * 0.86 * ds))
  }
  const at = (list, f) => { const x = (((f % 1) + 1) % 1) * n; const i = Math.floor(x) % n; return list[i] + (list[(i + 1) % n] - list[i]) * (x - Math.floor(x)) }
  const road = { line, metres, unit, wet, grip: g, bendAt: (f) => at(bend, f), targetAt: (f) => at(target, f), wall: () => EDGE + 0.4 }
  ROADS.set(key, road)
  return road
}

export const newCar = (f = 0, lat = 0, v = 0) => ({ f, lat, v, across: 0, steer: 0, slide: 0, charge: 1, demand: 0, off: false, kerb: false, hit: 0, angle: 0, boost: false, braking: 0 })

// Moves the car on by `dt` seconds. `hand`: steer (−1 left to 1 right), gas,
// brake (0 to 1), boost. `tow` (0 to 1) is how much shelter there is from a
// car in front. Changes `c` and returns it.
export function stepCar(c, hand, dt, road, { pull = 0.5, brakes = false, tow = 0, wall = road.wall } = {}) {
  const { line, grip } = road
  const k = road.bendAt(c.f)
  const side = Math.abs(c.lat)
  c.off = side > EDGE
  c.kerb = !c.off && side > HALF - 0.1
  const g = grip * (c.off ? 0.5 : 1)
  // The racing line opens the corner out: worth about 6% of speed in it.
  const near = 1 - clamp(Math.abs(c.lat - line.racingLine(c.f)) / 2.4, 0, 1)
  const hold = (CAR.grip + CAR.downforce * c.v ** 2) * g * (1 + 0.13 * near)
  c.demand = (c.v ** 2 * Math.abs(k)) / hold
  c.steer += (clamp(hand.steer, -1, 1) - c.steer) * (1 - Math.exp(-dt / 0.07))

  // Along the road.
  let brake = clamp(hand.brake, 0, 1)
  let gas = clamp(hand.gas, 0, 1) * (1 - brake)
  if (brakes) {
    const soon = road.targetAt(c.f + (c.v * 0.12) / road.metres)
    if (c.v > soon * 0.9) { brake = Math.max(brake, clamp((c.v - soon * 0.9) / 4, 0, 1)); gas = 0 }
  }
  c.boost = !!hand.boost && gas > 0.2 && c.charge > 0.01 && !c.off
  c.charge = clamp(c.charge + (c.boost ? -0.17 : brake * 0.13 * Math.min(1, c.v / 40) + 0.012) * dt, 0, 1)
  c.braking = brake
  const top = CAR.top * (c.off ? 0.4 : 1) + (c.boost ? 9 : 0) + tow * 7
  const push = (CAR.push + (c.boost ? 7 : 0) + tow * 2) * Math.sqrt(g) * (1 - 0.4 * clamp(c.demand, 0, 1) ** 2)
  c.v += gas * push * (1 - (c.v / top) ** 2) * dt
  c.v -= (brake * (CAR.brake + CAR.brakeDown * c.v ** 2) * g * 0.9 + (gas < 0.05 ? 3 + 0.0008 * c.v ** 2 : 0) + (c.off ? 6 + 0.16 * c.v : 0)) * dt
  const over = Math.max(0, c.demand - 1)
  c.v = Math.max(0, c.v - Math.min(over, 1.2) * 16 * dt)

  // Across it.
  const held = c.v / (c.v + 6)
  const out = -Math.sign(k) * (clamp(c.demand, 0, 1) * pull + over * 1.9) * ACROSS
  const want = (c.steer * ACROSS * (c.off ? 0.6 : 1) + out) * held
  c.across += (want - c.across) * (1 - Math.exp(-dt / (0.1 + 0.12 * Math.min(1, over * 2) + (road.wet ? 0.05 : 0))))
  c.lat += c.across * dt
  c.slide += (clamp(over * 3, 0, 1) - c.slide) * (1 - Math.exp(-dt / 0.12))
  // The way it points: towards where it is going, and tail out in a slide.
  const nose = Math.atan2(c.across, Math.max(6, c.v / road.unit)) + Math.sign(k) * c.slide * 0.2
  c.angle += (clamp(nose, -0.5, 0.5) - c.angle) * (1 - Math.exp(-dt / 0.09))

  // The barrier.
  c.hit = 0
  const s = Math.sign(c.lat) || 1
  const stop = wall(c.f, s) - 0.85
  if (Math.abs(c.lat) > stop) {
    const into = Math.max(0, c.across * s)
    c.lat = s * stop
    if (into > 1) { c.hit = into; c.v *= 1 - Math.min(0.55, 0.05 + into * 0.055) }
    c.v = Math.max(Math.min(c.v, 14), c.v - (14 + 0.5 * c.v) * dt)
    c.across = -s * into * 0.35
  }
  c.f += (c.v * dt) / road.metres
  return c
}

// A hand that knows the way: it takes the racing line and brakes just in time.
// `care` under 1 leaves something in hand.
export function goodHand(c, road, { care = 0.985, pull = 0.5, offset = 0 } = {}) {
  const ahead = road.targetAt(c.f + (c.v * 0.1) / road.metres) * care
  const k = road.bendAt(c.f)
  const lat = clamp(road.line.racingLine(c.f + (c.v * 0.16) / road.metres) * 0.95 + offset, -2, 2)
  const steer = clamp((lat - c.lat) * 0.9 - c.across * 0.09 + Math.sign(k) * clamp(c.demand, 0, 1) * pull, -1, 1)
  return { steer, gas: c.v < ahead ? 1 : 0, brake: c.v > ahead * 1.012 ? clamp((c.v - ahead) / 3, 0.2, 1) : 0, boost: false }
}

// A lap by that hand from a flying start, and where it was five times a second.
const LAPS = new Map()
export const STEP = 0.2
export function goodLap(trackId, wet = false) {
  const key = `${trackId}|${wet}`
  if (LAPS.has(key)) return LAPS.get(key)
  const road = roadFor(trackId, wet)
  const c = newCar(-0.12, 0, 30)
  const dt = 1 / 60
  let t = 0
  let out = null
  const trail = []
  for (let k = 0; k < 60 * 400; k++) {
    const was = c.f
    stepCar(c, goodHand(c, road), dt, road)
    if (was < 0 && c.f >= 0) { t = (c.f / (c.f - was)) * dt; trail.push([c.f, c.lat]) } else if (was >= 0) {
      t += dt
      if (t >= trail.length * STEP) trail.push([c.f, c.lat])
      if (c.f >= 1) { out = { time: t - ((c.f - 1) / (c.f - was)) * dt, trail }; break }
    }
  }
  LAPS.set(key, out)
  return out
}

// Where a recorded lap was `t` seconds in; `slower` stretches it.
export function trailAt(trail, t, slower = 1) {
  const x = Math.max(0, t / slower / STEP)
  const i = Math.min(trail.length - 1, Math.floor(x))
  const j = Math.min(trail.length - 1, i + 1)
  const k = i === j ? 0 : x - i
  return { f: trail[i][0] + (trail[j][0] - trail[i][0]) * k, lat: trail[i][1] + (trail[j][1] - trail[i][1]) * k }
}
// When a recorded lap reached `f`.
export function trailTime(trail, f, slower = 1) {
  let lo = 0
  let hi = trail.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (trail[mid][0] <= f) lo = mid; else hi = mid }
  const d = trail[hi][0] - trail[lo][0]
  return (lo + (d > 0 ? (f - trail[lo][0]) / d : 0)) * STEP * slower
}

export const lapText = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, '0')}`

// ---- A race of a lap or two against others ----

const LONG = 4.4 // how much road a car takes up, and how wide it is, in units
const WIDE = 1.75

export function newRace(trackId, wet, { rivals = 11, laps = 2, pace = 0.9 } = {}) {
  const road = roadFor(trackId, wet)
  const gridAt = (k) => -(5 + k * 5.5) / road.line.length
  const cars = Array.from({ length: rivals }, (_, k) => Object.assign(newCar(gridAt(k), k % 2 ? 1.3 : -1.3), { pace: pace + 0.055 * (1 - k / Math.max(1, rivals - 1)), offset: ((k * 7) % 5) * 0.22 - 0.44 }))
  return { road, laps, cars, me: newCar(gridAt(rivals), rivals % 2 ? 1.3 : -1.3), t: 0, done: false }
}

// Everyone moves on by `dt`; `hand` is yours. Says what happened to you: `bump`.
export function stepRace(r, hand, dt, options = {}) {
  const { road, me } = r
  const units = road.line.length
  r.t += dt
  let tow = 0
  for (const c of r.cars) {
    const gap = (c.f - me.f) * units
    if (gap > LONG && gap < 26 && Math.abs(c.lat - me.lat) < 1.5) tow = Math.max(tow, 1 - (gap - LONG) / 22)
  }
  const all = [me, ...r.cars]
  for (const c of r.cars) {
    // Behind another car they go round it; next to one they hold their line.
    let offset = c.offset
    let wait = Infinity
    for (const o of all) {
      if (o === c) continue
      const gap = (o.f - c.f) * units
      if (Math.abs(gap) < LONG * 1.15 && Math.abs(o.lat - c.lat) < 3.2) offset = Math.sign(c.lat - o.lat || 1) * 1.5
      else if (gap > 0 && gap < 9 && Math.abs(o.lat - c.lat) < WIDE * 0.95) { offset = o.lat > 0 ? -1.6 : 1.6; if (gap < LONG * 1.5) wait = Math.min(wait, o.v * 0.985) }
    }
    const h = goodHand(c, road, { care: c.pace, pull: 0.4, offset })
    // Nobody disappears up the road, and nobody is lost for good.
    const lead = (c.f - me.f) * units
    const v = c.v
    stepCar(c, c.v > wait ? { ...h, gas: 0, brake: 0.5 } : h, dt, road, { pull: 0.4 })
    if (c.v > v) c.v = v + (c.v - v) * (lead > 150 ? 0.7 : lead < -60 ? 1.1 : 0.94)
  }
  stepCar(me, hand, dt, road, { ...options, tow })
  let bump = 0
  for (const c of r.cars) {
    const gap = (c.f - me.f) * units
    const beside = c.lat - me.lat
    if (Math.abs(gap) > LONG || Math.abs(beside) > WIDE) continue
    if (Math.abs(gap) > LONG * 0.72 && Math.abs(beside) < WIDE * 0.8) {
      // Nose to tail: the one behind gives way.
      const [back, front] = gap > 0 ? [me, c] : [c, me]
      if (back.v > front.v) { bump = Math.max(bump, Math.min(6, (back.v - front.v) * 0.3) * (back === me ? 1 : 0.4)); const v = front.v; front.v += Math.min(4, (back.v - v) * 0.25); back.v = v * 0.96 }
      back.f = front.f - LONG / units
    } else {
      const s = Math.sign(beside || 1)
      const push = (WIDE - Math.abs(beside)) / 2
      bump = Math.max(bump, Math.abs(me.across - c.across) * 0.25)
      me.lat -= s * push
      c.lat += s * push
      me.across = Math.min(me.across * s, -0.4) * s
      c.across = Math.max(c.across * s, 0.4) * s
    }
  }
  return { bump, tow, place: 1 + r.cars.filter((c) => c.f > me.f).length }
}
