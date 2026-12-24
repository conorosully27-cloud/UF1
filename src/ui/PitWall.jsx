import React, { useEffect, useRef, useState } from 'react'
import { PLAYER, currentTrack } from '../engine/game.js'
import { rivalTracker, trackOutlook } from '../engine/highlights.js'
import { TRACK_BY_ID } from '../engine/data/tracks.js'
import { teamColor, ordinal } from './format.js'
import TrackOutline from './TrackOutline.jsx'
import { PromiseChip, TeamName } from './parts.jsx'
import { overtakingText } from './Weekend.jsx'
import { LastTime } from './Paddock.jsx'
import { arrivals, dealOutlook, targetOutlook } from '../engine/outlook.js'
import { AREAS } from '../engine/development.js'

// Upgrades the factory should finish in time for this weekend.
function NewParts({ game }) {
  const due = arrivals(game)
  const parts = [...game.dev.builds, ...game.dev.queues.aero, ...game.dev.queues.mech].filter((p) => due[p.id] === 1).map((p) => AREAS[p.area].label)
  if (!parts.length) return null
  const names = [...new Set(parts)]
  return <p><b>New parts due this weekend:</b> {names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}.</p>
}

// What has been promised this season, to the owner and to the sponsors.
export function Promises({ game, setTab }) {
  const list = [
    ...(game.targets?.chosen ?? []).map((t, i) => ({ key: `t${i}`, name: t.name, mark: t.levels[t.level], who: 'Owner', tab: 'targets', p: targetOutlook(game, t) })),
    ...game.sponsors.deals.filter((d) => d.target).map((d) => ({ key: `d${d.id}`, name: d.target.label, who: d.name, tab: 'commercial', p: dealOutlook(game, d).promise })),
  ]
  if (!list.length) return null
  return (
    <div className="panel">
      <div className="kicker">Promises for this season</div>
      <ul className="promises">
        {list.map((x) => (
          <li key={x.key}>
            <button onClick={() => setTab(x.tab)}><span><small>{x.who}</small>{x.name}{x.mark && <>: <b>{x.mark}</b></>}</span><PromiseChip state={x.p.state} /></button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// The next race: the circuit, what it asks of the car and how yours stands there.
export function NextRace({ game, children }) {
  const track = currentTrack(game)
  const { here, best, teams } = trackOutlook(game)
  return (
    <section className="panel next">
      <div className="next-map"><TrackOutline id={track.id} lap title={`${track.name} circuit`} /></div>
      <div className="next-body">
        <p className="next-round">Round {game.round + 1} of {game.calendar.length}{track.country !== track.name && <> · {track.country}</>}</p>
        <h2 className={`next-name${track.name.length > 12 ? ' long' : ''}`}>{track.name}</h2>
        <dl className="facts">
          <div><dt>Your car here</dt><dd>{ordinal(here.rank)} <small>of {teams}</small></dd></div>
          <div><dt>Overtaking</dt><dd>{overtakingText(track)}</dd></div>
          <div><dt>Laps</dt><dd>{track.laps}</dd></div>
        </dl>
        <div className="asks" role="img" aria-label={`This ${track.type} track is ${Math.round(track.w.aero * 100)}% Aero, ${Math.round(track.w.chassis * 100)}% Chassis and ${Math.round(track.w.power * 100)}% Power`}>
          {[['aero', 'Aero'], ['chassis', 'Chassis'], ['power', 'Power']].map(([k, label]) => <span key={k} className={`ask-${k}`} style={{ flexGrow: track.w[k] }}><i />{label} {Math.round(track.w[k] * 100)}%</span>)}
        </div>
        <NewParts game={game} />
        <LastTime game={game} trackId={track.id} />
        {best && (
          <p className="muted">
            {best.rank < here.rank ? <>Your best chance still to come is <b>{best.name}</b>, where the car is {ordinal(best.rank)}.</>
              : best.rank === here.rank && best.gap < here.gap ? <>Of the races to come, the car gets closest to the next one up at <b>{best.name}</b>.</>
                : 'No race still to come suits the car better.'}
          </p>
        )}
        {children}
      </div>
    </section>
  )
}

// The season so far, round by round: best finish, or what is still to come.
export function CalendarStrip({ game }) {
  // On a phone the strip scrolls sideways: start it at the next race.
  const strip = useRef(null)
  useEffect(() => {
    const el = strip.current
    const next = el?.querySelector('.is-next')
    if (next) el.scrollLeft = next.offsetLeft - el.offsetLeft - 12
  }, [game.round])
  return (
    <ol className="calendar" ref={strip}>
      {game.calendar.map((id, i) => {
        const res = game.results.find((r) => r.round === i)
        const best = res ? Math.min(...res.race.filter((r) => r.teamId === PLAYER).map((r) => (r.status === 'dnf' ? 99 : r.pos))) : null
        const next = i === game.round && game.phase === 'season'
        return (
          <li key={id} className={next ? 'is-next' : res ? `is-run${best <= 10 ? ' is-points' : ''}` : ''} title={TRACK_BY_ID[id].name}>
            <TrackOutline id={id} size={24} title={TRACK_BY_ID[id].name} />
            <span>{TRACK_BY_ID[id].name}</span>
            <b>{res ? (best === 99 ? 'DNF' : `P${best}`) : next ? 'Next' : ''}</b>
          </li>
        )
      })}
    </ol>
  )
}

// The head-to-head with the team just ahead in last year's championship.
export function RivalCard({ game }) {
  const r = rivalTracker(game)
  if (!r) return null
  const n = r.n
  const side = (label, mine, theirs) => (
    <>
      <span className="l big">{mine}</span><span className="muted">{label}</span><span className="big">{theirs}</span>
    </>
  )
  return (
    <div className="panel">
      <div className="kicker">Your rival this season</div>
      <h2 style={{ margin: '4px 0 10px' }}><TeamName game={game} id={r.rival} /></h2>
      {n === 0 ? <p className="muted">They finished just ahead of you last year. Beat them this season.</p> : (
        <div className="h2h">
          <span className="l muted">{game.teams[PLAYER].name}</span><span /><span className="muted">{r.name}</span>
          {side('races', r.races, n - r.races)}
          {side('qualifying', r.quali, n - r.quali)}
          {side('points', r.points, r.rivalPoints)}
        </div>
      )}
      <p className="muted" style={{ marginTop: 8 }}>Races and qualifying count the better of your two cars against theirs. Beat them in the championship to finish {ordinal(r.prizeGain)} or higher.</p>
    </div>
  )
}

// The car's gap to the fastest car, round by round: are we catching up?
export function GapChart({ game }) {
  const [hover, setHover] = useState(null)
  const h = (game.paceHistory ?? []).slice(-32)
  if (h.length < 2) {
    return (
      <div className="panel">
        <div className="kicker">Gap to the fastest car</div>
        <p className="muted">The chart fills in as the season goes. Every upgrade you fit should pull the line up.</p>
      </div>
    )
  }
  const W = 360; const H = 150; const L = 34; const R = 10; const T = 10; const B = 22
  const vals = h.flatMap((x) => [x.gap, x.rivalGap]).filter((v) => v != null)
  const max = Math.max(0.5, Math.ceil(Math.max(...vals) * 2) / 2)
  const x = (i) => L + (i * (W - L - R)) / (h.length - 1)
  const y = (v) => T + (v / max) * (H - T - B)
  const line = (key) => h.map((p, i) => (p[key] == null ? null : `${x(i)},${y(p[key])}`)).filter(Boolean).join(' ')
  const ticks = []
  for (let v = 0; v <= max + 1e-9; v += max > 2 ? 1 : 0.5) ticks.push(v)
  const rival = game.lastStandings[game.lastStandings.indexOf(PLAYER) - 1]
  const me = 'var(--mark)'
  const them = rival ? teamColor(game, rival) : 'var(--muted)'
  const seasons = h.map((p, i) => (i > 0 && p.season !== h[i - 1].season ? i : null)).filter((i) => i !== null)
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    setHover(Math.max(0, Math.min(h.length - 1, Math.round(((px - L) / (W - L - R)) * (h.length - 1)))))
  }
  const hp = hover != null ? h[hover] : null
  return (
    <div className="panel">
      <div className="kicker">Gap to the fastest car</div>
      <div className="legend" style={{ margin: '6px 0' }}>
        <span style={{ '--c': me }}>{game.teams[PLAYER].name}</span>
        {rival && <span style={{ '--c': them }}>Team ahead last year ({game.teams[rival].name})</span>}
      </div>
      <div style={{ position: 'relative' }}>
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseMove={pick} onMouseLeave={() => setHover(null)} onTouchStart={(e) => pick(e.touches[0] ? { currentTarget: e.currentTarget, clientX: e.touches[0].clientX } : e)} role="img" aria-label="Seconds a lap behind the fastest car, round by round">
          {ticks.map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 6} y={y(v) + 4} textAnchor="end">{v.toFixed(1)}</text></g>)}
          {seasons.map((i) => <g key={i}><line x1={x(i) - 0.5} x2={x(i) - 0.5} y1={T} y2={H - B} stroke="var(--line)" strokeDasharray="3 3" /><text x={x(i) + 3} y={H - 6}>S{h[i].season}</text></g>)}
          <text x={L} y={H - 6}>S{h[0].season} R{h[0].round}</text>
          {rival && <polyline points={line('rivalGap')} fill="none" stroke={them} strokeWidth="2" strokeLinejoin="round" opacity="0.8" />}
          <polyline points={line('gap')} fill="none" stroke={me} strokeWidth="2" strokeLinejoin="round" />
          <circle cx={x(h.length - 1)} cy={y(h[h.length - 1].gap)} r="4" fill={me} stroke="var(--panel)" strokeWidth="2" />
          {hp && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--muted)" strokeWidth="1" />}
          {hp && <circle cx={x(hover)} cy={y(hp.gap)} r="4" fill={me} stroke="var(--panel)" strokeWidth="2" />}
          {hp && hp.rivalGap != null && <circle cx={x(hover)} cy={y(hp.rivalGap)} r="4" fill={them} stroke="var(--panel)" strokeWidth="2" />}
        </svg>
        {hp && (
          <div className="tip" style={{ left: `${(x(hover) / W) * 100}%`, top: 0 }}>
            Season {hp.season}, round {hp.round}: <b>{hp.gap.toFixed(2)} s</b>{hp.rivalGap != null ? ` · rival ${hp.rivalGap.toFixed(2)} s` : ''}
          </div>
        )}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>Seconds a lap behind the fastest car on an average track. Lower is better.</p>
    </div>
  )
}
