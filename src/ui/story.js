// The race told in words, from its result and its lap-by-lap log
// (`game.raceLog`, kept for the last race). No drawing here, so the checks can
// run it (tests/v7-check.js).

import { PLAYER } from '../engine/core.js'
import { TRACK_BY_ID } from '../engine/data/tracks.js'
import { ordinal, plural, surname } from '../engine/util.js'
import { lapTime } from './format.js'

// The log of this race, if it is the one that was kept.
export function logOf(game, result) {
  const log = game.raceLog
  return log && log.season === game.season && log.round === result.round ? log : null
}

// Every car's place on the grid and at the end of each lap, as `{ id: [place, ...] }`.
// A car's list ends on the last lap it completed.
export function placesByLap(log) {
  const out = Object.fromEntries(log.ids.map((id) => [id, []]))
  for (const order of [log.grid, ...log.laps.map((l) => l.o)]) [...order].forEach((ch, i) => out[log.ids[parseInt(ch, 36)]].push(i + 1))
  return out
}

// Who led each lap, and how often the lead changed hands on the track or in the pits.
export function leaders(log) {
  const led = {}
  let changes = 0
  let was = null
  for (const l of log.laps) {
    const id = log.ids[parseInt(l.o[0], 36)]
    led[id] = (led[id] ?? 0) + 1
    if (was && was !== id) changes++
    was = id
  }
  return { led, changes }
}

const often = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)
const secs = (x) => (x < 0.1 ? `${x.toFixed(3)} s` : `${x.toFixed(1)} s`)
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

export function raceStory(game, result) {
  const track = TRACK_BY_ID[result.trackId]
  const log = logOf(game, result)
  const name = (id) => game.drivers[id]?.name ?? id
  const short = (id) => surname(name(id))
  const [win, second, third] = result.race
  if (!win || win.status !== 'finished') return { headline: `Nobody finishes in ${track.name}`, lines: [] }
  const w = short(win.id)
  const margin = second?.status === 'finished' ? second.gap : null
  const lead = log && leaders(log)
  const led = lead?.led[win.id] ?? 0
  const roadWinner = log && log.ids[parseInt(log.laps.at(-1).o[0], 36)]
  const lastTaken = log ? log.laps.length - [...log.laps].reverse().findIndex((l) => log.ids[parseInt(l.o[0], 36)] !== roadWinner) : 0
  const wet = result.weather.race !== 'dry'

  let headline
  if (roadWinner && roadWinner !== win.id) headline = `Penalty hands ${w} the win`
  else if (win.grid >= 8) headline = `${w} storms from ${ordinal(win.grid)} to win`
  else if (log && lead.changes > 0 && led <= 3 && lastTaken > log.laps.length - 4) headline = `${w} snatches it at the end`
  else if (log && led === log.laps.length) headline = `${w} leads every lap`
  else if (margin != null && margin < 1) headline = margin < 0.1 ? `${w} wins by a whisker` : `${w} holds on by ${secs(margin)}`
  else if (wet) headline = `${w} masters the rain`
  else if (margin != null && margin > 12) headline = `${w} runs away with it`
  else if (win.grid === 1) headline = `${w} wins from pole`
  else headline = `${w} wins in ${track.name}`

  const lines = []
  const from = win.grid === 1 ? 'From pole' : `From ${ordinal(win.grid)} on the grid`
  const behind = second?.status === 'finished' ? `, ${secs(margin)} ahead of ${name(second.id)}${third?.status === 'finished' ? `, with ${name(third.id)} third` : ''}` : ''
  lines.push(`${from}, ${name(win.id)} won for ${game.teams[win.teamId]?.name ?? 'their team'}${behind}.`)
  if (roadWinner && roadWinner !== win.id) {
    const r = result.race.find((x) => x.id === roadWinner)
    lines.push(`${name(roadWinner)} crossed the line first, but a ${r.penalty}-second penalty dropped them to ${ordinal(r.pos)}.`)
  }
  const shape = []
  if (log) {
    const n = Object.keys(lead.led).length
    if (n > 1) shape.push(`the lead changed hands ${often(lead.changes)} between ${n === 2 ? 'two' : n} drivers`)
  }
  const sc = result.stats.safetyCars - (result.stats.vsc ?? 0)
  if (result.stats.redFlags) shape.push('the race was stopped by a red flag')
  if (sc) shape.push(`the safety car came out ${often(sc)}`)
  if (result.stats.vsc) shape.push(`the virtual safety car was used ${often(result.stats.vsc)}`)
  if (result.stats.retirements) shape.push(`${plural(result.stats.retirements, 'car')} retired`)
  if (shape.length) { const s = list(shape); lines.push(`${s[0].toUpperCase()}${s.slice(1)}.`) }
  const climb = result.race.filter((r) => r.status === 'finished' && r.teamId !== PLAYER && r !== win).sort((a, b) => (b.grid - b.pos) - (a.grid - a.pos))[0]
  if (climb && climb.grid - climb.pos >= 5) lines.push(`Drive of the day: ${name(climb.id)}, ${ordinal(climb.grid)} to ${ordinal(climb.pos)}.`)
  const places = log && placesByLap(log)
  for (const r of result.race.filter((x) => x.teamId === PLAYER)) {
    if (r.status !== 'finished') { lines.push(`${name(r.id)} started ${ordinal(r.grid)} and ${r.reason === 'crash' ? 'crashed out' : r.reason === 'collision' ? 'went out in a collision' : `retired (${r.reason})`}.`); continue }
    const best = places ? Math.min(...places[r.id].slice(1)) : r.pos
    lines.push(`${name(r.id)} finished ${ordinal(r.pos)}${r.pos === r.grid ? ', where they started' : ` from ${ordinal(r.grid)}`}${best < r.pos && best < r.grid ? `, having run as high as ${ordinal(best)}` : ''}.`)
  }
  if (log?.best) lines.push(`Fastest lap: ${name(log.best.id)}, ${lapTime(log.best.time)} on lap ${log.best.lap}.`)
  return { headline, lines }
}
