import React from 'react'
import { todo } from '../engine/advice.js'

// What needs attention away from the track, each with a way to the right screen.
export default function Todo({ game, setTab }) {
  const items = todo(game)
  if (!items.length) return null
  return (
    <div className="panel">
      <div className="kicker">Worth a look</div>
      <ul className="todo">
        {items.map((x) => (
          <li key={x.id} className={`is-${x.level}`}><span>{x.text}</span><button onClick={() => setTab(x.tab)}>{x.action}</button></li>
        ))}
      </ul>
    </div>
  )
}
