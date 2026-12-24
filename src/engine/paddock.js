// What the paddock remembers and talks about (DESIGN.md 5.14): each driver's
// seasons, who won at each circuit, the awards at the end of a year, and the
// stories after each race. Everything here is worked out from results that are
// already in: it is kept for reading, and nothing in the game depends on it.

import { PLAYER, START_YEAR, getStandings, overall, year } from './core.js'
import { TRACK_BY_ID, POINTS } from './data/tracks.js'
import { mean, ordinal, plural, surname } from './util.js'
import { hashString } from './rng.js'

const CIRCUIT_YEARS = 10 // races remembered at each circuit
const teamName = (game, id) => game.teams[id]?.name ?? id
const nameOf = (game, id) => game.drivers[id]?.name ?? id
const trackName = (id) => TRACK_BY_ID[id]?.name ?? id
export const possessive = (name) => `${name}${name.endsWith('s') ? "'" : "'s"}`

// ---- Kept as the game goes ----

// After each race: who won here and took pole, and where the player's cars came.
export function fileRace(game, res) {
  const who = (r) => ({ id: r.id, name: nameOf(game, r.id), teamId: r.teamId })
  const pole = res.quali.find((q) => q.pos === 1)
  const at = ((game.circuits ??= {})[res.trackId] ??= [])
  at.push({
    year: year(game), winner: who(res.race[0]), pole: pole ? who(pole) : null, wet: res.weather.race !== 'dry',
    mine: res.race.filter((r) => r.teamId === PLAYER).map((r) => ({ name: nameOf(game, r.id), pos: r.status === 'finished' ? r.pos : null })),
  })
  if (at.length > CIRCUIT_YEARS) at.shift()
}

// At the end of a season: a line in the career of everyone who raced.
export function fileSeason(game) {
  const table = getStandings(game).drivers
  for (const row of table) {
    const line = seasonLine(game, row.id, table)
    if (line) (game.drivers[row.id].record ??= []).push(line)
  }
}

// ---- Drivers and teams ----

// How two cars of a team have compared: qualifying, and races both finished.
export function headToHead(game, id, results = game.results) {
  const out = { quali: [0, 0], race: [0, 0], mates: [] }
  for (const res of results) {
    const mine = res.race.find((r) => r.id === id)
    const mate = mine && res.race.find((r) => r.teamId === mine.teamId && r.id !== id)
    if (!mate) continue
    if (!out.mates.includes(mate.id)) out.mates.push(mate.id)
    const q = (x) => res.quali.find((r) => r.id === x)?.pos ?? 99
    out.quali[q(id) < q(mate.id) ? 0 : 1]++
    if (mine.status === 'finished' && mate.status === 'finished') out.race[mine.pos < mate.pos ? 0 : 1]++
  }
  return out
}

// A driver's season so far in one line, or null if they have not raced.
export function seasonLine(game, id, table = getStandings(game).drivers) {
  const row = table.find((d) => d.id === id)
  const raced = game.results.map((res) => ({ r: res.race.find((x) => x.id === id), pole: res.quali[0]?.id === id })).filter((x) => x.r)
  if (!row || !raced.length) return null
  const finished = raced.filter((x) => x.r.status === 'finished')
  const h = headToHead(game, id)
  return {
    year: year(game), teamId: raced.at(-1).r.teamId, pos: table.indexOf(row) + 1, starts: raced.length, points: row.points, wins: row.wins,
    podiums: finished.filter((x) => x.r.pos <= 3).length, poles: raced.filter((x) => x.pole).length, dnfs: raced.length - finished.length,
    best: finished.length ? Math.min(...finished.map((x) => x.r.pos)) : null, quali: h.quali, race: h.race,
  }
}

// Every race of the season for a driver, or for the better car of a team:
// where it started and finished, for the strip of results.
export function seasonStrip(game, { driver, team }) {
  return game.calendar.map((trackId, round) => {
    const res = game.results.find((r) => r.round === round)
    const rows = res ? res.race.filter((r) => (driver ? r.id === driver : r.teamId === team)) : []
    const best = rows.slice().sort((a, b) => (a.status === 'dnf') - (b.status === 'dnf') || a.pos - b.pos)[0]
    return { trackId, name: trackName(trackId), round, run: !!res, pos: best?.status === 'finished' ? best.pos : null, out: best?.status === 'dnf' ? best.reason : null, grid: best?.grid ?? null, points: rows.reduce((s, r) => s + r.points, 0), pole: !!res && rows.some((r) => res.quali[0]?.id === r.id) }
  })
}

// The most wins, podiums, poles and titles since the save began, the retired included.
export function records(game, n = 5) {
  const poles = {}
  for (const races of Object.values(game.circuits ?? {})) for (const r of races) if (r.pole) poles[r.pole.id] = (poles[r.pole.id] ?? 0) + 1
  const people = [
    ...Object.values(game.drivers).map((d) => ({ id: d.id, name: d.name, teamId: d.teamId, ...d.career })),
    ...(game.retired ?? []).map((r) => ({ id: null, teamId: null, podiums: 0, ...r, retired: true })),
  ]
  const top = (key) => people.filter((p) => p[key] > 0).sort((a, b) => b[key] - a[key] || a.starts - b.starts).slice(0, n)
  return { wins: top('wins'), titles: top('titles'), podiums: top('podiums') }
}

// ---- The awards at the end of a season ----

// Each award: who, for what, and the numbers behind it.
export function seasonAwards(game) {
  if (!game.results.length) return []
  const st = getStandings(game)
  const out = []
  const add = (key, title, ids, text) => {
    const teamId = game.results.flatMap((r) => r.race).findLast((r) => r.id === ids[0])?.teamId
    out.push({ key, title, ids, names: ids.map((id) => nameOf(game, id)), teamId, text })
  }
  const enough = game.results.length * 0.6
  const lines = st.drivers.map((d) => {
    const runs = game.results.map((res) => ({ res, r: res.race.find((x) => x.id === d.id), d: res.detail?.[d.id], q: res.quali.find((x) => x.id === d.id) })).filter((x) => x.r)
    return { id: d.id, runs, row: d }
  }).filter((x) => x.runs.length >= enough)

  // Finishing ahead of their pace on the day, among the cars that got to the
  // flag, or everyone at the back would gain from the retirements.
  const beaten = (k) => 1 + k.res.race.filter((r) => r.status === 'finished' && k.res.detail[r.id]?.paceRank < k.d.paceRank).length - k.r.pos
  const over = lines.map((x) => ({ ...x, by: mean(x.runs.filter((k) => k.r.status === 'finished' && k.d).map(beaten)) })).sort((a, b) => b.by - a.by)[0]
  if (over?.by > 0) add('overachiever', 'Overachiever of the year', [over.id], `Finished ${over.by.toFixed(1)} places higher than their pace on the day, on average`)

  const poles = lines.map((x) => ({ ...x, n: x.runs.filter((k) => k.q?.pos === 1).length, avg: mean(x.runs.map((k) => k.q?.pos ?? 24)) })).sort((a, b) => b.n - a.n || a.avg - b.avg)[0]
  if (poles) add('qualifier', 'Qualifier of the year', [poles.id], poles.n ? `${plural(poles.n, 'pole')}, and ${ordinal(Math.max(1, Math.round(poles.avg)))} on the grid on average` : `${ordinal(Math.round(poles.avg))} on the grid on average`)

  const passes = lines.map((x) => ({ ...x, n: x.runs.reduce((s, k) => s + (k.d?.passes ?? 0), 0) })).sort((a, b) => b.n - a.n)[0]
  if (passes?.n) add('overtaker', 'Overtaker of the year', [passes.id], `${passes.n} ${passes.n === 1 ? 'pass' : 'passes'} made on track`)

  // The drive of the season: places gained, and worth more towards the front.
  const drives = lines.flatMap((x) => x.runs.filter((k) => k.r.status === 'finished').map((k) => ({ id: x.id, k, worth: (k.r.grid - k.r.pos) * (k.r.pos <= 3 ? 1.7 : k.r.pos <= 10 ? 1.3 : 1) }))).sort((a, b) => b.worth - a.worth)[0]
  if (drives?.worth > 0) add('drive', 'Drive of the year', [drives.id], `${ordinal(drives.k.r.grid)} to ${ordinal(drives.k.r.pos)} in ${trackName(drives.k.res.trackId)}`)

  // New to the grid since the save began, and young: a returning veteran is no rookie.
  const rookie = game.season > 1 ? lines.filter((x) => game.drivers[x.id].career.debut === year(game) && game.drivers[x.id].age <= 23)[0] : null
  if (rookie) add('rookie', 'Rookie of the year', [rookie.id], `${ordinal(st.drivers.indexOf(rookie.row) + 1)} in the championship with ${plural(rookie.row.points, 'point')}`)

  // The closest pair of team-mates over a full season.
  const pairs = Object.values(game.teams).map((t) => lines.filter((x) => x.runs.at(-1).r.teamId === t.id)).filter((p) => p.length === 2).map(([a, b]) => {
    const h = headToHead(game, a.id)
    return { a, b, h, apart: Math.abs(h.quali[0] - h.quali[1]) + Math.abs(h.race[0] - h.race[1]) + Math.abs(a.row.points - b.row.points) / 10 }
  }).sort((x, y) => x.apart - y.apart)[0]
  if (pairs) add('pair', 'Closest team-mates', [pairs.a.id, pairs.b.id], `${pairs.h.quali.join('–')} in qualifying and ${pairs.h.race.join('–')} in races`)

  // The race with the most happening in it.
  const wild = game.results.map((res) => ({ res, n: res.stats.safetyCars * 1.5 + (res.stats.redFlags ?? 0) * 3 + res.stats.retirements * 0.7 + (res.race[0].grid - 1) * 0.8 + (res.weather.race === 'dry' ? 0 : 2) })).sort((a, b) => b.n - a.n)[0]
  const w = wild.res
  const bits = [w.race[0].grid > 1 && `won from ${ordinal(w.race[0].grid)}`, w.weather.race !== 'dry' && 'rain', w.stats.redFlags > 0 && 'a red flag', w.stats.retirements > 0 && plural(w.stats.retirements, 'retirement')].filter(Boolean)
  out.push({ key: 'race', title: 'Race of the year', ids: [w.race[0].id], names: [trackName(w.trackId)], trackId: w.trackId, teamId: w.race[0].teamId, text: `${nameOf(game, w.race[0].id)}${bits.length ? `: ${bits.join(', ')}` : ' won'}` })

  // The team that climbed furthest from last year.
  const climb = st.constructors.map((c, i) => ({ c, pos: i + 1, by: game.lastStandings.indexOf(c.id) - i })).sort((a, b) => b.by - a.by)[0]
  if (climb.by > 0) out.push({ key: 'team', title: 'Most improved team', ids: [], names: [climb.c.name], teamId: climb.c.id, text: `${ordinal(climb.pos + climb.by)} to ${ordinal(climb.pos)}` })
  return out
}

// ---- The stories after a race ----

// What there is to say after the last race, the biggest first:
// { key, title, text, ids (drivers), teamId, about ('you' for the player's team) }.
// Nothing the player could not see for themselves in the tables.
export function paddockStories(game, most = 5) {
  const res = game.results.at(-1)
  if (!res || (game.phase !== 'season' && game.phase !== 'seasonEnd')) return []
  const n = game.results.length
  const left = game.calendar.length - n
  const now = getStandings(game)
  const was = n > 1 ? getStandings(game, game.results.slice(0, -1)) : null
  const out = []
  const say = (weight, key, title, text, { ids = [], teamId = null, about = null } = {}) => out.push({ weight, key, title, text, ids, teamId: teamId ?? res.race.find((r) => r.id === ids[0])?.teamId ?? game.drivers[ids[0]]?.teamId ?? null, about })
  // One of a few ways to put it, the same every time the page is shown.
  const pick = (key, ...ways) => ways[hashString(`${game.seed}|story|${game.season}|${game.round}|${key}`) % ways.length]
  const last = (id) => surname(nameOf(game, id))
  const win = res.race[0]

  // The drivers' title.
  const [d1, d2] = now.drivers
  const margin = d1.points - d2.points
  const decided = (st, races) => st && st.drivers[0].points - st.drivers[1].points > races * POINTS[0]
  if (decided(now, left) || left === 0) {
    if (!decided(was, left + 1)) say(100, 'title', `${d1.name} is ${year(game)} champion`, left ? `${last(d1.id)} cannot be caught with ${plural(left, 'race')} to go.` : `${last(d1.id)} takes the title by ${plural(margin, 'point')} from ${last(d2.id)}.`, { ids: [d1.id] })
  } else if (was && was.drivers[0].id !== d1.id && d1.points > 0) {
    say(80, 'leader', `${last(d1.id)} takes the championship lead`, margin ? `${plural(margin, 'point')} clear of ${last(d2.id)}, with ${plural(left, 'race')} to go.` : `Level on points with ${last(d2.id)}, but ahead on results.`, { ids: [d1.id] })
  } else if (left <= 6 && margin <= 25) {
    say(70, 'close', margin <= 8 ? `${last(d1.id)} and ${last(d2.id)}: nothing in it` : pick('close', 'The title race is wide open', `${last(d2.id)} still has a chance`, 'The title is not settled yet'), margin ? `${plural(margin, 'point')} between ${last(d1.id)} and ${last(d2.id)}, ${plural(left, 'race')} to go.` : `${last(d1.id)} and ${last(d2.id)} are level with ${plural(left, 'race')} to go.`, { ids: [d1.id, d2.id] })
  }

  // The winner: a run of wins, a first, or a win from a long way back.
  let run = 0
  while (run < n && game.results[n - 1 - run].race[0].id === win.id) run++
  const wins = game.results.filter((r) => r.race[0].id === win.id).length
  const career = game.drivers[win.id]?.career
  if (run >= 3) say(66 + run, 'run', `${run} in a row for ${last(win.id)}`, n === run ? 'Unbeaten so far this season.' : `Nobody else has won since ${trackName(game.results[n - 1 - run].trackId)}.`, { ids: [win.id] })
  else if (career?.wins === 1 && game.drivers[win.id].generated) say(78, 'first', `A first win for ${nameOf(game, win.id)}`, `At the ${ordinal(career.starts)} attempt, for ${teamName(game, win.teamId)}.`, { ids: [win.id] })
  else if (win.grid >= 8) say(64, 'fromback', `${last(win.id)} wins from ${ordinal(win.grid)}`, `The ${n > 1 ? `${ordinal(wins)} win of the season` : 'first win of the season'} did not come the easy way.`, { ids: [win.id] })
  else if (n >= 4 && wins === 1) {
    const winners = new Set(game.results.map((r) => r.race[0].id)).size
    if (winners >= 4) say(48, 'winners', `${winners} winners in ${n} races`, `${last(win.id)} is the latest to join in.`, { ids: [win.id] })
  }

  // The same winner here as last time, and what there is to say about any race.
  const before = game.circuits?.[res.trackId]?.at(-2)
  const where = trackName(res.trackId)
  if (before && before.winner.id === win.id) say(46, 'again', `${last(win.id)} wins in ${where} again`, `The ${year(game)} race went the same way as ${before.year}.`, { ids: [win.id] })
  const second = res.race[1]
  const ahead = second?.gap != null ? second.gap : null
  if (!out.some((s) => ['run', 'first', 'fromback', 'winners', 'again'].includes(s.key))) say(20, 'winner', n === 1 ? `${last(win.id)} takes the first race` : pick('winner', `${last(win.id)} wins in ${where}`, `${possessive(where)} race goes to ${last(win.id)}`), `${win.grid === 1 ? 'From pole' : `From ${ordinal(win.grid)}`}${ahead != null ? `, ${ahead < 2 ? 'by just' : 'by'} ${ahead.toFixed(1)} seconds from ${last(second.id)}` : ''}.`, { ids: [win.id] })

  // The championship leader out of the race.
  const lead = was?.drivers[0]
  const fell = lead?.points > 0 && res.race.find((r) => r.id === lead.id && r.status === 'dnf')
  if (fell && !decided(was, left + 1)) say(62, 'leaderout', `No points for the leader`, `${last(lead.id)} went out${fell.reason === 'crash' || fell.reason === 'collision' ? ` in a ${fell.reason}` : ` (${fell.reason})`}${d1.id === lead.id ? ` but still leads${margin ? ` by ${plural(margin, 'point')}` : ''}` : ''}.`, { ids: [lead.id] })

  // A driver who keeps not finishing.
  const unlucky = res.race.filter((r) => r.status === 'dnf').map((r) => ({ r, k: game.results.slice(-4).filter((x) => x.race.some((y) => y.id === r.id && y.status === 'dnf')).length })).sort((a, b) => b.k - a.k)[0]
  if (unlucky?.k >= 3) say(unlucky.r.teamId === PLAYER ? 57 : 42, 'dnfs', `${last(unlucky.r.id)} out again`, `${unlucky.k === 4 ? 'Four' : 'Three'} retirements in the last ${n < 4 ? 'three' : 'four'} races.`, { ids: [unlucky.r.id], about: unlucky.r.teamId === PLAYER ? 'you' : null })

  // Who could be had next winter: said after mid-season and again near the end.
  if (n === 9 || n === 13) {
    const free = now.drivers.filter((d) => d.teamId !== PLAYER && game.drivers[d.id]?.teamId && game.drivers[d.id].contract?.years === 1).sort((a, b) => overall(game.drivers[b.id]) - overall(game.drivers[a.id])).slice(0, 3)
    if (free.length) say(47, 'contracts', free.length > 1 ? 'Contracts running out' : `${possessive(last(free[0].id))} contract is running out`, `${free.map((d) => `${last(d.id)} (${teamName(game, d.teamId)})`).join(', ')}: signed only to the end of the year.`, { ids: free.map((d) => d.id) })
  }

  // A podium nobody expected, from a team outside the usual front.
  const carRank = (id) => now.constructors.findIndex((c) => c.id === id) + 1
  const shock = res.race.slice(0, 3).find((r) => r.teamId !== PLAYER && r.id !== win.id && carRank(r.teamId) >= 6)
  if (shock) say(58, 'shock', `${last(shock.id)} puts ${teamName(game, shock.teamId)} on the podium`, `${ordinal(shock.pos)} for the team lying ${ordinal(carRank(shock.teamId))}.`, { ids: [shock.id] })

  // Your team: up or down the table, and who is in reach.
  const at = (st) => st.constructors.findIndex((c) => c.id === PLAYER)
  const me = at(now)
  const us = teamName(game, PLAYER)
  const points = (i) => now.constructors[i]?.points ?? 0
  if (was && at(was) !== me && points(me) > 0) {
    const up = me < at(was)
    say(75, 'table', up ? `${us} climb to ${ordinal(me + 1)}` : `${us} slip to ${ordinal(me + 1)}`, up ? `Past ${teamName(game, now.constructors[me + 1].id)} in the constructors' championship${me ? `, with ${teamName(game, now.constructors[me - 1].id)} next, ${plural(points(me - 1) - points(me), 'point')} ahead` : ''}.` : `${teamName(game, now.constructors[me - 1].id)} go ahead by ${points(me - 1) === points(me) ? 'their better results' : plural(points(me - 1) - points(me), 'point')}.`, { teamId: PLAYER, about: 'you' })
  } else if (me > 0 && points(me) > 0 && points(me - 1) - points(me) <= 6) {
    say(52, 'reach', `${teamName(game, now.constructors[me - 1].id)} in reach`, `${us} are ${points(me - 1) === points(me) ? 'level on points with them' : `${plural(points(me - 1) - points(me), 'point')} behind`} in the fight for ${ordinal(me)}.`, { teamId: PLAYER, about: 'you' })
  }
  // Your best result of the season so far.
  const mine = (r) => Math.min(...r.race.filter((x) => x.teamId === PLAYER && x.status === 'finished').map((x) => x.pos))
  const top = res.race.find((r) => r.teamId === PLAYER && r.status === 'finished' && r.pos === mine(res))
  if (top && n > 1 && top.pos < Math.min(...game.results.slice(0, -1).map(mine))) say(top.pos <= 10 ? 68 : 55, 'best', `${ordinal(top.pos)}: ${possessive(us)} best of the season`, `${nameOf(game, top.id)} brings it home from ${ordinal(top.grid)} on the grid.`, { ids: [top.id], about: 'you' })
  const scoring = game.honours?.streaks.scoring ?? 0
  if (scoring >= 3) say(50 + scoring, 'scoring', `${us} score again`, `That is ${scoring} races in a row in the points.`, { teamId: PLAYER, about: 'you' })

  // Team-mates: said as the gap in qualifying becomes hard to ignore, one rival pair a week.
  const mates = []
  for (const t of Object.values(game.teams)) {
    const [a, b] = t.drivers
    if (!a || !b) continue
    const h = headToHead(game, a)
    if (h.mates.length !== 1 || h.mates[0] !== b) continue
    const [hi, lo] = h.quali[0] >= h.quali[1] ? [a, b] : [b, a]
    const [x, y] = [Math.max(...h.quali), Math.min(...h.quali)]
    const q = (id) => res.quali.find((r) => r.id === id)?.pos ?? 99
    // Only in the week the gap reaches five, and again at nine.
    if ((x - y === 5 || x - y === 9) && q(hi) < q(lo)) mates.push({ t, hi, lo, x, y, ends: game.drivers[lo]?.contract?.years === 1 })
  }
  for (const m of [mates.find((x) => x.t.isPlayer), mates.filter((x) => !x.t.isPlayer).sort((a, b) => b.ends - a.ends)[0]].filter(Boolean)) {
    const { t, hi, lo, x, y, ends } = m
    say(t.isPlayer ? 60 : 40 + (ends ? 6 : 0), `mates-${t.id}`, `${last(hi)} ${x}, ${last(lo)} ${y}`, `Qualifying at ${teamName(game, t.id)} is going one way${ends ? `, and ${possessive(last(lo))} contract ends this year` : ''}.`, { ids: [lo, hi], teamId: t.id, about: t.isPlayer ? 'you' : null })
  }

  // Milestones.
  for (const r of res.race) {
    const c = game.drivers[r.id]?.career
    if (c && c.starts >= 50 && c.starts % 50 === 0) say(38, `starts-${r.id}`, `${c.starts} starts for ${nameOf(game, r.id)}`, `Counting from ${Math.max(START_YEAR, c.debut ?? 0)}: ${plural(c.wins, 'win')} and ${c.podiums === 1 ? '1 podium' : `${c.podiums} podiums`}.`, { ids: [r.id] })
    if (c && r.pos <= 3 && c.podiums === 1 && r.id !== win.id && game.drivers[r.id].generated) say(56, `podium-${r.id}`, `First podium for ${nameOf(game, r.id)}`, `${ordinal(r.pos)} at the ${ordinal(c.starts)} attempt.`, { ids: [r.id] })
  }

  // The midfield, in the week it closes up.
  const close3 = (st, i) => st.constructors[i + 2].points > 0 && st.constructors[i].points - st.constructors[i + 2].points <= 4
  if (n >= 4) {
    for (let i = 3; i < now.constructors.length - 2; i++) {
      const [a, c] = [now.constructors[i], now.constructors[i + 2]]
      if (close3(now, i) && !close3(was, i)) { say(36, 'midfield', a.points === c.points ? 'Three teams level' : `${plural(a.points - c.points, 'point')} cover${a.points - c.points === 1 ? 's' : ''} ${ordinal(i + 1)} to ${ordinal(i + 3)}`, `${a.name}, ${now.constructors[i + 1].name} and ${c.name} are fighting over the same prize money.`, { teamId: a.id }); break }
    }
  }

  // Someone better than their results.
  const quiet = now.drivers.map((d, i) => ({ d, i })).filter(({ d }) => game.drivers[d.id] && d.teamId !== PLAYER && game.drivers[d.id].teamId).map(({ d, i }) => ({ d, i, o: overall(game.drivers[d.id]) })).filter((x) => x.o >= 86 && x.d.points === 0)[0]
  if (quiet && n >= 5 && n % 3 === 2) say(34, 'quiet', `Still no points for ${last(quiet.d.id)}`, `${plural(n, 'race')} in, and one of the grid's better drivers has nothing to show for it.`, { ids: [quiet.d.id] })

  return out.sort((a, b) => b.weight - a.weight).slice(0, most)
}
