// Where the cars are, and the shape of each circuit: what the live track map
// (RaceMap.jsx) and the 3D view (Track3D.jsx) both draw from. No drawing here,
// so the checks can run it (tests/v6-check.js).

import { PLAYER } from '../engine/core.js'
import { TRACK_MAPS } from './data/trackMaps.js'
import { livery, rivalLook } from './livery.js'
import { getProfile } from './speedProfile.js'
import { teamColor, driverColor, onColor, carCode } from './format.js'

// Where every car is, `p` (0 to 1) of the way through the lap in `frame`.
// Returns the running order with each car's distance in laps, its gap to the
// leader in seconds, and whether it is stopping or retiring on this lap.
export function frameSnapshot(st, frame, p) {
  const base = st.track.baseLap
  const L0 = frame.lap
  const L1 = frame.lap + 1
  const span = L1 - L0
  const out = new Set(frame.out)
  // On the first lap the cars leave from their grid slots, not all from the line.
  const T0 = frame.t0.map((t, i) => L0 * base + t + (frame.lap === 0 ? (st.cars[i].grid - 1) * 0.3 : 0))
  const T1 = frame.t1.map((t) => L1 * base + t)
  // Cars running when the lap began: still running, retiring on it, or retiring later on.
  const runningAtStart = st.cars.filter((c) => c.status === 'running' || out.has(c.idx) || c.dnfLap > frame.lap)
  const live = runningAtStart.filter((c) => !out.has(c.idx))
  const tau0 = Math.min(...runningAtStart.map((c) => T0[c.idx]))
  const leaderEnd = Math.min(...live.map((c) => T1[c.idx]))
  const tau = tau0 + p * (leaderEnd - tau0)
  const leadPace = (leaderEnd - tau0) / span
  const rows = []
  const laneExit = getOutline(st.track.id)?.laneExit ?? 0.03
  // The pit exit as a share of the lap in time, so a car rejoins where it left the lane.
  const exitT = getProfile(st.track.id)?.unwarp(laneExit) ?? laneExit
  // The time a stop costs, spent crawling down the pit lane: about half under a safety car.
  const pitLoss = st.track.pitLoss * (frame.under === 'sc' ? 0.5 : frame.under === 'vsc' ? 0.6 : 1)
  for (const c of runningAtStart) {
    const i = c.idx
    const stopping = frame.stops1[i] > frame.stops0[i]
    let d
    let pace
    let inPit = false
    let laneF = null
    if (out.has(i)) {
      // A car that retires on this lap runs to the middle of it and stops there.
      pace = leadPace
      d = L0 + (Math.min(tau, tau0 + 0.5 * (leaderEnd - tau0)) - T0[i]) / pace
    } else if (stopping) {
      // Stops come at the start of a lap: down the pit lane from the line
      // to its exit, slowly, then back up to racing speed.
      pace = Math.max(base * 0.8, (T1[i] - T0[i] - pitLoss) / span)
      const lane = exitT * pace + pitLoss
      const dt = tau - T0[i]
      if (dt <= 0) d = L0 + dt / pace
      else if (dt < lane) { d = L0 + (exitT * dt) / lane; inPit = true; laneF = (laneExit * dt) / lane }
      else d = L0 + exitT + (dt - lane) / pace
    } else {
      pace = (T1[i] - T0[i]) / span
      d = L0 + (tau - T0[i]) / pace
    }
    rows.push({ c, d, pace, out: out.has(i) && p >= 0.5, retiring: out.has(i), pit: inPit, laneF, tyre: stopping && (inPit ? laneF < laneExit * 0.5 : d < L0) ? frame.tyre0?.[i] ?? c.tyre : frame.tyre1?.[i] ?? c.tyre })
  }
  const running = rows.filter((r) => !r.out).sort((a, b) => b.d - a.d)
  const lead = running[0]
  for (const r of running) r.gap = (lead.d - r.d) * r.pace
  return { order: running, gone: rows.filter((r) => r.out), leaderD: lead?.d ?? L0, lap: Math.min(st.laps, Math.max(1, Math.floor((lead?.d ?? L0) + 1))), under: frame.under, timed: true }
}

// The race as it stands at the end of the last lap run.
export function stateSnapshot(st) {
  const order = st.order.map((i) => st.cars[i])
  const L = st.done ? st.laps : st.lap
  const lead = order[0]
  const base = st.track.baseLap
  return {
    order: order.map((c) => ({ c, d: L - (c.t - lead.t) / base, gap: c.t - lead.t, pace: base, tyre: c.tyre })),
    gone: [], leaderD: L, lap: Math.max(1, L), under: null, timed: true,
  }
}

// Before the start: the cars on the grid, two by two behind the line.
export function gridSnapshot(st) {
  const order = st.order.map((i) => st.cars[i])
  return { order: order.map((c, i) => ({ c, d: -0.004 - i * 0.0035, gap: 0, pace: st.track.baseLap, tyre: c.tyre })), gone: [], leaderD: 0, lap: 0, under: null }
}

// ---- Circuit geometry ----

const OUTLINES = new Map()
const PIT_OFFSET = 15 // how far the pit lane sits from the track, in map units
const BRIDGE_SPAN = 0.025 // laps either side of a crossing drawn as the bridge, or hidden under it

function segIntersect(p1, p2, p3, p4) {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0])
  if (Math.abs(d) < 1e-9) return null
  const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d
  const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d
  return t > 0 && t < 1 && u > 0 && u < 1 ? [t, u] : null
}

// Everything the map needs to know about a circuit, worked out once:
// placing a point by lap fraction, the pit lane alongside the main straight,
// and any place where the track crosses itself (Suzuka's bridge).
export function getOutline(trackId) {
  if (OUTLINES.has(trackId)) return OUTLINES.get(trackId)
  const pts = TRACK_MAPS[trackId]
  if (!pts) return null
  const n = pts.length
  const cum = [0]
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i % n][0] - pts[i - 1][0], pts[i % n][1] - pts[i - 1][1]))
  const total = cum[n]
  const wrap = (f) => ((f % 1) + 1) % 1
  const locate = (frac) => {
    const target = wrap(frac) * total
    let lo = 0
    let hi = n
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= target) lo = mid; else hi = mid }
    return [lo, (target - cum[lo]) / ((cum[lo + 1] - cum[lo]) || 1)]
  }
  const at = (frac) => {
    const [i, k] = locate(frac)
    const a = pts[i]
    const b = pts[(i + 1) % n]
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
  }
  const dir = (frac) => {
    const [i] = locate(frac)
    const a = pts[i]
    const b = pts[(i + 1) % n]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
  }
  const pathOf = (list, closed) => `M${list.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L')}${closed ? 'Z' : ''}`

  // The pit lane: alongside the main straight on the inside of the circuit,
  // from where the straight begins to where it ends (at most 7% of a lap
  // before the line and 6% after it), joining and leaving the track smoothly.
  const cx = pts.reduce((sum, p) => sum + p[0], 0) / n
  const cy = pts.reduce((sum, p) => sum + p[1], 0) / n
  const d0 = dir(0)
  let side = [-d0[1], d0[0]]
  if ((cx - pts[0][0]) * side[0] + (cy - pts[0][1]) * side[1] < 0) side = [-side[0], -side[1]]
  const straight = (f) => { const d = dir(f); return d[0] * d0[0] + d[1] * d0[1] > Math.cos((22 * Math.PI) / 180) }
  let entry = 0
  while (entry > -0.07 && straight(entry - 0.004)) entry -= 0.004
  let exit = 0
  while (exit < 0.06 && straight(exit + 0.004)) exit += 0.004
  entry = Math.min(entry, -0.012)
  exit = Math.max(exit, 0.016)
  const ramp = (f) => {
    const span = exit - entry
    const x = (f - entry) / span
    const e = Math.min(1, Math.min(x, 1 - x) / 0.22)
    return e * e * (3 - 2 * e)
  }
  const lanePoint = (f, offset = PIT_OFFSET) => {
    const [x, y] = at(f)
    const d = dir(f)
    let nrm = [-d[1], d[0]]
    if (nrm[0] * side[0] + nrm[1] * side[1] < 0) nrm = [-nrm[0], -nrm[1]]
    const o = offset * ramp(f)
    return [x + nrm[0] * o, y + nrm[1] * o]
  }
  const lane = []
  for (let k = 0; k <= 40; k++) lane.push(lanePoint(entry + ((exit - entry) * k) / 40))

  // Where the track crosses itself, the later part of the lap is the bridge
  // (true of Suzuka, the one figure-of-eight on the calendar).
  let bridge = null
  for (let i = 0; i < n && !bridge; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const hit = segIntersect(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])
      if (!hit) continue
      const under = (cum[i] + hit[0] * (cum[i + 1] - cum[i])) / total
      const over = (cum[j] + hit[1] * (cum[j + 1] - cum[j])) / total
      const deck = []
      for (let k = 0; k <= 12; k++) deck.push(at(over - BRIDGE_SPAN + (2 * BRIDGE_SPAN * k) / 12))
      bridge = { under, over, d: pathOf(deck, false) }
      break
    }
  }

  const [x0, y0] = pts[0]
  const out = {
    at, lanePoint, laneEntry: entry, laneExit: exit, side, bridge, d: pathOf(pts, true), lane: pathOf(lane, false),
    laneLabel: (() => { const m = lanePoint((entry + exit) / 2); const [tx, ty] = at((entry + exit) / 2); return [m[0] + (m[0] - tx) * 0.55, m[1] + (m[1] - ty) * 0.55] })(),
    start: [x0 + side[0] * 5, y0 + side[1] * 5, x0 - side[0] * 5, y0 - side[1] * 5],
    // Whether a car this far round the lap is out of sight under the bridge.
    underBridge: (frac) => !!bridge && Math.abs(((wrap(frac) - bridge.under + 1.5) % 1) - 0.5) < BRIDGE_SPAN * 0.7,
  }
  OUTLINES.set(trackId, out)
  return out
}

// From a share of the lap in time to a place on the track. Behind the safety
// car or under the VSC the field crawls, so the profile counts for less.
export function placer(trackId, snap) {
  const profile = getProfile(trackId)
  const k = snap.under === 'sc' || snap.under === 'vsc' ? 0.3 : 1
  return (d) => (snap.timed && profile ? d + (profile.warp(d) - d) * k : d)
}

// How fast a car goes `f` of the way round a lap, in km/h.
export const speedHere = (trackId, f) => Math.round(getProfile(trackId)?.speedAt(f) ?? 0)

// What the 3D view needs to know of every car, in running order: `f`, its
// distance in laps (or `laneF` in the pit lane), its colours and its name.
// `mark` is set on your two cars, in each driver's own colour.
export function sceneCars(game, trackId, snap) {
  const where = placer(trackId, snap)
  const car = (r, i, out) => {
    const { e, id } = r.c
    const color = teamColor(game, e.teamId)
    const look = e.teamId === PLAYER ? livery(game.teams[PLAYER]) : rivalLook(e.teamId)
    return {
      id, f: r.pit ? r.laneF : where(r.d), pit: !!r.pit, out, pos: i + 1, slow: !!r.slow, ghost: !!r.ghost,
      color, accent: look.accent ?? (onColor(color) === '#fff' ? '#f4f5f7' : '#15171c'), mark: e.isPlayer ? driverColor(game, id, e.slot) : null, slot: e.isPlayer ? e.slot : null, code: carCode(e.name), tyre: r.tyre ?? r.c.tyre, style: look.pattern,
    }
  }
  return {
    cars: [...snap.order.map((r, i) => car(r, i, false)), ...snap.gone.map((r) => car(r, 98, true))],
    sc: snap.under === 'sc' ? where(snap.leaderD) + 0.02 : null,
  }
}

// ---- Qualifying and practice ----

// Who is on the track `tau` seconds into a qualifying session. Each lap ends
// at its `at`; before it comes an out-lap, after it the way back to the pits.
export function sessionSnapshot(st, rows, tau) {
  const base = st.track.baseLap
  const order = []
  const gone = []
  for (const row of rows) {
    const c = st.cars[row.idx]
    let now = null
    for (const l of row.laps) {
      const D = base + (l.time ?? 1)
      const cut = l.crash || l.flagged ? 0.62 : 1 // where the lap ended early
      const t = tau - l.at
      if (t >= -D * cut && t <= 0) { now = { c, d: cut + t / D, pace: D, tyre: 'S' }; break }
      if (t > 0 && l.crash) { now = null; gone.push({ c, d: cut }); break }
      if (t > 0 && t < D * 1.35) now = { c, d: cut + (t / D / 1.35) * (1.96 - cut), pace: D, tyre: 'S', slow: true }
      if (t < -D * cut && t > -D * (cut + 1.35)) now = { c, d: -1 + 0.04 + ((t + D * (cut + 1.35)) / D / 1.35) * 0.96, pace: D, tyre: 'S', slow: true }
    }
    if (now) order.push(now)
  }
  return { order: order.sort((a, b) => !!a.slow - !!b.slow || b.d - a.d), gone, leaderD: 0, lap: 0, under: null, timed: true, laps: true }
}

// Two or more cars each on a lap of their own, all starting together:
// `laps` is a list of `{ c, time }`, `t` the seconds since they crossed the line.
// A lap that ends in a `crash` stops a third of the way round.
export function lapSnapshot(laps, t) {
  return {
    order: laps.filter((l) => !(l.crash && t > l.time * 0.3)).map(({ c, time, ghost }) => ({ c, d: Math.max(0, t) / time, pace: time, tyre: 'S', ghost })),
    gone: laps.filter((l) => l.crash && t > l.time * 0.3).map(({ c }) => ({ c, d: 0.3 })), leaderD: 0, lap: 0, under: null, timed: true, laps: true,
  }
}
