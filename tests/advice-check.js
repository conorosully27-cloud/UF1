// Advice check: the home screen's list, the track outlook and what the next
// level of a facility changes (DESIGN.md 5.13).
//   1. None of it changes the game, or fails, at any point of several seasons.
//   2. Each item appears when it should and goes once dealt with.
//   3. What a facility is said to change is what it changes.
//   4. Text: "an" before a vowel, one round.
// Usage: node tests/advice-check.js

import { startSeason, simulateRound, endSeason } from '../src/engine/game.js'
import { todo, nextLevel } from '../src/engine/advice.js'
import { trackOutlook, weekendObjectives } from '../src/engine/highlights.js'
import { FACILITIES, cfdMultiplier, headcountCap } from '../src/engine/org.js'
import { buildFacility } from '../src/engine/hq.js'
import { startProject, plannedSpendPerRound } from '../src/engine/development.js'
import { acceptOffer, freeSlots, slotTiers } from '../src/engine/sponsors.js'
import { cashAhead } from '../src/engine/economy.js'
import { competent } from './bot.js'
import { testGame, check, summarize } from './helpers.js'

const has = (g, id) => todo(g).some((x) => x.id === id)

// 1. Read-only, over four seasons.
let changed = 0
let tooLong = 0
let oddRank = 0
let looks = 0
for (const seed of [3, 11]) {
  const g = testGame(seed)
  const look = () => {
    const before = JSON.stringify(g)
    const items = todo(g)
    for (const id of Object.keys(FACILITIES)) nextLevel(g, id)
    if (g.phase === 'season') {
      const o = trackOutlook(g)
      if (!(o.here.rank >= 1 && o.here.rank <= o.teams)) oddRank++
      if (!!o.best !== (g.round < g.calendar.length - 1)) oddRank++
    }
    if (JSON.stringify(g) !== before) changed++
    if (items.length > 4 && items.some((x) => x.level === 'tip')) tooLong++
    looks++
  }
  for (let s = 0; s < 2; s++) {
    look()
    competent(g)
    startSeason(g)
    while (g.phase === 'season') { look(); competent(g); simulateRound(g) }
    endSeason(g)
  }
}
check('looking never changes the game', changed === 0, `${looks} looks`)
check('tips never make the list longer than four', tooLong === 0)
check('the track outlook gives a real rank, and a later race until the last', oddRank === 0)

// 2. Items come and go.
const g = testGame(5)
check('idle designers are pointed out', has(g, 'idle-aero') && has(g, 'idle-mech'))
startProject(g, { area: 'aero', size: 'minor' })
check('and not once they have work', !has(g, 'idle-aero') && has(g, 'idle-mech'))
g.dev.repeat.mech = { area: 'chassis', size: 'minor', approach: 'standard' }
check('nor with an upgrade set to repeat', !has(g, 'idle-mech'))
check('no warning while the money lasts', !has(g, 'cash') && Math.min(...cashAhead(g, plannedSpendPerRound(g))) > 0)
g.finance.cash = 1
for (const d of Object.values(g.org.staff)) d.heads *= 2
check('a warning when cash is on course to run out', has(g, 'cash') && todo(g)[0].level === 'warn')

const thin = testGame(5)
thin.finance.cash = 0
thin.finance.cash = 1 - Math.min(...cashAhead(thin, plannedSpendPerRound(thin)), 0)
const lowest = Math.min(thin.finance.cash, ...cashAhead(thin, plannedSpendPerRound(thin)))
check('and when the margin is too thin to take a crash', lowest > 0 && lowest < 1.5 && has(thin, 'cash'), `lowest £${lowest.toFixed(1)}m`)

const s = testGame(5)
const tier = slotTiers(s)[0]
s.sponsors.deals = s.sponsors.deals.filter((d) => d.tier !== tier)
s.sponsors.offers = [{ ...testOffer(s, tier), demand: 0 }]
check('an empty slot with an offer waiting is a warning', has(s, `sponsor-${tier}`))
s.sponsors.offers[0].demand = 100
check('but not if no driver of yours meets its demand', !has(s, `sponsor-${tier}`))
s.sponsors.offers[0].demand = 0
acceptOffer(s, s.sponsors.offers[0].id, 'guaranteed')
check('and it goes once the deal is signed', freeSlots(s, tier) === 0 && !has(s, `sponsor-${tier}`))
function testOffer(game, t) {
  const target = { type: 'classified', value: 5, label: 'x' }
  return { id: 999, name: 'Test Sponsor', tier: t, value: 3, seasons: 1, targets: { balanced: target, incentive: target }, expires: 99 }
}

const b = testGame(5)
b.finance.cash = 40
check('with money to spare and nothing being built, a building is suggested', has(b, 'build'))
buildFacility(b, 'simulator')
check('and not while one is going up', !has(b, 'build'))

// 3. The facility lines, against the real thing.
const f = testGame(5)
check('every facility says what its next level changes', Object.keys(FACILITIES).every((id) => nextLevel(f, id).length > 0))
const cfd = nextLevel(f, 'cfd').join()
const office = nextLevel(f, 'designOffice').join()
f.org.facilities.cfd.level++
f.org.facilities.designOffice.level++
check('the CFD line matches the level it promises', cfd.endsWith(`×${cfdMultiplier(f.org).toFixed(2)}`), cfd)
check('so does the Design Office line', office.includes(`→ ${headcountCap(f.org, 'aero')}`), office)
for (const x of Object.values(f.org.facilities)) x.level = 5
check('nothing is promised past level 5', Object.keys(FACILITIES).every((id) => nextLevel(f, id).length === 0))

// 4. Text.
const texts = []
for (let seed = 1; seed <= 12; seed++) {
  const t = testGame(seed)
  startSeason(t)
  // Cars of every pace, so that every rival comes up.
  for (const k of ['aero', 'chassis']) t.teams.player.car[k] = 40 + seed * 4
  for (let i = 0; i < 16; i++) { t.round = i; for (const o of weekendObjectives(t)) texts.push(o.text) }
  for (const d of t.sponsors.deals) if (d.target) texts.push(d.target.label)
  for (const o of t.sponsors.offers) texts.push(o.targets.balanced.label, o.targets.incentive.label)
}
const wrong = texts.filter((t) => /\ba [aeiou]/i.test(t) || /\b1 (races|rounds)\b/.test(t))
check('"an" before a vowel, and one race', wrong.length === 0 && texts.some((t) => / an A/.test(t)), wrong[0] ?? `${texts.length} texts`)

summarize('advice checks')
