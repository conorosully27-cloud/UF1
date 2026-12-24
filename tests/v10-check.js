// The outlook check: what the workshop, staff and sponsor screens say about
// what lies ahead (DESIGN.md 5.15).
//   1. Parts reach the car at the race they were promised for.
//   2. A gain is worth what the pace table says it is, and staff change what
//      they are said to change.
//   3. Promises: "done" stays done, "out of reach" is never reached, and at
//      the season's end each one agrees with what is paid.
//   4. Looking changes nothing in the game.
// Usage: node tests/v10-check.js

import { startSeason, simulateRound, endSeason, prepareTargets, PLAYER } from '../src/engine/game.js'
import { seasonMetrics } from '../src/engine/core.js'
import { startProject, capacity, expectedGain } from '../src/engine/development.js'
import { arrivals, raceAhead, factoryLoad, gridRank, worth, gapAhead, staffEffect, dealOutlook, targetOutlook } from '../src/engine/outlook.js'
import { ROLES } from '../src/engine/org.js'
import { competent, steady } from './bot.js'
import { testGame, check, summarize } from './helpers.js'

// 1. Arrivals, with skill drifting, repeats, rushed parts and work banked.
let promised = 0
let off = 0
let wide = 0
for (const seed of [1, 2, 3, 4, 5, 6]) {
  const g = testGame(seed)
  steady(g)
  startSeason(g)
  g.finance.cash = 80
  g.dev.repeat = { aero: { area: 'aero', size: 'minor', approach: 'standard' }, mech: seed % 2 ? { area: 'tyreCare', size: 'minor', approach: 'safe', rush: true } : null }
  g.dev.nextYearShare = seed % 3 ? 30 : 0
  const due = {}
  while (g.phase === 'season') {
    if (g.round % 3 === 0) {
      const spec = { area: ['aero', 'chassis', 'reliability', 'tyreCare'][(g.round / 3 + seed) % 4], size: g.round % 2 ? 'major' : 'minor', approach: 'standard', rush: g.round === 6 }
      const said = arrivals(g, spec).new
      const p = startProject(g, spec, true)
      if (p) {
        if (arrivals(g)[p.id] !== said) wide++ // the same answer before and after starting it
        // Rushed parts added later can push this one back, so only a season without them is held to its word.
        if (said && !(seed % 2) && g.round !== 3) due[p.id] = { at: g.round + said - 1, spec }
      }
    }
    const before = new Set([...g.dev.builds, ...g.dev.queues.aero, ...g.dev.queues.mech].map((p) => p.id))
    const round = g.round
    simulateRound(g)
    const after = new Set([...g.dev.builds, ...g.dev.queues.aero, ...g.dev.queues.mech].map((p) => p.id))
    for (const id of before) if (!after.has(id) && due[id]) { promised++; const d = Math.abs(due[id].at - round); if (d > 1) off++; delete due[id] }
  }
}
check('parts arrive within a race of when they were promised', promised >= 8 && off === 0, `${promised} parts, ${off} late or early`)
check('a project is promised the same race before and after it starts', wide === 0)

// 2. Worth, rank, staff.
const g = testGame(7)
steady(g)
startSeason(g)
for (let i = 0; i < 5; i++) simulateRound(g)
const lap = worth(g, 'aero', 2)
check('a gain in Aero is worth time on track', lap.kind === 'lap' && lap.seconds > 0.02 && lap.seconds < 0.06, `${lap.seconds.toFixed(3)} s a lap for 2 points`)
check('nothing gained is worth nothing', worth(g, 'chassis', 0).seconds === 0)
const f = worth(g, 'reliability', 5)
check('Reliability lowers the chance of a breakdown', f.then < f.now)
check('Tyre Care slows the wear', worth(g, 'tyreCare', 5).then < 1)
check('ranks run from 1 to the number of teams', ['aero', 'chassis', 'power', 'tyreCare', 'reliability'].every((a) => { const r = gridRank(g, a); return r.rank >= 1 && r.rank <= r.teams && r.best >= r.mine }))
check('the gap ahead is never negative', !gapAhead(g) || gapAhead(g).seconds >= 0)
check('next year starts after the last race', raceAhead(g, 16 - g.round).seasons === 0 && raceAhead(g, 17 - g.round).seasons === 1 && raceAhead(g, 17 - g.round).round === 1)
const wrong = Object.keys(ROLES).filter((role) => {
  const now = g.org.keyStaff[role].rating
  return !staffEffect(g, role, now + 20).length || !staffEffect(g, role, now + 20).every((x) => x.good) || staffEffect(g, role, now).length || staffEffect(g, role, now - 20).some((x) => x.good)
})
check('better staff make things better, in every role', wrong.length === 0, wrong.join(', '))
const was = capacity(g).mech
const says = staffEffect(g, 'technicalDirector', 90).find((x) => x.label.startsWith('Mechanical work'))
g.org.keyStaff.technicalDirector.rating = 90
check('and by as much as was said', says.from === was.toFixed(1) && says.to === capacity(g).mech.toFixed(1), `${says.from} to ${says.to}`)

// 3. and 4. Promises through whole seasons.
let looks = 0
let changed = 0
const lies = []
const seen = {}
for (const seed of [1, 2, 3, 4]) {
  const game = testGame(seed)
  for (let s = 0; s < 3; s++) {
    competent(game)
    game.options.targets = true
    prepareTargets(game, 20)
    startSeason(game, ['sporting', 'commercial', 'technical'].map((c, i) => { const o = game.targets.offer.filter((x) => x.category === c)[(seed + s) % 2]; return { id: o.id, area: o.area, level: ['safe', 'standard', 'stretch'][(seed + s + i) % 3] } }))
    const final = {}
    const look = () => {
      const before = JSON.stringify(game)
      const m = seasonMetrics(game)
      const all = [
        ...game.sponsors.deals.filter((d) => d.target).map((d) => [`d${d.id}`, dealOutlook(game, d, m).promise]),
        ...game.targets.chosen.map((t) => [`t${t.id}`, targetOutlook(game, t, m)]),
      ]
      arrivals(game); factoryLoad(game); gapAhead(game)
      for (const a of ['aero', 'chassis', 'tyreCare', 'reliability']) worth(game, a, expectedGain(game, a, 'minor', 'standard').expected)
      if (JSON.stringify(game) !== before) changed++
      looks++
      for (const [id, p] of all) {
        seen[p.state] = (seen[p.state] || 0) + 1
        if (!(p.share >= 0 && p.share <= 1) || /NaN|undefined/.test(`${p.now}${p.heading ?? ''}`)) lies.push(`${id}: ${JSON.stringify(p)}`)
        if (final[id] && final[id] !== p.state) lies.push(`${seed}/${game.season}/${game.round} ${id}: ${final[id]}, then ${p.state}`)
        if (p.state === 'done' || p.state === 'gone') final[id] = p.state
      }
    }
    while (game.phase === 'season') { look(); competent(game); simulateRound(game) }
    look()
    const deals = game.sponsors.deals.filter((d) => d.target).map((d) => [d.name, final[`d${d.id}`]])
    const targets = game.targets.chosen.map((t) => final[`t${t.id}`])
    endSeason(game)
    const report = game.seasonReport.targets.report
    report.forEach((r, i) => { if ((targets[i] === 'done') !== r.met) lies.push(`${seed}: ${r.name} ${r.mark}: said ${targets[i]}, was ${r.met}`) })
    const paid = game.seasonReport.sponsors
    if (paid) for (const [name, said] of deals) { const line = paid.find((x) => x.name === name); if (line && (said === 'done') !== !!line.hit) lies.push(`${seed}: ${name} said ${said}, was ${line.hit}`) }
    else lies.push('no sponsor report')
  }
}
check('what is said about a promise comes true', lies.length === 0, lies.slice(0, 4).join('; ') || Object.entries(seen).map(([k, v]) => `${k} ${v}`).join(', '))
check('looking never changes the game', changed === 0, `${looks} looks`)
check('the player is on every table', gridRank(g, 'aero').teams === Object.keys(g.teams).length && !!g.teams[PLAYER])

summarize()
