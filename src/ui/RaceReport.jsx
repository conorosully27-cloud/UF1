// The race in pictures, after it: who stood on the podium, the story in a few
// lines, and every car's place lap by lap.

import React, { useEffect, useRef, useState } from 'react'
import { PLAYER } from '../engine/core.js'
import { surname } from '../engine/util.js'
import Face from './Face.jsx'
import { carCode, driverColor, ordinal, teamColor } from './format.js'
import { logOf, placesByLap, raceStory } from './story.js'

function Podium({ game, result }) {
  const top = result.race.slice(0, 3).filter((r) => r.status === 'finished')
  if (top.length < 3) return null
  return (
    <ol className="podium" aria-label="Podium">
      {[top[1], top[0], top[2]].map((r) => {
        const d = game.drivers[r.id] ?? { id: r.id, name: r.id }
        return (
          <li key={r.id} className={`step step-${r.pos}${r.teamId === PLAYER ? ' me' : ''}`} style={{ '--dc': r.teamId === PLAYER ? driverColor(game, r.id) : teamColor(game, r.teamId) }}>
            <Face driver={d} color={teamColor(game, r.teamId)} mood={r.pos === 1 ? 1 : 0.8} size={r.pos === 1 ? 84 : 68} />
            <b>{surname(d.name)}</b>
            <span className="muted small">{r.pos === 1 ? game.teams[r.teamId]?.name : `+${r.gap.toFixed(1)} s`}</span>
            <span className="block">{r.pos}</span>
          </li>
        )
      })}
    </ol>
  )
}

const ROW = 15
const TOP = 8
const LEFT = 26
const RIGHT = 40
const UNDER = { sc: 'safety car', vsc: 'virtual safety car', red: 'red flag' }

// Every car's place, lap by lap. Yours stand out; the rest are grey until the
// pointer picks one out. Shaded laps ran behind a safety car.
function LapChart({ game, result, log }) {
  const box = useRef(null)
  const [W, setW] = useState(360)
  const [at, setAt] = useState(null) // { lap, id }
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  const laps = log.laps.length
  const places = placesByLap(log)
  const n = log.ids.length
  const H = TOP + n * ROW + 18
  const x = (l) => LEFT + (l * (W - LEFT - RIGHT)) / laps
  const y = (p) => TOP + (p - 0.5) * ROW
  const mine = new Set(result.race.filter((r) => r.teamId === PLAYER).map((r) => r.id))
  const slot = [...mine].sort((a, b) => game.teams[PLAYER].drivers.indexOf(a) - game.teams[PLAYER].drivers.indexOf(b))
  const color = (id) => driverColor(game, id, Math.max(0, slot.indexOf(id)))
  const name = (id) => game.drivers[id]?.name ?? id
  const path = (id) => places[id].map((p, l) => `${x(l).toFixed(1)},${y(p).toFixed(1)}`).join(' ')
  const pick = (e) => {
    const p = e.touches?.[0] ?? e
    const b = e.currentTarget.getBoundingClientRect()
    const lap = Math.max(0, Math.min(laps, Math.round((((p.clientX - b.left) / b.width) * W - LEFT) / ((W - LEFT - RIGHT) / laps))))
    const place = Math.ceil((((p.clientY - b.top) / b.height) * H - TOP) / ROW)
    const id = log.ids.find((k) => places[k][lap] === Math.max(1, Math.min(n, place)))
    setAt(id ? { lap, id } : null)
  }
  const bands = []
  log.laps.forEach((l, i) => { if (!UNDER[l.u]) return; const b = bands.at(-1); if (b && b.to === i && b.u === l.u) b.to = i + 1; else bands.push({ from: i, to: i + 1, u: l.u }) })
  const ends = log.ids.filter((id) => places[id].length === laps + 1)
  const line = (id, cls, stroke) => (
    <g key={id} className={cls} style={stroke ? { '--dc': stroke } : undefined}>
      <polyline points={path(id)} />
      {places[id].length <= laps && places[id].length > 0 && <text className="x" x={x(places[id].length - 1)} y={y(places[id].at(-1)) + 4} textAnchor="middle">×</text>}
    </g>
  )
  const lapStep = [5, 10, 20].find((s) => (W - LEFT - RIGHT) / (laps / s) > 34) ?? 20
  return (
    <div className="panel">
      <div className="kicker">Lap by lap</div>
      <div className="legend" style={{ margin: '6px 0' }}>
        {slot.map((id) => <span key={id} className="mine" style={{ '--c': color(id) }}>{name(id)}</span>)}
        <span style={{ '--c': 'var(--faint-line)' }}>The rest</span>
        {bands.length > 0 && <span className="band">Safety car, virtual or real</span>}
        <span className="none">× retired</span>
      </div>
      <div ref={box} style={{ position: 'relative' }}>
        <svg className="chart lapchart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Every car's place at the end of each lap" onMouseMove={pick} onTouchStart={pick} onTouchMove={pick} onMouseLeave={() => setAt(null)}>
          {bands.map((b) => <rect key={b.from} className="under" x={x(b.from)} width={x(b.to) - x(b.from)} y={TOP} height={n * ROW} />)}
          {[1, 5, 10, 15, 20].map((p) => <g key={p}><line className="grid" x1={LEFT} x2={W - RIGHT} y1={y(p)} y2={y(p)} /><text x={LEFT - 6} y={y(p) + 4} textAnchor="end">{p}</text></g>)}
          <text x={LEFT} y={H - 4}>Grid</text>
          {Array.from({ length: Math.floor(laps / lapStep) }, (_, i) => (i + 1) * lapStep).map((l) => <text key={l} x={x(l)} y={H - 4} textAnchor="middle">{l}</text>)}
          {log.ids.filter((id) => !mine.has(id) && id !== at?.id).map((id) => line(id, 'rest'))}
          {slot.filter((id) => places[id]).map((id) => line(id, 'own', color(id)))}
          {at && !mine.has(at.id) && line(at.id, 'on')}
          {at && <circle cx={x(at.lap)} cy={y(places[at.id][at.lap])} r="4.5" fill={mine.has(at.id) ? color(at.id) : 'var(--text)'} stroke="var(--panel)" strokeWidth="2" />}
          {ends.map((id) => <text key={id} className={mine.has(id) || id === at?.id ? 'strong' : ''} x={W - RIGHT + 7} y={y(places[id].at(-1)) + 4}>{carCode(name(id))}</text>)}
        </svg>
        {at && (
          <div className="tip" style={{ left: `${Math.max(22, Math.min(78, (x(at.lap) / W) * 100))}%`, top: y(places[at.id][at.lap]) - 4 }}>
            <b>{ordinal(places[at.id][at.lap])}</b> {name(at.id)} · {at.lap === 0 ? 'on the grid' : `lap ${at.lap}`}{at.lap > 0 && UNDER[log.laps[at.lap - 1].u] ? ` · ${UNDER[log.laps[at.lap - 1].u]}` : ''}
          </div>
        )}
      </div>
    </div>
  )
}

export default function RaceReport({ game, result }) {
  const { headline, lines } = raceStory(game, result)
  const log = logOf(game, result)
  return (
    <>
      <div className="report">
        <Podium game={game} result={result} />
        <div className="report-words">
          <h3>{headline}</h3>
          {lines.map((l) => <p key={l}>{l}</p>)}
        </div>
      </div>
      {log && <LapChart game={game} result={result} log={log} />}
    </>
  )
}
