// Which parts of a race are worth seeing again: the clips for the highlights
// after the flag. Worked out from the laps kept for playback (`w.frames`), so
// a replay shows what happened, car for car. No drawing here, so the checks
// can run it (tests/v7-check.js).

import { surname, ordinal } from '../engine/util.js'
import { frameSnapshot } from './circuit.js'

const STEPS = 20 // moments a lap at which places are compared
const MOST = 10 // clips between the start and the finish

// The passes on one lap: who went by whom, when in the lap, and for which place.
function passes(st, frame) {
  const stopped = (c) => frame.stops1[c.idx] > frame.stops0[c.idx]
  const calm = (c) => !stopped(c) && !frame.out.includes(c.idx)
  const at = Array.from({ length: STEPS + 1 }, (_, i) => frameSnapshot(st, frame, i / STEPS).order.map((r) => r.c))
  const end = at[STEPS]
  const found = []
  for (let i = 1; i <= STEPS; i++) {
    const was = new Map(at[i - 1].map((c, k) => [c.idx, k]))
    at[i].forEach((c, k) => {
      const b = at[i][k + 1]
      if (!b || !calm(c) || !calm(b)) return
      // Ahead now, behind a moment ago, and still ahead when the lap ends.
      if (was.get(c.idx) > was.get(b.idx) && end.indexOf(c) < end.indexOf(b)) found.push({ c, b, p: (i - 0.5) / STEPS, place: k + 1 })
    })
  }
  return found
}

// The clips, in the order they happened: `{ lap, from, to, focus, title, sub }`,
// where `lap` is the frame's and `from` and `to` run from 0 to 1 through it.
export function raceClips(st, frames) {
  if (!frames?.length || frames.length < st.laps) return [] // only a race watched from the start has every lap
  const name = (c) => surname(c.e.name)
  const picks = []
  const reds = new Set(st.events.filter((e) => e.type === 'red').map((e) => e.lap))
  const add = (score, lap, p, focus, title, sub, before = 0.13, after = 0.11) => picks.push({ score, lap, from: Math.max(0, p - before), to: Math.min(1, p + after), focus: focus.id, title, sub, pair: null })
  for (const f of frames) {
    for (const i of f.out) {
      const c = st.cars[i]
      add(c.e.isPlayer ? 8 : 4, f.lap, 0.5, c, `${name(c)} is out`, c.reason[0].toUpperCase() + c.reason.slice(1))
    }
    for (const c of st.cars) {
      if (c.e.isPlayer && f.stops1[c.idx] > f.stops0[c.idx]) add(3, f.lap, 0.05, c, `${name(c)} pits`, `Stop ${f.stops1[c.idx]}`, 0.05, 0.1)
    }
    // Places settled on lap one are the start's own clip; a neutralised or stopped race has no passes.
    if (f.lap === 0 || f.under || reds.has(f.lap + 1)) continue
    for (const { c, b, p, place } of passes(st, f)) {
      const score = (place === 1 ? 10 : place <= 3 ? 6 : Math.max(0, 4 - place / 6)) + (c.e.isPlayer ? 5 : b.e.isPlayer ? 2 : 0)
      add(score, f.lap, p, c, place === 1 ? `${name(c)} takes the lead` : `${name(c)} passes ${name(b)}`, place === 1 ? `Past ${name(b)}` : `For ${ordinal(place)}`)
      picks.at(-1).pair = [c.id, b.id].sort().join()
    }
  }
  // The best of them, no more than two of the same fight and none that overlap.
  const chosen = []
  for (const x of picks.sort((a, b) => b.score - a.score || a.lap - b.lap)) {
    if (chosen.length >= MOST) break
    if (x.pair && chosen.filter((y) => y.pair === x.pair).length >= 2) continue
    if (chosen.some((y) => y.lap === x.lap && x.from < y.to && y.from < x.to)) continue
    chosen.push(x)
  }
  chosen.sort((a, b) => a.lap - b.lap || a.from - b.from)
  const winner = st.cars[st.order[0]]
  const last = frames.at(-1)
  return [
    { lap: 0, from: 0, to: 0.34, focus: null, title: 'Lights out', sub: `${name(st.cars.find((c) => c.grid === 1))} starts from pole` },
    ...chosen.map(({ score, pair, ...x }) => x),
    { lap: last.lap, from: 0.82, to: 1, focus: winner.id, title: `${name(winner)} takes the flag`, sub: 'First across the line' },
  ]
}
