// Visuals V7 check: the race report, the highlights and the engine note.
//   1. The log of a race: a place for every car on every lap it finished, the
//      winner on the road last of all, and a fastest lap that could be real.
//   2. The story: a headline and lines for every race of several seasons,
//      agreeing with the result.
//   3. The highlights: in order, inside the race, no overlaps, and each pass
//      they show is there in the pictures. Watching them changes nothing.
//   4. The engine note rises with speed in each gear and stays in range.
//   (The drawing is checked in the browser, the sound by rendering it there.)
// Usage: node tests/v7-check.js

import { startSeason, simulateRound, migrateSave, PLAYER } from '../src/engine/game.js'
import { beginWeekend, incidentDue, resolveIncident, toQualifying, runQualifying, startRace, nextLap, followStrategist, finishWeekend } from '../src/engine/live.js'
import { TRACK_BY_ID } from '../src/engine/data/tracks.js'
import { placesByLap, leaders, logOf, raceStory } from '../src/ui/story.js'
import { raceClips } from '../src/ui/replay.js'
import { frameSnapshot } from '../src/ui/circuit.js'
import { engineNote } from '../src/ui/sound.js'
import { testGame, check, summarize } from './helpers.js'

// 1 and 2. Whole seasons on the quick path.
const bad = []
const heads = new Set()
let races = 0
for (const seed of [1, 2, 3]) {
  const g = testGame(seed)
  startSeason(g)
  while (g.phase === 'season') {
    const res = simulateRound(g)
    races++
    const at = `${seed}/${res.trackId}`
    const log = logOf(g, res)
    if (!log) { bad.push(`${at}: no log`); continue }
    const places = placesByLap(log)
    const laps = TRACK_BY_ID[res.trackId].laps
    if (log.laps.length !== laps) bad.push(`${at}: ${log.laps.length} laps`)
    for (const r of res.race) {
      if (r.status === 'finished' ? places[r.id].length !== laps + 1 : places[r.id].length > laps) bad.push(`${at}: ${r.id} has ${places[r.id].length} places`)
      if (places[r.id][0] !== r.grid) bad.push(`${at}: ${r.id} grid`)
    }
    // Without penalties the last lap is the result.
    if (!res.race.some((r) => r.penalty)) for (const r of res.race) if (r.status === 'finished' && places[r.id].at(-1) !== r.pos) bad.push(`${at}: ${r.id} placed wrongly`)
    if (Object.values(leaders(log).led).reduce((a, b) => a + b, 0) !== laps) bad.push(`${at}: laps led`)
    const base = TRACK_BY_ID[res.trackId].baseLap
    if (log.best && (log.best.time < base * 0.99 || log.best.time > base * 1.3)) bad.push(`${at}: fastest lap ${log.best.time}`)
    const { headline, lines } = raceStory(g, res)
    heads.add(headline.replace(/^\S+( Jr)?|\d+(\.\d+)?\w*/g, '_'))
    if (/undefined|NaN|\[object/.test([headline, ...lines].join(' ')) || lines.length < 4) bad.push(`${at}: story: ${headline} ${lines.join(' ')}`)
    if (!res.race.filter((r) => r.teamId === PLAYER).every((r) => lines.some((l) => l.startsWith(g.drivers[r.id].name)))) bad.push(`${at}: your cars are missing`)
  }
}
check('every race has a full log and a story that fits it', bad.length === 0, bad.slice(0, 4).join(' ; '))
check('the headlines vary', heads.size >= 5, `${heads.size} kinds over ${races} races`)

// An older race without a log still has a story.
const old = testGame(4)
startSeason(old)
const first = simulateRound(old)
delete old.raceLog
migrateSave(old)
check('a save without a log still tells the story', raceStory(old, first).lines.length >= 3)

// 3. Highlights of races watched live.
const wrong = []
let clipsSeen = 0
for (const seed of [2, 7, 9]) {
  const g = testGame(seed)
  startSeason(g)
  beginWeekend(g)
  const settle = () => { if (incidentDue(g)) resolveIncident(g, 'a') }
  settle(); toQualifying(g); settle(); runQualifying(g); settle(); startRace(g)
  while (g.weekend.phase === 'race') { followStrategist(g); nextLap(g) }
  const { state: st, frames } = g.weekend
  const before = JSON.stringify(g)
  const clips = raceClips(st, frames)
  clipsSeen += clips.length
  if (JSON.stringify(g) !== before) wrong.push(`${seed}: changed the race`)
  if (clips.length < 5 || clips.length > 12) wrong.push(`${seed}: ${clips.length} clips`)
  if (clips[0].title !== 'Lights out' || !clips.at(-1).title.endsWith('takes the flag')) wrong.push(`${seed}: no start or finish`)
  clips.forEach((c, i) => {
    if (!(c.from >= 0 && c.from < c.to && c.to <= 1) || !frames.some((f) => f.lap === c.lap)) wrong.push(`${seed}: clip ${i} out of range`)
    const was = clips[i - 1]
    if (was && (c.lap < was.lap || (c.lap === was.lap && c.from < was.from))) wrong.push(`${seed}: clip ${i} out of order`)
    const [, by] = c.title.match(/ passes (.+)$/) ?? []
    if (by) {
      const f = frames.find((x) => x.lap === c.lap)
      const at = (p) => { const o = frameSnapshot(st, f, p).order.map((r) => r.c); return o.findIndex((x) => x.id === c.focus) - o.findIndex((x) => x.e.name.endsWith(by)) }
      if (!(at(c.from) > 0 && at(c.to) < 0)) wrong.push(`${seed}: ${c.title} on lap ${c.lap + 1} is not in the pictures`)
    }
  })
  finishWeekend(g)
  if (!g.raceLog) wrong.push(`${seed}: no log after a live race`)
}
check('highlights show what happened, in order', wrong.length === 0, wrong.slice(0, 4).join(' ; ') || `${clipsSeen} clips`)
check('no highlights without the laps', raceClips({ laps: 50, events: [], cars: [] }, []).length === 0)

// 4. The engine.
const notes = Array.from({ length: 320 }, (_, i) => engineNote(30 + i, 8))
check('the engine note stays in range', notes.every((f) => f > 80 && f < 320))
check('the note drops at each gear change and only there', notes.filter((f, i) => i && f < notes[i - 1]).length === 7)
check('without gears the note only climbs', Array.from({ length: 320 }, (_, i) => engineNote(30 + i, 0)).every((f, i, a) => !i || f >= a[i - 1]))

summarize()
