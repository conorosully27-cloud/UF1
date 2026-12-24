// A driver's or a team's page, opened by their name anywhere in the game.
// It shows what is known in public: ratings, results and contracts, never a
// hidden trait such as a young driver's potential.

import React, { useEffect, useRef, useState } from 'react'
import { PLAYER, getStandings, overall, paceTable, year, START_YEAR } from '../engine/game.js'
import { headToHead, seasonLine, seasonStrip } from '../engine/paddock.js'
import { rivalTracker } from '../engine/highlights.js'
import { carCode, money, onColor, ordinal, plural, teamColor, trackCode } from './format.js'
import Face from './Face.jsx'
import Badge from './Badge.jsx'
import { DriverName, TeamName } from './parts.jsx'
import { Seg } from './weekendParts.jsx'

const SKILLS = [['pace', 'Pace'], ['racecraft', 'Racecraft'], ['consistency', 'Consistency'], ['wet', 'Wet'], ['feedback', 'Feedback'], ['marketability', 'Marketability']]
const RATINGS = [['aero', 'Aero'], ['chassis', 'Chassis'], ['power', 'Power'], ['reliability', 'Reliability'], ['tyreCare', 'Tyre Care']]
const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length)

// Ratings as bars from `from` to 100, each with a mark for what it is compared with.
function Bars({ rows, from, versus }) {
  const at = (v) => `${Math.max(0, Math.min(100, ((v - from) / (100 - from)) * 100))}%`
  return (
    <dl className="bars">
      {rows.map(({ label, value, other }) => {
        const by = Math.round(value) - Math.round(other)
        return (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="bar-line" aria-hidden="true"><i style={{ width: at(value) }} />{other != null && <b style={{ left: at(other) }} />}</dd>
            <dd className="bar-value">{Math.round(value)} <span className={by > 0 ? 'good' : by < 0 ? 'bad' : 'muted'} title={`Against ${versus}: ${Math.round(other)}`}>{by > 0 ? `+${by}` : by < 0 ? `−${-by}` : '='}</span></dd>
          </div>
        )
      })}
    </dl>
  )
}

const cellKind = (c) => (!c.run ? 'todo' : c.out ? 'out' : c.pos == null ? 'todo' : c.pos === 1 ? 'p1' : c.pos <= 3 ? 'podium' : c.pos <= 10 ? 'points' : 'rest')

// A season's races as a row of small squares: gold for a win, through podiums
// and points to a retirement.
export function Strip({ cells }) {
  return (
    <ol className="strip">
      {cells.map((c) => (
        <li key={c.round} className={`st-${cellKind(c)}`} title={`${c.name}: ${!c.run ? 'still to come' : c.out ? `retired (${c.out})` : c.pos == null ? 'did not race' : `${ordinal(c.pos)} from ${ordinal(c.grid)}`}${c.pole ? ', pole' : ''}`}>
          <b>{!c.run ? '' : c.out ? 'R' : c.pos ?? '–'}</b><span>{trackCode(c.trackId)}</span>
        </li>
      ))}
    </ol>
  )
}

// Two sides of a comparison as one bar, split where the score is.
export function Duel({ label, score, left, right }) {
  const all = score[0] + score[1]
  return (
    <div className="duel">
      <b>{score[0]}</b><span className="duel-bar" aria-hidden="true"><i style={{ width: `${all ? (100 * score[0]) / all : 50}%`, background: left }} /><i style={{ flex: 1, background: right }} /></span><b>{score[1]}</b>
      <span className="muted small">{label}</span>
    </div>
  )
}

// A team-mate can share the team colour, so the second side is always a neutral one.
export function MateDuel({ game, id }) {
  const h = headToHead(game, id)
  if (!h.mates.length) return null
  const color = teamColor(game, game.drivers[id].teamId ?? '')
  return (
    <>
      <p className="duel-names"><b>{game.drivers[id].name}</b><span>{h.mates.map((m, i) => <React.Fragment key={m}>{i > 0 && ', '}<DriverName game={game} id={m} /></React.Fragment>)}</span></p>
      <Duel label="Ahead in qualifying" score={h.quali} left={color} right="var(--line)" />
      <Duel label="Ahead in races both finished" score={h.race} left={color} right="var(--line)" />
    </>
  )
}

const Tile = ({ label, children }) => <div className="tile"><div className="kicker">{label}</div><div className="big">{children}</div></div>

function DriverPage({ game, d }) {
  const mine = game.teams[PLAYER].drivers.filter((id) => id !== d.id).map((id) => game.drivers[id])
  const [against, setAgainst] = useState('grid')
  const other = mine.find((m) => m.id === against)
  const grid = Object.values(game.teams).flatMap((t) => t.drivers).map((id) => game.drivers[id]).filter(Boolean)
  const line = seasonLine(game, d.id)
  const team = d.teamId ? game.teams[d.teamId] : null
  const change = overall(d) - d.lastOverall
  const lines = [...(line ? [{ ...line, now: true }] : []), ...(d.record ?? []).slice().reverse()]
  const c = d.contract
  const color = teamColor(game, d.teamId ?? '')
  return (
    <>
      <header className="pro-head" style={{ '--tc': color }}>
        <Face driver={d} color={color} size={128} mood={line && line.best <= 3 ? 0.7 : 0.1} />
        <div>
          <p className="pro-team">{team ? <TeamName game={game} id={d.teamId} /> : d.academy ? 'Your academy' : d.seat === 'other' ? 'Racing in another series' : 'Without a seat'}{game.reserve === d.id && ' · reserve'}</p>
          <h2 id="pro-title">{d.name}</h2>
          <p className="muted">Age {d.age}{c && !c.expired ? ` · signed for ${c.years > 1 ? `${c.years} seasons` : 'this season only'}` : c?.expired ? ' · out of contract' : ''}{c && d.teamId === PLAYER ? ` · ${money(c.salary, 2)} a year` : ''}</p>
        </div>
        <div className="pro-score"><b>{overall(d)}</b><span>Overall{change !== 0 && <em className={change > 0 ? 'good' : 'bad'}> {change > 0 ? `+${change}` : `−${-change}`}</em>}</span></div>
      </header>

      {line && (
        <section>
          <h3>{line.year} season</h3>
          <div className="tiles pro-tiles">
            <Tile label="Championship">{ordinal(line.pos)}</Tile><Tile label="Points">{line.points}</Tile><Tile label="Wins">{line.wins}</Tile>
            <Tile label="Podiums">{line.podiums}</Tile><Tile label="Poles">{line.poles}</Tile><Tile label="Best">{line.best ? ordinal(line.best) : '—'}</Tile>
          </div>
          <Strip cells={seasonStrip(game, { driver: d.id })} />
          <MateDuel game={game} id={d.id} />
        </section>
      )}

      <section>
        <div className="pro-row"><h3>Ratings</h3>{mine.length > 0 && <Seg value={other ? against : 'grid'} options={[['grid', 'The grid'], ...mine.map((m) => [m.id, carCode(m.name)])]} onPick={setAgainst} />}</div>
        <Bars from={50} versus={other ? other.name : 'the average on the grid'} rows={SKILLS.map(([k, label]) => ({ label, value: d[k], other: other ? other[k] : mean(grid.map((g) => g[k])) }))} />
        <p className="muted small">The mark on each bar is {other ? other.name : 'the average on the grid'}.</p>
      </section>

      {(lines.length > 0 || d.career.starts > 0) && (
        <section>
          <h3>Career since {START_YEAR}</h3>
          <p className="muted">{plural(d.career.starts, 'start')}, {plural(d.career.wins, 'win')}, {plural(d.career.podiums, 'podium')}, {plural(d.career.points, 'point')}{d.career.titles ? `, ${d.career.titles === 1 ? 'one championship' : `${d.career.titles} championships`}` : ''}.</p>
          {lines.length > 0 && (
            <div className="scroll">
              <table>
                <thead><tr><th>Year</th><th>Team</th><th className="n">Pos</th><th className="n">Points</th><th className="n">Wins</th><th className="n">Podiums</th><th className="n">Poles</th><th className="n">Best</th><th className="n" title="Qualifying against the team-mate">Quali</th></tr></thead>
                <tbody>{lines.map((l) => (
                  <tr key={l.year}>
                    <td>{l.year}{l.now && <span className="muted"> so far</span>}</td><td><TeamName game={game} id={l.teamId} /></td><td className="n"><b>{ordinal(l.pos)}</b></td><td className="n">{l.points}</td><td className="n">{l.wins || ''}</td>
                    <td className="n">{l.podiums || ''}</td><td className="n">{l.poles || ''}</td><td className="n">{l.best ? ordinal(l.best) : '—'}</td><td className="n">{l.quali[0] + l.quali[1] ? l.quali.join('–') : '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  )
}

function TeamPage({ game, t }) {
  const pace = paceTable(game)
  const rank = pace.findIndex((r) => r.id === t.id)
  const row = pace[rank]
  const mine = t.id === PLAYER
  const us = pace.find((r) => r.id === PLAYER)
  const st = getStandings(game).constructors
  const me = st.find((c) => c.id === t.id)
  const past = game.history.map((h) => ({ year: h.year, ...h.constructors.find((c) => c.id === t.id) })).filter((c) => c.pos)
  const best = (k) => Math.max(...pace.map((r) => r.car[k]))
  const color = teamColor(game, t.id)
  const against = mine || !game.results.length ? null : game.results.reduce((s, res) => {
    const top = (id) => Math.min(...res.race.filter((r) => r.teamId === id).map((r) => (r.status === 'dnf' ? 99 : r.pos)))
    s[top(PLAYER) < top(t.id) ? 0 : 1]++
    return s
  }, [0, 0])
  return (
    <>
      <header className="pro-head pro-headteam" style={{ '--tc': color }}>
        {mine ? <Badge team={t} size={92} /> : <span className="pro-mono" style={{ background: color, color: onColor(color) }} aria-hidden="true">{t.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>}
        <div>
          <p className="pro-team">{mine ? 'Your team' : rivalTracker(game)?.rival === t.id ? 'Your rival this season' : ''}</p>
          <h2 id="pro-title">{t.name}</h2>
          <p className="muted">{game.suppliers[t.supplier].name} power · {row.gap === 0 ? 'the fastest car on an average track' : `${ordinal(rank + 1)}-fastest car, ${row.gap.toFixed(2)} s a lap off the best`}</p>
        </div>
        {game.results.length > 0 && <div className="pro-score"><b>{ordinal(st.indexOf(me) + 1)}</b><span>{plural(me.points, 'point')}</span></div>}
      </header>

      <section>
        <h3>Drivers</h3>
        <div className="cols">
          {t.drivers.map((id) => game.drivers[id]).filter(Boolean).map((d) => {
            const line = seasonLine(game, d.id)
            return (
              <DriverName key={d.id} game={game} id={d.id} className="pro-driver">
                <Face driver={d} color={color} size={64} />
                <span><b>{d.name}</b><small>{line ? `${ordinal(line.pos)} · ${plural(line.points, 'point')}` : `Age ${d.age}`}</small></span><strong>{overall(d)}</strong>
              </DriverName>
            )
          })}
          {t.drivers.length === 0 && <p className="muted">No drivers signed yet.</p>}
        </div>
        {t.drivers[0] && game.results.length > 0 && <MateDuel game={game} id={t.drivers[0]} />}
      </section>

      {game.results.length > 0 && (
        <section>
          <h3>{year(game)}: best finish in each race</h3>
          <Strip cells={seasonStrip(game, { team: t.id })} />
          {against && <Duel label={`Races where ${game.teams[PLAYER].name} finished ahead of them, and behind`} score={against} left={teamColor(game, PLAYER)} right={color} />}
        </section>
      )}

      <section>
        <h3>The car</h3>
        <Bars from={30} versus={mine ? 'the best on the grid' : 'your car'} rows={RATINGS.map(([k, label]) => ({ label, value: row.car[k], other: mine ? best(k) : us.car[k] }))} />
        <p className="muted small">The mark on each bar is {mine ? 'the best on the grid' : 'your car'}.</p>
      </section>

      {past.length > 0 && (
        <section>
          <h3>In the championship</h3>
          <ol className="years">{past.map((c) => <li key={c.year} title={plural(c.points, 'point')}><i style={{ height: `${100 - ((c.pos - 1) / (st.length - 1)) * 88}%`, background: color }} /><b>{ordinal(c.pos)}</b><span>{c.year}</span></li>)}</ol>
        </section>
      )}
    </>
  )
}

// The page itself: a panel at the side of the screen (the whole of it on a phone).
// `trail` is the pages opened one from another, the last one showing.
export default function Profile({ game, trail, setTrail }) {
  const ref = useRef(null)
  const now = trail.at(-1)
  const key = now ? now.driver ?? now.team : null
  useEffect(() => { if (now && !ref.current.open) ref.current.showModal() }, [now])
  useEffect(() => { ref.current?.scrollTo(0, 0) }, [key])
  if (!now) return null
  const d = now.driver && game.drivers[now.driver]
  const t = now.team && game.teams[now.team]
  return (
    <dialog className="profile" ref={ref} aria-labelledby="pro-title" onClose={() => setTrail([])} onClick={(e) => { if (e.target === ref.current) ref.current.close() }}>
      <div className="pro-body">
        <div className="pro-bar">
          {trail.length > 1 && <button className="ghost" onClick={() => setTrail(trail.slice(0, -1))}>← Back</button>}
          <button className="ghost pro-close" onClick={() => ref.current.close()}>Close</button>
        </div>
        {d ? <DriverPage key={d.id} game={game} d={d} /> : t ? <TeamPage key={t.id} game={game} t={t} /> : null}
      </div>
    </dialog>
  )
}
