// After a qualifying session: ride with one of your cars on its best lap,
// against the car that set the pace (or the next one, if that was yours).
// The clock and the gap at the line are the real ones; the gap is spread
// evenly round the lap.

import React, { useState } from 'react'
import { PLAYER } from '../engine/game.js'
import { surname } from '../engine/util.js'
import TrackView from './TrackView.jsx'
import { TrackMap } from './RaceMap.jsx'
import { lapSnapshot } from './circuit.js'
import { useRun } from './laps.js'
import { carCode, lapTime } from './format.js'

const PLAY = 22 // seconds a lap takes to watch

export function RideAlong({ game, st, ses }) {
  const [ride, setRide] = useState(null) // { id, n }
  const mine = ses.rows.filter((r) => r.time !== null && st.cars[r.idx].e.teamId === PLAYER)
  const row = ride && mine.find((r) => r.id === ride.id)
  const t = useRun(row ? `${ses.s}-${ride.id}-${ride.n}` : null, PLAY * 1.12)
  if (!mine.length || ses.rows.filter((r) => r.time !== null).length < 2) return null
  const base = st.track.baseLap
  const other = row && (ses.rows[0] === row ? ses.rows[1] : ses.rows[0])
  const time = row && base + row.time
  const rival = row && base + other.time
  const now = row && ((t ?? 0) / PLAY) * Math.max(time, rival)
  const done = row && now >= time
  const gap = row && (time - rival) * Math.min(1, now / time)
  const slots = ses.slots ?? ['dry', 'dry']
  return (
    <section className="panel mappanel">
      <div className="ride-head">
        <h3>Ride along with the best lap</h3>
        <div className="actions">
          {mine.map((r) => <button key={r.id} className={ride?.id === r.id ? 'on' : ''} onClick={() => setRide((x) => ({ id: r.id, n: (x?.n ?? 0) + 1 }))}>▶ {surname(st.cars[r.idx].e.name)} {lapTime(base + r.time)}</button>)}
        </div>
      </div>
      {row && (() => {
        const snap = lapSnapshot([{ c: st.cars[row.idx], time }, { c: st.cars[other.idx], time: rival, ghost: true }], now)
        const slot = st.cars[row.idx].e.slot
        const wet = slots[row.laps.find((l) => l.time === row.time)?.run ?? 1] !== 'dry'
        return (
          <div className="ride">
            <TrackView key={slot} game={game} trackId={st.track.id} snap={snap} wet={wet} speed={0.4} live={t !== null && !done} store={`uf1-view-ride${slot}`} start={`car${slot}`} views={[['circuit', 'Circuit'], [`car${slot}`, 'On board']]}>
              <TrackMap game={game} st={st} snap={snap} />
            </TrackView>
            <div className="ride-clock">
              <b>{lapTime(done ? time : now)}</b>
              <span className={gap <= 0 ? 'good' : 'warn'}>{gap <= 0 ? '−' : '+'}{Math.abs(gap).toFixed(3)} {gap <= 0 ? 'ahead of' : 'to'} {carCode(st.cars[other.idx].e.name)}{done ? ` · P${row.pos}` : ''}</span>
            </div>
          </div>
        )
      })()}
    </section>
  )
}
