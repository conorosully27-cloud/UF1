// Small pieces used on every screen: line icons, a team's name with its colour.

import React, { createContext, useContext } from 'react'
import { teamColor } from './format.js'

// Drawn on a 24 by 24 grid, as lines in the colour of the text around them.
const ICONS = {
  race: <path d="M5 21V4h13l-2.6 4L18 12H5" />,
  car: <><path d="M4 15H2l1.5-4H9l1.3-3h3.2l2 3 5.5 1 1 3h-2.4M8.4 15h6.8" /><circle cx="6.2" cy="15.4" r="2.2" /><circle cx="17.4" cy="15.4" r="2.2" /></>,
  team: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.6 2.6-6 6-6s6 2.4 6 6M15.5 5.2a3 3 0 0 1 0 5.6M17 14.4c2.4.6 4 2.7 4 5.6" /></>,
  business: <path d="M3 20h18M6 20v-6M12 20V5M18 20V10" />,
  season: <path d="M7 4h10v5a5 5 0 0 1-10 0V4ZM7 5.5H4V7a3 3 0 0 0 3.3 3M17 5.5h3V7a3 3 0 0 1-3.3 3M12 14v5M8 20h8" />,
  menu: <><path d="M3 7h10M19 7h2M3 17h2M11 17h10" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></>,
  dry: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></>,
  damp: <path d="M12 4c3 3.8 5.5 6.7 5.5 10a5.5 5.5 0 0 1-11 0C6.5 10.7 9 7.8 12 4Z" />,
  wet: <path d="M7 14.5a4 4 0 0 1 .4-8A5 5 0 0 1 17 8a3.3 3.3 0 0 1 .5 6.5M8 18l-1 2.5M12.5 17l-1.3 3.5M17 18l-1 2.5" />,
}
export function Icon({ name, size = 18 }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
}

// Opens a driver's or a team's page (Profile.jsx) from wherever their name is
// shown: open({ driver: id }) or open({ team: id }). Null before a game starts.
export const ProfileContext = createContext(null)

// A name that opens a page, or plain text where there is none to open.
function Opens({ what, className = '', children }) {
  const open = useContext(ProfileContext)
  if (!open || !what) return <span className={className}>{children}</span>
  return <button type="button" className={`opens ${className}`} onClick={(e) => { e.stopPropagation(); open(what) }}>{children}</button>
}

// A team's name behind a bar in its colour.
export function TeamName({ game, id }) {
  return <Opens what={game.teams[id] && { team: id }} className="teamname"><i style={{ background: teamColor(game, id) }} />{game.teams[id]?.name ?? id}</Opens>
}

// A driver's name, with whatever is shown beside it. Drivers who have retired
// have no page.
export function DriverName({ game, id, className = '', children }) {
  return <Opens what={game.drivers[id] && { driver: id }} className={className}>{children ?? game.drivers[id]?.name ?? id}</Opens>
}

// How far along something is, with an optional mark to compare it with.
// Both are given from 0 to 1.
export function Meter({ value, mark, tone = '', label }) {
  const at = (x) => `${Math.max(0, Math.min(1, x)) * 100}%`
  return <span className={`meter ${tone}`} role="img" aria-label={label}><i style={{ width: at(value) }} />{mark != null && <b style={{ left: at(mark) }} />}</span>
}

// A level out of five.
export function Pips({ level, next = false }) {
  return <span className="pips" role="img" aria-label={`Level ${level} of 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= level ? 'on' : next && n === level + 1 ? 'soon' : ''} />)}</span>
}

const PROMISE = { done: ['✓ Done', 'ok'], on: ['On course', 'ok'], behind: ['Behind', 'late'], gone: ['Out of reach', 'no'] }

export function PromiseChip({ state }) {
  const [text, tone] = PROMISE[state]
  return <span className={`chip ${tone}`}>{text}</span>
}

// How a promise is going (outlook.js): a sponsor's target or one of the season's own.
export function PromiseLine({ p }) {
  const tone = PROMISE[p.state][1]
  return (
    <div className="promise">
      <Meter value={p.share} tone={tone} label={`${Math.round(p.share * 100)}% of the way`} />
      <PromiseChip state={p.state} />
      <span className="muted small">Now {p.now}{p.heading && p.state !== 'done' ? `, heading for ${p.heading}` : ''}</span>
    </div>
  )
}
