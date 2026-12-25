// Checks the drive (VISUALS.md, V11): the car can be driven round every
// circuit, the times to beat are near the game's own, it cannot leave the road
// for good, and a race against others can be run without cars passing through
// one another. No drawing, no browser.
import { TRACK_MAPS } from '../src/ui/data/trackMaps.js'
import { EDGE, LEVELS, goodHand, goodLap, medalFor, newCar, newRace, roadFor, stepCar, stepRace, trailAt, trailTime } from '../src/ui/drive.js'
import { getProfile } from '../src/ui/speedProfile.js'

let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${more ? `  ${more}` : ''}`) }
const tracks = Object.keys(TRACK_MAPS)
const dt = 1 / 60

const times = tracks.map((id) => { const l = goodLap(id); return [id, l?.time, getProfile(id).lap] })
check('a good hand gets round every circuit', times.every(([, t]) => t > 40 && t < 160))
const off = times.map(([id, t, ref]) => [id, t / ref])
check('its times are near those of the cars in the game', off.every(([, k]) => k > 0.88 && k < 1.15), off.map(([id, k]) => `${id} ${k.toFixed(2)}`).join(', '))
check('the wet is slower', tracks.every((id) => goodLap(id, true).time > goodLap(id).time * 1.04))

const lap = (id, hand, opts) => {
  const road = roadFor(id)
  const c = newCar(0, 0, 60)
  let [t, offs, bad, far] = [0, 0, false, 0]
  while (c.f < 1 && t < 600) { stepCar(c, hand(c, road), dt, road, opts); t += dt; if (c.off) offs += dt; far = Math.max(far, Math.abs(c.lat)); if (![c.f, c.lat, c.v, c.angle].every(Number.isFinite)) { bad = true; break } }
  return { t, offs, bad, far }
}
check('the good hand keeps it on the road at every level', tracks.every((id) => Object.values(LEVELS).every((l) => lap(id, (c, r) => goodHand(c, r, { pull: l.pull, care: 0.97 }), { pull: l.pull }).offs < 0.5)))
const flat = tracks.map((id) => lap(id, () => ({ steer: 0, gas: 1, brake: 0 }), { pull: LEVELS.normal.pull }))
check('flat out with no steering is slow, and never escapes', flat.every((l, i) => !l.bad && l.far < EDGE + 0.5 && l.t > times[i][1] * 1.2))
// On easy the car brakes: steering towards the middle of the road is enough for a medal of some kind.
const child = tracks.map((id) => lap(id, (c) => ({ steer: Math.abs(c.lat) < 0.4 ? 0 : -Math.sign(c.lat), gas: 1, brake: 0 }), { pull: LEVELS.easy.pull, brakes: true }).t / goodLap(id).time)
check('on easy, steering alone gets round well', child.every((k) => k < 1.18), `${Math.min(...child).toFixed(2)} to ${Math.max(...child).toFixed(2)} of a good lap`)
check('medals go by time', medalFor(100, 100) === 'gold' && medalFor(108, 100) === 'silver' && medalFor(116, 100) === 'bronze' && medalFor(130, 100) === null)

const g = goodLap('monza')
check('a recorded lap can be read by time and by place', Math.abs(trailTime(g.trail, trailAt(g.trail, 30).f) - 30) < 0.05 && Math.abs(trailAt(g.trail, 44, 1.1).f - trailAt(g.trail, 40).f) < 1e-9)

const races = tracks.map((id) => {
  const r = newRace(id, false)
  let place = 12
  let through = 0
  while (r.me.f < r.laps && r.t < 500) {
    const out = stepRace(r, goodHand(r.me, r.road, { offset: r.cars.some((c) => { const d = (c.f - r.me.f) * r.road.line.length; return d > 0 && d < 14 && Math.abs(c.lat - r.me.lat) < 1.6 }) ? 1.8 : 0 }), dt, { pull: 0.5 })
    place = out.place
    for (const c of r.cars) if (Math.abs(c.f - r.me.f) * r.road.line.length < 2.2 && Math.abs(c.lat - r.me.lat) < 0.8) through++
  }
  return { id, place, through, t: r.t, worst: Math.min(...r.cars.map((c) => c.f)) }
})
check('a race can be finished everywhere, and places gained', races.every((r) => r.t < 400 && r.place < 12), races.map((r) => `${r.id} P${r.place}`).join(', '))
check('cars do not drive through each other', races.every((r) => r.through < 6), `most: ${Math.max(...races.map((r) => r.through))} frames`)
check('the others get round as well', races.every((r) => r.worst > 1.5), Math.min(...races.map((r) => r.worst)).toFixed(2))
console.log(failed ? `\n${failed} of the checks FAILED` : '\nAll checks passed')
process.exit(failed ? 1 : 0)
