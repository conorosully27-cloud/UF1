import React, { useEffect, useRef, useState } from 'react'
import { MAP_BOX } from './data/trackMaps.js'
import { getOutline, placer } from './circuit.js'
import { teamColor, driverColor, carCode } from './format.js'
import { speedPieces, speedColor, SPEED_RANGE } from './speedProfile.js'

// The race is simulated lap by lap. Through each lap every car moves at its
// own average pace for that lap in time, and is drawn where that share of
// its lap puts it on the circuit's speed profile (speedProfile.js): quick on
// the straights, slow in the corners. The playback shows
// the gaps opening and closing, the order changing and the field bunching up
// behind a safety car, on the real outline of the circuit.

export const LAP_SECONDS = 5 // seconds of playback per lap at 1x

// The track coloured by speed: a faint tint always, in full when asked for.
// Drawn once per circuit and mode, not on every frame of the playback.
const SpeedLayer = React.memo(function SpeedLayer({ trackId, full }) {
  return <g className={`tm-speed${full ? ' full' : ''}`}>{speedPieces(trackId).map((x, i) => <path key={i} d={x.d} stroke={x.color} />)}</g>
})

const SPEED_KEY = 'uf1-map-speed'
function useSpeedView() {
  const [full, setFull] = useState(() => { try { return localStorage.getItem(SPEED_KEY) === '1' } catch { return false } })
  const toggle = () => setFull((v) => { try { localStorage.setItem(SPEED_KEY, v ? '0' : '1') } catch { /* no storage: just this page */ } return !v })
  return [full, toggle]
}

export function TrackMap({ game, st, snap }) {
  const outline = getOutline(st.track.id)
  const [full, toggleSpeed] = useSpeedView()
  if (!outline) return null
  const where = placer(st.track.id, snap)
  const place = (r) => (r.pit ? outline.lanePoint(r.laneF) : outline.at(where(r.d)))
  const dots = snap.order.slice().reverse()
  // Cars on the lower level of a crossing are drawn first, so the bridge hides them.
  const hidden = (r) => !r.pit && outline.underBridge(where(r.d))
  const scD = snap.under === 'sc' ? where(snap.leaderD) + 0.025 : null
  const rival = (r) => { const [x, y] = place(r); return <circle key={r.c.id} cx={x} cy={y} r={r.pit ? 3.4 : 4.2} fill={teamColor(game, r.c.e.teamId)} opacity={r.slow ? 0.35 : 1} className="tm-car" /> }
  const mine = (r) => {
    const [x, y] = place(r)
    const col = driverColor(game, r.c.id, r.c.e.slot)
    return (
      <g key={r.c.id} opacity={hidden(r) ? 0.35 : 1}>
        <circle cx={x} cy={y} r={7} fill={col} className="tm-mine" />
        <text x={x} y={r.c.e.slot === 1 ? y + 19 : y - 11} textAnchor="middle" className="tm-label" style={{ fill: col }}>{carCode(r.c.e.name)}{r.pit ? ' PIT' : ''}</text>
      </g>
    )
  }
  return (
    <div className="tm-wrap">
    <svg className="trackmap" viewBox={`0 0 ${MAP_BOX.w} ${MAP_BOX.h}`} role="img" aria-label={`${st.track.name}: where every car is on the track`}>
      <path d={outline.lane} className="tm-lane" />
      <text x={outline.laneLabel[0]} y={outline.laneLabel[1]} className="tm-lanetext" textAnchor="middle" dy="3">PIT</text>
      <path d={outline.d} className="tm-track" />
      <SpeedLayer trackId={st.track.id} full={full} />
      {!full && <path d={outline.d} className="tm-line" />}
      <line x1={outline.start[0]} y1={outline.start[1]} x2={outline.start[2]} y2={outline.start[3]} className="tm-start" />
      {snap.gone.map((r) => { const [x, y] = outline.at(where(r.d)); return <text key={r.c.id} x={x} y={y + 4} className="tm-out" textAnchor="middle">✕</text> })}
      {dots.filter((r) => hidden(r) && !r.c.e.isPlayer).map(rival)}
      {outline.bridge && <g><path d={outline.bridge.d} className="tm-deck-gap" /><path d={outline.bridge.d} className="tm-deck-edge" /><path d={outline.bridge.d} className="tm-deck" /><path d={outline.bridge.d} className="tm-line" /></g>}
      {scD !== null && (() => { const [x, y] = outline.at(scD); return <g><rect x={x - 11} y={y - 7} width="22" height="14" rx="3" className="tm-sc" /><text x={x} y={y + 4} textAnchor="middle" className="tm-sctext">SC</text></g> })()}
      {dots.filter((r) => !hidden(r) && !r.c.e.isPlayer).map(rival)}
      {dots.filter((r) => r.c.e.isPlayer).map(mine)}
      {!snap.laps && snap.order[0] && !snap.order[0].c.e.isPlayer && (() => { const [x, y] = place(snap.order[0]); return <text x={x} y={y - 9} textAnchor="middle" className="tm-lead">P1</text> })()}
    </svg>
    <button className={`tm-toggle${full ? ' on' : ''}`} aria-pressed={full} onClick={toggleSpeed} title="Colour the track by speed">Speed</button>
    {full && (
      <div className="tm-legend" aria-hidden="true">
        <span>{SPEED_RANGE[0]} km/h</span>
        <span className="tm-ramp" style={{ background: `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((x) => speedColor(SPEED_RANGE[0] + x * (SPEED_RANGE[1] - SPEED_RANGE[0]))).join(', ')})` }} />
        <span>{SPEED_RANGE[1]}</span>
      </div>
    )}
    </div>
  )
}

// Playback of the race. `view.lap` is the lap being shown and `view.p` how
// far through it; once it catches up with the race the screen shows the race
// as it stands. While playing, the next lap is simulated as soon as the
// playback catches up, unless the pit wall has a call waiting.
export function usePlayback(game, act, step, hold = false) {
  const w = game.weekend
  const st = w.state
  const [view, setView] = useState({ lap: st.lap, p: 0 })
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const lapRef = useRef(st.lap)
  const speedRef = useRef(speed)
  const framesRef = useRef(w.frames)
  lapRef.current = st.lap
  speedRef.current = speed
  framesRef.current = w.frames
  const requested = useRef(-1)
  // While a moment such as the start lights is on screen, the clock waits.
  const holdRef = useRef(hold)
  holdRef.current = hold
  const open = w.calls.some((c) => !(c.id in w.answered))
  const lap = Math.min(view.lap, st.lap)
  const caughtUp = lap >= st.lap

  useEffect(() => {
    if (view.lap > st.lap) setView({ lap: st.lap, p: 0 })
  }, [st.lap, view.lap])

  // The animation clock.
  useEffect(() => {
    if (!playing) return undefined
    let raf
    let last = performance.now()
    const tick = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (holdRef.current) { raf = requestAnimationFrame(tick); return }
      setView((v) => {
        if (v.lap >= lapRef.current) return v
        const f = framesRef.current?.find((x) => x.lap === v.lap)
        if (!f) return { lap: lapRef.current, p: 0 }
        // The opening lap plays at half speed: there is the most to see.
        const p = v.p + (dt * speedRef.current) / (v.lap === 0 ? 2 * LAP_SECONDS : LAP_SECONDS)
        return p >= 1 ? { lap: v.lap + 1, p: 0 } : { lap: v.lap, p }
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, st])

  // Caught up and playing: run the next lap, or stop at the flag.
  useEffect(() => {
    if (!playing || !caughtUp) return
    if (w.phase !== 'race') { setPlaying(false); return }
    if (open || requested.current === st.lap) return
    requested.current = st.lap
    act(step)
  }, [playing, caughtUp, open, st.lap, w.phase, act, step])

  const frame = caughtUp ? null : w.frames?.find((x) => x.lap === lap)
  return {
    playing, setPlaying, speed, setSpeed, caughtUp, frame, p: view.p,
    // Jump to the race as it stands: after a skip or a hand-over.
    jump: () => setView({ lap: Number.MAX_SAFE_INTEGER, p: 0 }),
  }
}
