// What lies ahead, for the workshop, the staff and the sponsors' screens: when
// each upgrade reaches the car and what it is worth, what a new member of staff
// changes, and how each promise made for the season is going. Nothing here
// changes the game: it only reads it (DESIGN.md 5.15).

import { PLAYER, ROUNDS, clone, effectiveCar, paceTable, seasonMetrics, playerPosition } from './core.js'
import { AREAS, SIZES, capacity, chassisCap, plannedSpendPerRound, rollWidth } from './development.js'
import { carScore, mechFailureChance } from './weekend.js'
import { playerOps } from './org.js'
import { forecast, perRound, roundsLeft } from './economy.js'
import { TRACK_BY_ID } from './data/tracks.js'
import { ordinal } from './util.js'

const FAR = 48 // rounds looked ahead: three seasons

// How many races from now each part is on the car: 1 is the next race. With
// `spec`, also a project started now, under 'new'. The same steps as a round
// of real work (progressDevelopment), at today's strength.
export function arrivals(game, spec = null) {
  const cap = capacity(game)
  const share = 1 - game.dev.nextYearShare / 100
  const part = (p) => ({ id: p.id, rush: p.rush, units: p.units, design: p.units - p.done, build: p.units - p.buildDone, from: 0 })
  const queues = { aero: game.dev.queues.aero.map(part), mech: game.dev.queues.mech.map(part) }
  const builds = game.dev.builds.map(part)
  const fresh = (id, s) => ({ id, rush: !!s.rush, units: SIZES[s.size].units, design: SIZES[s.size].units, build: SIZES[s.size].units, from: 0 })
  if (spec) queues[AREAS[spec.area].pool].push(fresh('new', spec))
  const wanted = new Set([...queues.aero, ...queues.mech, ...builds].map((p) => p.id))
  const capped = (s) => s.area === 'chassis' && game.teams[PLAYER].car.chassis >= chassisCap(game) - 0.05
  const out = {}
  for (let n = 1; n <= FAR && wanted.size; n++) {
    for (const pool of ['aero', 'mech']) {
      const again = game.dev.repeat[pool]
      let units = cap[pool] * share
      while (units > 1e-9) {
        if (!queues[pool].length && again && !capped(again)) queues[pool].push(fresh('repeat', again))
        const p = queues[pool][0]
        if (!p) break
        const use = Math.min(p.design, units)
        p.design -= use
        units -= use
        if (p.design > 1e-9) continue
        queues[pool].shift()
        p.from = n + 1
        if (p.rush) builds.unshift(p)
        else builds.push(p)
      }
    }
    let build = cap.build
    for (const p of builds.slice()) {
      if (build <= 1e-9) break
      if (p.from > n && !p.rush) continue
      const use = Math.min(p.build, build)
      p.build -= use
      build -= use
      if (p.build > 1e-9) continue
      builds.splice(builds.indexOf(p), 1)
      if (wanted.delete(p.id)) out[p.id] = n
    }
  }
  return out
}

// The race `n` races from now (1 is the next one the factory can still work
// for): { track, round, seasons }, with `seasons` the winters in between. The
// calendar is the same every year.
export function raceAhead(game, n) {
  if (!n) return null
  // Work for a weekend is done before it starts.
  const at = game.round + n - 1 + (game.weekend ? 1 : 0)
  return { track: TRACK_BY_ID[game.calendar[at % ROUNDS]], round: (at % ROUNDS) + 1, seasons: Math.floor(at / ROUNDS) }
}

// Work waiting for the factory, in rounds of its time, and whether the
// designers are drawing faster than it can build.
export function factoryLoad(game) {
  const cap = capacity(game)
  const share = 1 - game.dev.nextYearShare / 100
  const busy = (pool) => (game.dev.queues[pool].length || game.dev.repeat[pool] ? cap[pool] * share : 0)
  const waiting = game.dev.builds.reduce((s, p) => s + p.units - p.buildDone, 0)
  return { waiting, rounds: waiting / cap.build, design: busy('aero') + busy('mech'), build: cap.build }
}

// Where a rating stands on the grid, as raced.
export function gridRank(game, area) {
  const cars = Object.keys(game.teams).map((id) => ({ id, v: effectiveCar(game, id)[area] }))
  const mine = cars.find((c) => c.id === PLAYER).v
  const best = cars.reduce((a, b) => (b.v > a.v ? b : a))
  return { mine, rank: 1 + cars.filter((c) => c.v > mine).length, teams: cars.length, best: best.v, bestId: best.id }
}

// What `gain` points of a rating do on track: seconds a lap over the races it
// will be there for (Aero and Chassis), the chance of a breakdown in a race
// (Reliability), or how fast the tyres wear (Tyre Care).
export function worth(game, area, gain, from = 1) {
  if (gain < 0) gain = 0
  const car = effectiveCar(game, PLAYER)
  if (area === 'reliability') return { kind: 'failure', now: mechFailureChance(car.reliability), then: mechFailureChance(car.reliability + 0.65 * gain) }
  if (area === 'tyreCare') return { kind: 'wear', now: 1, then: 1 - (gain * 0.012) / (1 + (75 - car.tyreCare) * 0.012) }
  const left = game.calendar.slice(game.round + from - 1)
  const tracks = (left.length ? left : game.calendar).map((id) => TRACK_BY_ID[id])
  const better = { ...car, [area]: car[area] + gain }
  const seconds = tracks.reduce((s, t) => s + (carScore(better, t.w) - carScore(car, t.w)) * 0.05, 0) / tracks.length
  return { kind: 'lap', seconds }
}

// The gap to the car just ahead on an average track, to set a gain against.
export function gapAhead(game) {
  const rows = paceTable(game)
  const i = rows.findIndex((r) => r.id === PLAYER)
  return i > 0 ? { id: rows[i - 1].id, seconds: rows[i].gap - rows[i - 1].gap } : null
}

// What a candidate would change in their role, as short phrases.
export function staffEffect(game, role, rating) {
  const then = { ...game, org: clone(game.org) }
  then.org.keyStaff[role].rating = rating
  const out = []
  const step = (label, f, show, better = 1) => {
    const a = f(game)
    const b = f(then)
    if (show(a) !== show(b)) out.push({ label, from: show(a), to: show(b), good: (b - a) * better > 0 })
  }
  step('Aero work a round', (g) => capacity(g).aero, (x) => x.toFixed(1))
  step('Mechanical work a round', (g) => capacity(g).mech, (x) => x.toFixed(1))
  step('Aero upgrades vary by', (g) => rollWidth(g, 'aero'), (x) => `±${Math.round(x * 100)}%`, -1)
  step('Mechanical upgrades vary by', (g) => rollWidth(g, 'mech'), (x) => `±${Math.round(x * 100)}%`, -1)
  step('Strategy', (g) => playerOps(g.org).strategy, (x) => x.toFixed(0))
  step('Setup', (g) => playerOps(g.org).setup, (x) => x.toFixed(0))
  if (role === 'commercialDirector') {
    const by = (0.8 + rating / 250) / (0.8 + game.org.keyStaff[role].rating / 250) - 1
    if (Math.abs(by) >= 0.005) out.push({ label: 'New sponsor offers', from: '', to: `${by > 0 ? '+' : '−'}${Math.round(Math.abs(by) * 100)}%`, good: by > 0 })
  }
  return out
}

// ---- Promises: sponsors' targets and the season's own ----

// Kinds that only ever go up (or, for the best finish, get better): once
// reached they cannot be lost. `most` is the most one race can add.
const COUNTS = { points: 43, wins: 1, podiums: 2, ahead: 1, classified: 1 }

// How a promise is going. `state` is 'done' (reached for good), 'on' (on
// course), 'behind' or 'gone' (out of reach); `share` how far along it is.
export function promise(game, { kind, mark, rival, area }, metrics = seasonMetrics(game)) {
  const left = game.phase === 'seasonEnd' ? 0 : roundsLeft(game)
  const played = ROUNDS - left
  const over = left === 0
  const teams = Object.keys(game.teams).length
  const settle = (met) => (over ? (met ? 'done' : 'gone') : met ? 'on' : 'behind')
  if (kind === 'pos' || kind === 'beat') {
    const pos = game.results.length ? metrics.pos : playerPosition(game)
    const need = kind === 'pos' ? mark : (game.results.length ? metrics.order[rival] : game.lastStandings.indexOf(rival) + 1) - 1
    const met = kind === 'pos' ? pos <= mark : pos <= need
    return { state: settle(met), share: met ? 1 : (teams - pos) / Math.max(1, teams - need), now: ordinal(pos), met }
  }
  if (kind === 'best') {
    const none = metrics.best >= 24
    const met = metrics.best <= mark
    return { state: met ? 'done' : over ? 'gone' : 'behind', share: met ? 1 : (24 - metrics.best) / (24 - mark), now: none ? 'nothing yet' : ordinal(metrics.best), met }
  }
  if (COUNTS[kind]) {
    const now = kind === 'ahead' ? metrics.ahead[rival] || 0 : metrics[kind]
    const met = now >= mark
    const state = met ? 'done' : mark - now > left * COUNTS[kind] ? 'gone' : !played || (now / played) * ROUNDS >= mark ? 'on' : 'behind'
    return { state, share: Math.min(1, now / mark), now: `${now}`, met, left: mark - now }
  }
  // Money, ratings and buildings: what they stand at, and for money where it is heading.
  const now = kind === 'rating' ? metrics.rating[area] : metrics[kind]
  const met = now >= mark - 1e-9
  const heading = kind === 'cash' ? forecast(game, plannedSpendPerRound(game))
    : kind === 'sponsor' ? now + perRound(game).income.sponsors * left
      : kind === 'facilities' ? now + Object.values(game.org.facilities).filter((f) => f.building && f.building.roundsLeft <= left).length
        : played ? (now / played) * ROUNDS : mark
  // Cash and a rating can still fall; the rest cannot.
  const state = met && (kind === 'sponsor' || kind === 'facilities') ? 'done' : over ? settle(met) : heading >= mark - 1e-9 ? 'on' : 'behind'
  const show = (x) => (kind === 'rating' ? `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(1)}` : kind === 'facilities' ? `${x}` : `${x < 0 ? '−' : ''}£${Math.abs(x).toFixed(1)}m`)
  return { state, share: Math.max(0, Math.min(1, now / mark)), now: show(now), heading: kind === 'rating' ? null : show(heading), met }
}

// A sponsor's deal: its promise, and how happy the sponsor would be if the
// season ended today (50 or more offers to renew).
export function dealOutlook(game, deal, metrics = seasonMetrics(game)) {
  const t = deal.target
  const p = t ? promise(game, { kind: t.type, mark: t.value, rival: t.rival }, metrics) : null
  const pos = game.results.length ? metrics.pos : playerPosition(game)
  const moved = (game.lastStandings.indexOf(PLAYER) + 1 - pos) * 3
  return { promise: p, today: Math.max(0, Math.min(100, deal.satisfaction + (t ? (p.met ? 12 : -10) : 0) + moved)) }
}

// One of the season's own targets (targets.js).
export const targetOutlook = (game, t, metrics = seasonMetrics(game)) => promise(game, { kind: t.id, mark: t.marks[t.level], rival: t.rival, area: t.area }, metrics)
