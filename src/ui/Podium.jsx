import React, { useEffect, useRef, useState } from 'react'
import { PLAYER } from '../engine/core.js'
import { TRACK_BY_ID } from '../engine/data/tracks.js'
import { surname } from '../engine/util.js'
import Face from './Face.jsx'
import { faceTraits } from './faces.js'
import { driverColor, onColor, teamColor } from './format.js'
import { livery, rivalLook } from './livery.js'
import { hasWebGL } from './webgl.js'

// Who stood on the podium: a ceremony in 3D (podiumStage.js), loaded when it
// comes near the screen, with the names under it. Without 3D, three steps and faces.
export default function Podium({ game, result }) {
  const top = result.race.slice(0, 3).filter((r) => r.status === 'finished')
  const box = useRef(null)
  const [failed, setFailed] = useState(!hasWebGL())
  const full = top.length === 3
  const show = full && !failed
  const key = `${game.seed}|${result.season ?? game.season}|${result.round}|${result.trackId}`

  useEffect(() => {
    if (!show) return
    let stage = null
    let gone = false
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      near.disconnect()
      import('./podiumStage.js').then(({ startPodium }) => {
        if (gone) return
        stage = startPodium(box.current, {
          trackId: result.trackId, name: TRACK_BY_ID[result.trackId].name, wet: result.weather.race !== 'dry', stand: teamColor(game, top[0].teamId), signs: game.sponsors.deals.map((d) => d.name),
          top: top.map((r) => {
            const color = teamColor(game, r.teamId)
            const look = r.teamId === PLAYER ? livery(game.teams[PLAYER]) : rivalLook(r.teamId)
            return { color, accent: look.accent ?? (onColor(color) === '#fff' ? '#f4f5f7' : '#15171c'), style: look.pattern, face: faceTraits(game.drivers[r.id] ?? { id: r.id }), decals: { pods: game.teams[r.teamId]?.name ?? '', nose: String(r.pos), rear: '', front: '' } }
          }),
        })
      }).catch(() => { if (!gone) setFailed(true) })
    }, { rootMargin: '250px' })
    near.observe(box.current)
    return () => { gone = true; near.disconnect(); stage?.dispose() }
    // One race's podium never changes.
  }, [key, show]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!full) return null
  const places = [top[1], top[0], top[2]]
  const who = (r) => game.drivers[r.id] ?? { id: r.id, name: r.id }
  const tint = (r) => ({ '--dc': r.teamId === PLAYER ? driverColor(game, r.id) : teamColor(game, r.teamId) })
  const more = (r) => (r.pos === 1 ? game.teams[r.teamId]?.name : `+${r.gap.toFixed(1)} s`)
  if (show) return (
    <div className="podium3d">
      <div className="podium-view" ref={box} />
      <ol className="podium-names" aria-label="Podium">
        {places.map((r) => <li key={r.id} className={r.teamId === PLAYER ? 'me' : ''} style={tint(r)}><i>{r.pos}</i><span><b>{surname(who(r).name)}</b><small>{more(r)}</small></span></li>)}
      </ol>
    </div>
  )
  return (
    <ol className="podium" aria-label="Podium">
      {places.map((r) => (
        <li key={r.id} className={`step step-${r.pos}${r.teamId === PLAYER ? ' me' : ''}`} style={tint(r)}>
          <Face driver={who(r)} color={teamColor(game, r.teamId)} mood={r.pos === 1 ? 1 : 0.8} size={r.pos === 1 ? 84 : 68} />
          <b>{surname(who(r).name)}</b>
          <span className="muted small">{more(r)}</span>
          <span className="block">{r.pos}</span>
        </li>
      ))}
    </ol>
  )
}
