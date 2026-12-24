// The track on screen: the flat map or the 3D view (Track3D.jsx), with the
// buttons that choose between them, and a caption for the car being followed.

import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { PLAYER } from '../engine/game.js'
import { sceneCars, speedHere } from './circuit.js'
import { teamColor } from './format.js'
import { sound } from './sound.js'
import SoundButton from './SoundButton.jsx'
import { hasWebGL } from './webgl.js'
import { TowerFace } from './weekendParts.jsx'

const Track3D = lazy(() => import('./Track3D.jsx'))

const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const keep = (key, v) => { try { localStorage.setItem(key, v) } catch { /* no storage: just this page */ } }

// `views` lists the 3D views on offer as [key, label]; `start` is the first
// choice; what is picked is remembered under `store`. `children` is the flat map.
// `live` says the cars are moving, so they can be heard. `clip` is the part of a
// race being replayed (replay.js): the TV view follows its car.
export default function TrackView({ game, trackId, snap, wet = false, speed = 1, views, start, store, caption, children, tall, live = false, clip = null }) {
  const able = hasWebGL()
  const [pick, setPick] = useState(() => {
    const was = read(store)
    if (was === 'map' || views.some(([k]) => k === was)) return was
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'map' : start
  })
  const [focus, setFocus] = useState(null)
  const [tooSlow, setTooSlow] = useState(false)
  const view = clip && able && !tooSlow ? 'tv' : !able || tooSlow ? 'map' : pick === 'map' || views.some(([k]) => k === pick) ? pick : start
  const scene = view === 'map' ? null : sceneCars(game, trackId, snap)
  const seen = focus && scene ? scene.cars.find((c) => c.id === focus) : null
  const slow = useCallback(() => setTooSlow(true), [])
  const teams = Object.values(game.teams)
  // What the cars on screen sound like, moment by moment.
  const kmh = !seen || seen.out ? null : seen.pit ? 80 : seen.slow || snap.under ? 130 : speedHere(trackId, seen.f)
  const running = snap.order.length
  const line = snap.leaderD - Math.floor(snap.leaderD) // the crowd is loudest as the leader comes by the stands
  useEffect(() => {
    if (!live) { sound.hush(); return }
    sound.show({ kmh, near: view.startsWith('car') ? 1 : view === 'tv' ? 0.6 : 0, play: speed, wet, cars: running, crowd: running > 4 ? Math.max(0, 1 - Math.min(line, 1 - line) * 14) * 0.7 : 0 })
  })
  useEffect(() => () => sound.hush(), [])
  return (
    <div className={`tv${view === 'map' ? ' is-map' : ''}${tall ? ' is-tall' : ''}`}>
      {view === 'map' ? children : (
        <div className="tv-stage">
          <Suspense fallback={<div className="tv-wait">Setting up the cameras…</div>}>
            <Track3D trackId={trackId} scene={scene} wet={wet} speed={speed} view={view} clip={clip} teams={teams.map((t) => teamColor(game, t.id))} stand={teamColor(game, PLAYER)} onFocus={setFocus} onSlow={slow} />
          </Suspense>
          {seen && !seen.out && (
            <div className="tv-caption" style={{ '--dc': seen.mark ?? seen.color }}>
              <TowerFace game={game} id={seen.id} teamId={game.drivers[seen.id]?.teamId ?? PLAYER} />
              <b>{game.drivers[seen.id]?.name ?? seen.code}</b>
              {caption?.(seen)}
              {!seen.pit && !seen.slow && !snap.under && seen.f > 0.02 && <span className="kmh">{speedHere(trackId, seen.f)} <small>km/h</small></span>}
            </div>
          )}
        </div>
      )}
      <SoundButton />
      {able && !tooSlow && !clip && (
        <div className="seg tv-pick" role="group" aria-label="Camera">
          {[['map', 'Map'], ...views].map(([k, label]) => <button key={k} className={view === k ? 'on' : ''} aria-pressed={view === k} onClick={() => { setPick(k); keep(store, k) }}>{label}</button>)}
        </div>
      )}
      {tooSlow && <p className="muted small">The 3D view runs too slowly on this device, so this is the map.</p>}
    </div>
  )
}
