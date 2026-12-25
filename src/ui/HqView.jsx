import React, { useEffect, useRef, useState } from 'react'
import { PLAYER } from '../engine/core.js'
import { FACILITIES } from '../engine/org.js'
import { onColor, teamColor } from './format.js'
import { livery } from './livery.js'
import { hasWebGL } from './webgl.js'
import HqBuilding, { SHORT } from './HqBuilding.jsx'
import { Seg } from './weekendParts.jsx'

// The headquarters as a campus in 3D (hqStage.js), with a name and its level on
// each building; `onPick(id)` when one is pressed. Without 3D it is a drawing.
export default function HqView({ game, onPick }) {
  const box = useRef(null)
  const tags = useRef({})
  const [failed, setFailed] = useState(!hasWebGL())
  const [night, setNight] = useState(false)
  const team = game.teams[PLAYER]
  const color = teamColor(game, PLAYER)
  const look = livery(team)
  const fac = game.org.facilities
  const levels = Object.fromEntries(Object.keys(FACILITIES).map((id) => [id, { level: fac[id].level, building: !!fac[id].building }]))
  const key = JSON.stringify([levels, night, color, look, team.name])

  useEffect(() => {
    if (failed) return
    let stage = null
    let gone = false
    import('./hqStage.js').then(({ startHq }) => {
      if (gone) return
      stage = startHq(box.current, {
        levels, night, ink: onColor(color), name: team.name, color, accent: look.accent ?? onColor(color), staff: Object.values(game.org.staff).reduce((s, d) => s + d.heads, 0),
        car: { color, accent: look.accent, style: look.pattern, decals: { pods: '', nose: '', rear: '', front: '' } },
        tag: (id, x, y) => { const n = tags.current[id]; if (n) { n.style.left = `${(x * 100).toFixed(2)}%`; n.style.top = `${(y * 100).toFixed(2)}%`; n.style.opacity = 1 } },
      })
    }).catch(() => { if (!gone) setFailed(true) })
    return () => { gone = true; stage?.dispose() }
    // Rebuilt only when a building, the colours or the time of day change.
  }, [key, failed]) // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <HqBuilding game={game} />
  return (
    <div className="hq3d">
      <div className="hq-view" ref={box} />
      {Object.keys(levels).map((id) => {
        const f = fac[id]
        return (
          <button key={id} ref={(n) => { tags.current[id] = n }} className={`hq-tag${f.level ? '' : ' is-empty'}${f.building ? ' is-busy' : ''}`} onClick={() => onPick(id)} aria-label={`${FACILITIES[id].name}: ${f.level ? `level ${f.level}` : 'not built yet'}${f.building ? `, building level ${f.level + 1}` : ''}. Show its card`}>
            <b>{SHORT[id]}</b>
            <span>{f.building ? `Level ${f.level + 1} in ${f.building.roundsLeft}` : f.level ? <>{Array.from({ length: 5 }, (_, i) => <i key={i} className={i < f.level ? 'on' : ''} />)}</> : 'Empty plot'}</span>
          </button>
        )
      })}
      <div className="hq-time"><Seg value={night} options={[[false, 'Day'], [true, 'Night']]} onPick={setNight} /></div>
    </div>
  )
}
