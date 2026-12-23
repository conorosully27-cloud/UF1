// Visuals V6 check: the circuits in 3D.
//   1. Every circuit has scenery, and a line to build it on: closed, smooth,
//      with the pit lane clear of the rest of the track.
//   2. The cars: watching a lap changes nothing in the game, everyone still
//      racing is on the track once, and only your cars are marked.
//   3. Qualifying: cars come and go with the clock, and each one crosses the
//      line at the moment its lap time counts.
//   4. Laps shown together finish in the order of their times.
//   (The drawing itself is checked in the browser.)
// Usage: node tests/v6-check.js

import { startSeason } from '../src/engine/game.js'
import { beginWeekend, incidentDue, resolveIncident, beginPractice, toQualifying, startSession, finishSession, runQualifying, startRace, nextLap, followStrategist } from '../src/engine/live.js'
import { TRACKS } from '../src/engine/data/tracks.js'
import { SCENERY } from '../src/ui/data/scenery.js'
import { trackLine } from '../src/ui/trackScene.js'
import { frameSnapshot, sceneCars, sessionSnapshot, lapSnapshot, speedHere } from '../src/ui/circuit.js'
import { testGame, check, summarize } from './helpers.js'

// 1. The circuits.
const bad = []
for (const { id } of TRACKS) {
  const look = SCENERY[id]
  if (!look || look.ground?.length !== 2 || !['round', 'pine', 'palm'].includes(look.kind)) { bad.push(`${id}: scenery`); continue }
  const line = trackLine(id)
  const a = line.place(0)
  const b = line.place(0.99999)
  if (Math.hypot(a.x - b.x, a.z - b.z) > 0.5) bad.push(`${id}: not closed`)
  if (Math.max(...line.turn.map(Math.abs)) > 0.3) bad.push(`${id}: a kink`)
  if (![...line.X, ...line.Y, ...line.Z].every(Number.isFinite)) bad.push(`${id}: a gap`)
  for (let f = line.entry; f <= line.exit; f += 0.004) {
    const p = line.lane(f)
    if (line.distance(p.x, p.z, line.wrap(Math.round(f * line.n)), 40) < 3) { bad.push(`${id}: pit lane on the track`); break }
  }
  // The camera behind a car sees its back, round every corner and at every speed.
  for (let i = 0; i < 400; i++) for (const far of [10, 20, 55]) {
    const f = i / 400
    const c = line.place(f)
    const q = line.place(f - line.behind(f, far) / line.length)
    if ((c.x - q.x) * c.tx + (c.z - q.z) * c.tz <= 0) { bad.push(`${id}: camera in front of the car at ${f}`); break }
  }
  const speeds = Array.from({ length: 50 }, (_, i) => speedHere(id, i / 50))
  if (Math.min(...speeds) < 40 || Math.max(...speeds) > 380) bad.push(`${id}: speeds`)
}
check('every circuit can be built in 3D', bad.length === 0, bad.join(', '))
check('only Suzuka has a bridge', TRACKS.every(({ id }) => (Math.max(...trackLine(id).Y) > 1) === (id === 'suzuka')))

const incident = (g) => { if (incidentDue(g)) resolveIncident(g, 'a') }
function weekend(seed) {
  const g = testGame(seed)
  startSeason(g)
  beginWeekend(g)
  incident(g)
  beginPractice(g)
  incident(g)
  toQualifying(g)
  incident(g)
  return g
}

// 2. The race.
let raced = 0
let wrong = 0
let changed = false
for (const seed of [3, 11]) {
  const g = weekend(seed)
  runQualifying(g)
  incident(g)
  startRace(g)
  for (let i = 0; i < 90 && g.weekend.phase === 'race'; i++) {
    followStrategist(g)
    nextLap(g)
    const st = g.weekend.state
    const frame = g.weekend.frames.at(-1)
    const before = JSON.stringify(g)
    for (const p of [0, 0.3, 0.7, 1]) {
      raced++
      const { cars } = sceneCars(g, st.track.id, frameSnapshot(st, frame, p))
      const ids = new Set(cars.map((c) => c.id))
      const running = st.cars.filter((c) => c.status === 'running')
      if (ids.size !== cars.length || !running.every((c) => ids.has(c.id)) || !cars.every((c) => Number.isFinite(c.f) && c.color && c.code)) wrong++
      if (cars.some((c) => !!c.mark !== (st.cars.find((x) => x.id === c.id).e.isPlayer))) wrong++
    }
    if (JSON.stringify(g) !== before) changed = true
  }
}
check('every running car is on the track once, and yours are marked', raced > 200 && wrong === 0, `${wrong} of ${raced} moments wrong`)
check('watching changes nothing in the game', !changed)

// 3. Qualifying.
const q = weekend(5)
startSession(q)
finishSession(q, { watch: true })
const st = q.weekend.state
const ses = st.qs.sessions.at(-1)
let late = 0
let laps = 0
for (const row of ses.rows) for (const l of row.laps) {
  if (l.time == null || l.crash || l.flagged) continue
  laps++
  const at = (t) => sessionSnapshot(st, ses.rows, t).order.find((r) => r.c.idx === row.idx)
  const on = at(l.at)
  if (!on || on.slow || Math.abs(on.d - 1) > 0.001 || !(at(l.at - 20)?.d < 1)) late++
}
check('cars cross the line when their laps count', laps >= 20 && late === 0, `${late} of ${laps} laps out`)
const busy = Array.from({ length: 60 }, (_, i) => sessionSnapshot(st, ses.rows, (i / 60) * 1080).order.length)
check('cars come and go through the session', Math.max(...busy) > 3 && busy.every((n) => n <= st.cars.length), busy.join(' '))

// 4. Laps side by side.
const two = [{ c: st.cars[0], time: 80 }, { c: st.cars[1], time: 81, ghost: true }]
const end = lapSnapshot(two, 80).order
check('laps shown together finish in the order of their times', end[0].d === 1 && end[1].d < 1 && lapSnapshot(two, 0).order.every((r) => r.d === 0))
const crash = lapSnapshot([{ c: st.cars[0], time: 80, crash: true }], 40)
check('a lap that ends in a crash stops', crash.order.length === 0 && crash.gone.length === 1)

summarize()
