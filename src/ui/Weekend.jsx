import React from 'react'
import { DriverName, TeamName } from './parts.jsx'
import RaceReport from './RaceReport.jsx'
import { TRACK_BY_ID } from '../engine/data/tracks.js'
import { PLAYER } from '../engine/game.js'
import { lapTime, gap, raceGap, ordinal, driverColor } from './format.js'

export const overtakingText = (track) => (track.overtaking >= 0.75 ? 'Very hard' : track.overtaking >= 0.5 ? 'Hard' : track.overtaking >= 0.35 ? 'Average' : 'Easy')

export function TrackLine({ track }) {
  const w = track.w
  return (
    <span className="muted">
      {track.type} track · Aero {Math.round(w.aero * 100)}% / Chassis {Math.round(w.chassis * 100)}% / Power {Math.round(w.power * 100)}% ·
      overtaking {overtakingText(track).toLowerCase()} · {track.laps} laps
    </span>
  )
}

function PlayerBreakdown({ game, result }) {
  const mine = result.race.filter((r) => r.teamId === PLAYER)
  return (
    <div className="panel">
      {mine.map((r) => {
        const d = result.detail[r.id]
        const name = game.drivers[r.id].name
        return (
          <div key={r.id} style={{ marginBottom: 8, borderLeft: `4px solid ${driverColor(game, r.id)}`, paddingLeft: 10 }}>
            <b>{name}</b>: qualified {ordinal(d.qualiPos)}, started {ordinal(d.grid)},{' '}
            {r.status === 'dnf' ? <span className="bad">retired ({r.reason})</span> : <>finished <b>{ordinal(r.pos)}</b></>}
            {r.points > 0 && <span className="good"> · {r.points} points</span>}
            <ul className="plain muted">
              <li>Race pace on the day: {ordinal(d.paceRank)} fastest of {result.race.length}</li>
              <li>Time lost in traffic: {d.traffic.toFixed(1)} s · strategy and safety-car timing: {d.strategy >= 0 ? 'lost' : 'gained'} {Math.abs(d.strategy).toFixed(1)} s · pit stops: {d.pitExtra.toFixed(1)} s over a perfect stop</li>
              <li>Setup cost {d.setupLoss.toFixed(2)} s a lap · on-track passes made: {d.passes}</li>
              {d.notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

export default function WeekendReport({ game, result }) {
  const track = TRACK_BY_ID[result.trackId]
  // Routine stops by other teams are left out; yours, slow stops and everything else stay.
  const mine = (e) => e.ids.some((id) => result.race.find((r) => r.id === id)?.teamId === PLAYER)
  const events = result.events.filter((e) => e.type !== 'pit' || mine(e) || e.text.startsWith('Slow'))
  return (
    <div>
      <h2>Round {result.round + 1}: {track.name}</h2>
      <p><TrackLine track={track} /></p>
      <div className="chips">
        <span className="chip">Qualifying <b>{{ drying: 'drying', rain: 'rain arrived' }[result.weather.qualiType] ?? result.weather.quali}</b></span>
        <span className="chip">Race <b>{result.weather.race}</b></span>
        <span className="chip">Safety cars <b>{result.stats.safetyCars - (result.stats.vsc ?? 0)}</b></span>
        {result.stats.vsc > 0 && <span className="chip">Virtual safety cars <b>{result.stats.vsc}</b></span>}
        {result.stats.redFlags > 0 && <span className="chip">Red flag <b>{result.stats.redFlags}</b></span>}
        <span className="chip">Retirements <b>{result.stats.retirements}</b></span>
      </div>
      <RaceReport game={game} result={result} />
      <div className="row">
        <div className="scroll">
          <h3>Race</h3>
          <table>
            <thead><tr><th className="n">Pos</th><th>Driver</th><th>Team</th><th className="n">Grid</th><th>Result</th><th className="n">Pts</th></tr></thead>
            <tbody>
              {result.race.map((r) => (
                <tr key={r.id} className={r.teamId === PLAYER ? 'me' : ''} style={r.teamId === PLAYER ? { '--dc': driverColor(game, r.id) } : undefined}>
                  <td className="n">{r.pos}</td><td><DriverName game={game} id={r.id} /></td><td><TeamName game={game} id={r.teamId} /></td><td className="n">{r.grid}</td>
                  <td>{raceGap(r)}{r.penalty > 0 ? ` (incl. ${r.penalty} s penalty)` : ''}</td><td className="n">{r.points || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="scroll">
          <h3>Qualifying</h3>
          <table>
            <thead><tr><th className="n">Pos</th><th>Driver</th><th>Team</th><th>Out in</th><th className="n">Time</th><th className="n">Gap</th><th className="n">Grid</th></tr></thead>
            <tbody>
              {result.quali.map((q) => (
                <tr key={q.id} className={q.teamId === PLAYER ? 'me' : ''} style={q.teamId === PLAYER ? { '--dc': driverColor(game, q.id) } : undefined}>
                  <td className="n">{q.pos}</td><td><DriverName game={game} id={q.id} />{q.error ? ' *' : ''}</td><td><TeamName game={game} id={q.teamId} /></td><td>{q.session && q.session < 3 ? `Q${q.session}` : ''}</td>
                  <td className="n">{lapTime(q.time)}</td><td className="n">{q.session && q.session < 3 ? '' : gap(q.gap)}</td><td className="n">{q.grid}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">* a mistake on a lap. Cars out in Q1 and Q2 show their best time there.</p>
        </div>
      </div>
      <details className="fold">
        <summary>Your cars in detail</summary>
        <div><PlayerBreakdown game={game} result={result} /></div>
      </details>
      <details className="fold">
        <summary>Key events ({events.length})</summary>
        <div>
          {events.length === 0 ? <p className="muted">A quiet race.</p> : (
            <ul className="plain">
              {events.map((e, i) => <li key={i}><span className="muted">{e.lap === 0 ? 'Pre-race' : `Lap ${e.lap}`}:</span> {e.text}</li>)}
            </ul>
          )}
        </div>
      </details>
    </div>
  )
}
