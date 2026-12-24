// The world around your team, in pictures and a few words: the stories after
// each race, what happened last time at a circuit, and the season's awards.

import React from 'react'
import { PLAYER, getStandings, playerPosition, year } from '../engine/game.js'
import { paddockStories, seasonAwards, seasonLine, seasonStrip } from '../engine/paddock.js'
import { seasonReview } from '../engine/highlights.js'
import { ordinal, plural, teamColor } from './format.js'
import Face from './Face.jsx'
import { DriverName, TeamName } from './parts.jsx'
import { MateDuel, Strip } from './Profile.jsx'
import TrackOutline from './TrackOutline.jsx'

function Faces({ game, ids, size, mood = 0.1 }) {
  return <span className="faces">{ids.slice(0, 3).map((id) => <DriverName key={id} game={game} id={id}><Face driver={game.drivers[id] ?? { id }} color={teamColor(game, game.drivers[id]?.teamId ?? '')} size={size} mood={mood} /></DriverName>)}</span>
}

const MOODS = { title: 1, first: 1, run: 0.8, leader: 0.8, winner: 0.8, again: 0.8, fromback: 0.9, winners: 0.8, shock: 0.9, best: 0.8, dnfs: -0.8, leaderout: -0.7, quiet: -0.6 }

// What the paddock is talking about after a race.
export function PaddockStories({ game }) {
  const stories = paddockStories(game)
  if (!stories.length) return null
  return (
    <div className="panel paddock">
      <div className="kicker">In the paddock</div>
      <ul className="stories">
        {stories.map((s) => (
          <li key={s.key} className={s.about === 'you' ? 'is-you' : ''} style={{ '--tc': teamColor(game, s.teamId ?? '') }}>
            {s.ids.length > 0 && <Faces game={game} ids={s.ids} size={44} mood={MOODS[s.key] ?? 0} />}
            <div><b>{s.title}</b><p>{s.text}</p></div>
          </li>
        ))}
      </ul>
    </div>
  )
}

// What came out of the factories and offices this round, or over the winter.
export function News({ game }) {
  if (!game.news.length) return null
  return (
    <div className="panel">
      <div className="kicker">{game.phase === 'preseason' ? 'Over the winter' : 'From the factories'}</div>
      <ul className="plain">{game.news.map((n, i) => <li key={i}>{n}</li>)}</ul>
    </div>
  )
}

// The last race held at a circuit, once there has been one.
export function LastTime({ game, trackId }) {
  const races = game.circuits?.[trackId]
  const r = races?.at(-1)
  if (!r) return null
  const mine = r.mine.map((m) => (m.pos ? ordinal(m.pos) : 'out'))
  const wins = races.filter((x) => x.winner.id === r.winner.id).length
  return (
    <p className="lasttime">
      <span className="muted">In {r.year}{r.wet ? ', in the rain' : ''}:</span> <DriverName game={game} id={r.winner.id}>{r.winner.name}</DriverName> won for <TeamName game={game} id={r.winner.teamId} />{wins > 1 ? `, ${wins === 2 ? 'a second win here' : `win number ${wins} here`}` : ''}. Your cars: {mine.join(' and ')}.
    </p>
  )
}

export function Awards({ game, awards }) {
  if (!awards?.length) return null
  return (
    <ul className="awards">
      {awards.map((a) => (
        <li key={a.key} className={a.teamId === PLAYER ? 'is-you' : ''} style={{ '--tc': teamColor(game, a.teamId ?? '') }}>
          {a.trackId ? <TrackOutline id={a.trackId} size={56} title={a.names[0]} /> : a.ids.length ? <Faces game={game} ids={a.ids} size={a.ids.length > 1 ? 44 : 60} mood={0.8} /> : <i className="award-team" />}
          <div>
            <span>{a.title}</span>
            <b>{a.ids.length && !a.trackId ? a.ids.map((id, i) => <React.Fragment key={id}>{i > 0 && ' and '}<DriverName game={game} id={id}>{a.names[i]}</DriverName></React.Fragment>) : a.trackId ? a.names[0] : <TeamName game={game} id={a.teamId} />}</b>
            <p>{a.text}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Champion({ kicker, color, faces, name, line, rest }) {
  return (
    <div className="champ" style={{ '--tc': color }}>
      <div className="champ-top">{faces}<div><span>{kicker}</span><h3>{name}</h3><p>{line}</p></div></div>
      <ol>{rest.map((r) => <li key={r.key}><span>{r.pos}</span>{r.name}<b>{r.points}</b></li>)}</ol>
    </div>
  )
}

// The end of a season: where you finished, the champions, the awards, and
// how your drivers did. `children` is the button that moves on.
export function SeasonReview({ game, children }) {
  const st = getStandings(game)
  const pos = playerPosition(game)
  const r = seasonReview(game)
  const up = r.lastPos - pos
  const [d1, ...others] = st.drivers
  const [c1, ...teams] = st.constructors
  const facts = [['Points', r.points], ['Best finish', r.best ? ordinal(r.best) : '—'], ['Races in the points', r.scoring], ...(r.podiums ? [['Podiums', r.podiums]] : []), ...(r.wins ? [['Wins', r.wins]] : []), ['Retirements', r.dnfs]]
  return (
    <div className="review">
      <section className="panel review-top">
        <p className="next-round">{year(game)} season</p>
        <h2>{ordinal(pos)}<small>{up > 0 ? `up ${plural(up, 'place')} on last year` : up < 0 ? `down ${plural(-up, 'place')} on last year` : 'the same as last year'}</small></h2>
        <dl className="facts">{facts.map(([label, v]) => <div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}</dl>
        <Strip cells={seasonStrip(game, { team: PLAYER })} />
        <div className="actions">{children}</div>
      </section>
      <div className="cols">
        <Champion kicker={`${year(game)} drivers' champion`} color={teamColor(game, d1.teamId)} name={<DriverName game={game} id={d1.id} />}
          faces={<Faces game={game} ids={[d1.id]} size={104} mood={1} />}
          line={`${plural(d1.points, 'point')}, ${plural(d1.wins, 'win')} and ${plural(d1.podiums, 'podium')} for ${game.teams[d1.teamId].name}`}
          rest={others.slice(0, 3).map((d, i) => ({ key: d.id, pos: i + 2, name: <DriverName game={game} id={d.id} />, points: d.points }))} />
        <Champion kicker={`${year(game)} constructors' champions`} color={teamColor(game, c1.id)} name={<TeamName game={game} id={c1.id} />}
          faces={<Faces game={game} ids={game.teams[c1.id].drivers} size={72} mood={1} />}
          line={`${plural(c1.points, 'point')}, ${plural(c1.points - teams[0].points, 'point')} clear`}
          rest={teams.slice(0, 3).map((c, i) => ({ key: c.id, pos: i + 2, name: <TeamName game={game} id={c.id} />, points: c.points }))} />
      </div>
      <h2>The {year(game)} awards</h2>
      <Awards game={game} awards={seasonAwards(game)} />
      <h2>Your drivers</h2>
      <div className="cols">
        {game.teams[PLAYER].drivers.map((id) => ({ id, line: seasonLine(game, id), marks: game.results.map((x) => x.ratings?.[id]?.score).filter((x) => x != null) })).filter((x) => x.line).map(({ id, line, marks }) => (
          <div className="panel yours-card" key={id}>
            <DriverName game={game} id={id} className="pro-driver">
              <Face driver={game.drivers[id]} color={teamColor(game, PLAYER)} size={64} mood={marks.length ? Math.max(-1, Math.min(1, (marks.reduce((s, x) => s + x, 0) / marks.length - 6) / 2)) : 0} />
              <span><b>{game.drivers[id].name}</b><small>{ordinal(line.pos)} · {plural(line.points, 'point')} · best {line.best ? ordinal(line.best) : '—'}</small></span>
              {marks.length > 0 && <strong title="Average rating out of 10">{(marks.reduce((s, x) => s + x, 0) / marks.length).toFixed(1)}</strong>}
            </DriverName>
            <Strip cells={seasonStrip(game, { driver: id })} />
          </div>
        ))}
      </div>
      <div className="panel"><MateDuel game={game} id={game.teams[PLAYER].drivers[0]} /></div>
    </div>
  )
}
