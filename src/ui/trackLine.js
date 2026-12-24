// The line of a circuit in the 3D view (trackScene.js): where the road goes,
// where the pit lane is and the line a racing car takes. No drawing here.
//
// Units are the map's: x runs right, z runs down the map, y is up, with the
// middle of the map at the origin.

import { MAP_BOX } from './data/trackMaps.js'
import { getOutline } from './circuit.js'
import { getProfile } from './speedProfile.js'

export const HALF = 2.7 // half the track's width

// Random numbers for the scenery only, the same every time for a circuit.
export function dice(text) {
  let a = 1779033703
  for (const ch of text) a = Math.imul(a ^ ch.charCodeAt(0), 3432918353)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const smooth = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k) }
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
