// The paddock check: what the game remembers and says about the season.
//   1. Records: every season of every driver adds up to their career, and
//      each circuit remembers its last races.
//   2. The stories after each race are true, complete and change nothing.
//   3. The awards name people who raced, for what they did.
//   4. Saves from before any of this was kept still work.
// Usage: node tests/v9-check.js

import { startSeason, simulateRound, endSeason, getStandings, migrateSave, PLAYER } from '../src/engine/game.js'
import { paddockStories, seasonAwards, seasonLine, seasonStrip, headToHead, records } from '../src/engine/paddock.js'
import { surname } from '../src/engine/util.js'
import { steady } from './bot.js'
import { testGame, check, summarize } from './helpers.js'

const SEASONS = process.env.FAST ? 3 : 6
const bad = { facts: [], text: [], title: [], awards: [], sums: [], duel: [] }
const kinds = new Set()
let changed = false
let quiet = 0
let weeks = 0
const messy = (s) => typeof s !== 'string' || !s || /undefined|NaN|null|Infinity|\[object| {2}/.test(s)

for (const seed of [1, 2, 3, 4]) {
  const g = testGame(seed)
  for (let s = 0; s < SEASONS; s++) {
    steady(g)
    startSeason(g)
    let crowned = 0
    let ahead = null
    while (g.phase === 'season') {
      steady(g)
      const res = simulateRound(g)
      const at = `${seed}/${g.season}/${g.round}`
      const before = JSON.stringify(g)
      const stories = paddockStories(g, 99)
      if (JSON.stringify(g) !== before || JSON.stringify(paddockStories(g, 99)) !== JSON.stringify(stories)) changed = true
      weeks++
      if (!stories.length) quiet++
      if (new Set(stories.map((x) => x.key)).size !== stories.length) bad.text.push(`${at}: said twice`)
      const st = getStandings(g)
      const find = (k) => stories.find((x) => x.key === k)
      for (const x of stories) {
        kinds.add(x.key.split('-')[0])
        if (messy(x.title) || messy(x.text) || !x.ids.every((id) => g.drivers[id]) || (x.teamId && !g.teams[x.teamId])) bad.text.push(`${at}: ${x.title} | ${x.text}`)
      }
      // The title: said once a season, of the driver who then wins it.
      if (find('title')) { crowned++; ahead = find('title').ids[0] }
      if (find('leader') && find('leader').ids[0] !== st.drivers[0].id) bad.facts.push(`${at}: leader`)
      for (const k of ['run', 'first', 'fromback', 'again', 'winner', 'winners']) if (find(k) && find(k).ids[0] !== res.race[0].id) bad.facts.push(`${at}: ${k}`)
      if (find('run') && !g.results.slice(-3).every((r) => r.race[0].id === res.race[0].id)) bad.facts.push(`${at}: not three in a row`)
      const best = find('best')
      if (best) { const r = res.race.find((x) => x.id === best.ids[0]); if (r.teamId !== PLAYER || g.results.slice(0, -1).some((q) => q.race.some((x) => x.teamId === PLAYER && x.status === 'finished' && x.pos <= r.pos))) bad.facts.push(`${at}: best of the season`) }
      const contracts = find('contracts')
      if (contracts?.ids.some((id) => g.drivers[id].contract.years !== 1)) bad.facts.push(`${at}: contracts`)
      if (find('dnfs') && res.race.find((r) => r.id === find('dnfs').ids[0]).status !== 'dnf') bad.facts.push(`${at}: retirements`)
    }
    const st = getStandings(g)
    if (crowned !== 1 || ahead !== st.drivers[0].id) bad.title.push(`${seed}/${g.season}: said ${crowned} times`)
    // Two team-mates' scores are each other's, turned round.
    for (const t of Object.values(g.teams)) {
      const [a, b] = t.drivers.map((id) => headToHead(g, id))
      if (a?.mates.length === 1 && b?.mates.length === 1 && a.mates[0] === t.drivers[1] && b.mates[0] === t.drivers[0] && (a.quali.join() !== b.quali.slice().reverse().join() || a.race.join() !== b.race.slice().reverse().join())) bad.duel.push(`${seed}/${t.id}`)
    }
    // The awards.
    const awards = seasonAwards(g)
    const raced = new Set(g.results.flatMap((r) => r.race.map((x) => x.id)))
    for (const a of awards) if (messy(a.title) || messy(a.text) || a.names.some(messy) || !a.ids.every((id) => raced.has(id)) || !g.teams[a.teamId]) bad.awards.push(`${seed}/${g.season}: ${a.title} ${a.names} ${a.text}`)
    const drive = awards.find((a) => a.key === 'drive')
    if (drive && !drive.text.match(/^\d+\w\w to \d+\w\w in /)) bad.awards.push(drive.text)
    if (awards.length < 6) bad.awards.push(`${seed}/${g.season}: only ${awards.length}`)
    // A strip shows every round once, and adds up to the season's points.
    const top = st.drivers[0]
    const strip = seasonStrip(g, { driver: top.id })
    if (strip.length !== 16 || strip.reduce((n, c) => n + c.points, 0) !== top.points || seasonLine(g, top.id).points !== top.points) bad.sums.push(`${seed}: strip`)
    endSeason(g)
    if (g.history.at(-1).awards.length !== awards.length) bad.awards.push(`${seed}: not kept`)
  }
  for (const d of Object.values(g.drivers)) {
    const rec = d.record ?? []
    for (const k of ['starts', 'points', 'wins', 'podiums']) if (rec.reduce((n, l) => n + l[k], 0) !== d.career[k]) bad.sums.push(`${seed}: ${surname(d.name)} ${k}`)
  }
  for (const [id, races] of Object.entries(g.circuits)) if (races.length !== SEASONS || races.some((r) => !r.winner.name || r.mine.length !== 2)) bad.sums.push(`${seed}: ${id}`)
  const rec = records(g)
  if (rec.wins.some((r, i) => i && r.wins > rec.wins[i - 1].wins) || rec.titles.reduce((n, r) => n + r.titles, 0) > SEASONS) bad.sums.push(`${seed}: records`)

  // 4. The same save without any of it, as an older build left it.
  const old = JSON.parse(JSON.stringify(g))
  delete old.circuits
  for (const d of Object.values(old.drivers)) delete d.record
  for (const h of old.history) delete h.awards
  try {
    migrateSave(old)
    steady(old)
    startSeason(old)
    while (old.phase === 'season') { simulateRound(old); paddockStories(old) }
    records(old)
    endSeason(old)
  } catch (e) { bad.text.push(`old save: ${e.message}`) }
}

const first = (list) => list.slice(0, 4).join('; ')
check('a career is the sum of its seasons', bad.sums.length === 0, first(bad.sums))
check('team-mates\' scores agree with each other', bad.duel.length === 0, first(bad.duel))
check('there is something to say after every race', quiet === 0, `${weeks} races, ${kinds.size} kinds of story`)
check('the stories read cleanly, on old saves too', bad.text.length === 0, first(bad.text))
check('the stories are true', bad.facts.length === 0, first(bad.facts))
check('the title is announced once, for the champion', bad.title.length === 0, first(bad.title))
check('there are many kinds of story', kinds.size >= 14, [...kinds].join(', '))
check('the awards are earned', bad.awards.length === 0, first(bad.awards))
check('telling the story changes nothing in the game', !changed)

summarize()
