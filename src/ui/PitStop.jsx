// A pit stop you do yourself (VISUALS.md, V12), loaded only when it is opened:
// brake on the marks, four wheels, away on the green light. It changes nothing
// in the game; the best time is kept in this browser.

import React, { useEffect, useRef, useState } from 'react'
import { PLAYER } from '../engine/core.js'
import { playerOps } from '../engine/org.js'
import { SPONSOR_NAMES } from '../engine/sponsors.js'
import { onColor, teamColor } from './format.js'
import { livery } from './livery.js'
import { PIT_MEDALS, crewTime, newStop, pitMedal, press, stepStop } from './pit.js'
import { startPit } from './pitStage.js'
import { bestStop, keepStop } from './drives.js'
import { sound } from './sound.js'
import { Medal, MEDAL_NAMES } from './Medal.jsx'
import { TRACK_BY_ID } from '../engine/data/tracks.js'
import { SCENERY } from './data/scenery.js'

const KEYS = { KeyQ: 0, KeyW: 1, KeyA: 2, KeyS: 3, Numpad4: 0, Numpad5: 1, Numpad1: 2, Numpad2: 3 }
const LETTERS = ['Q', 'W', 'A', 'S']
const CORNER_NAMES = ['Rear left', 'Front left', 'Rear right', 'Front right']
const TICK = 1 / 240

export default function PitStop({ game, onClose }) {
  const [mode, setMode] = useState('menu') // menu, on, over
  const [stage, setStage] = useState('in') // in, wheels, go: which help to show
  const [note, setNote] = useState(null)
  const [result, setResult] = useState(null)
  const [best, setBest] = useState(bestStop)
  const box = useRef(null)
  const root = useRef(null)
  const clock = useRef(null)
  const tags = useRef([])
  const scene = useRef(null)
  const stop = useRef(null)
  const now = useRef({})
  const crew = crewTime(playerOps(game.org).pit)
  const color = teamColor(game, PLAYER)
  now.current.mode = mode

  const say = (text, tone = '') => setNote({ text, tone, at: Date.now() + Math.random() })
  const start = () => {
    stop.current = newStop()
    scene.current?.again()
    setResult(null)
    setNote(null)
    setStage('in')
    setMode('on')
    root.current?.focus()
  }
  const told = (what) => {
    const s = stop.current
    if (what === 'braking') sound.cue('radio')
    else if (what === 'perfect') { say('On the marks!', 'up'); setStage('wheels'); sound.cue('pit') } else if (what === 'stopped') { say(`${Math.abs(s.off).toFixed(1)} m ${s.off < 0 ? 'short' : 'long'}`, 'down'); setStage('wheels'); scene.current?.jolt() } else if (what === 'wheel') { sound.cue('gun'); if (s.next === 4) setStage('go') } else if (what === 'wrong') { say('Wrong wheel', 'down'); sound.cue('bad'); scene.current?.jolt() } else if (what === 'green') sound.cue('drop')
    else if (what === 'early') { say('Not yet!', 'down'); sound.cue('bad'); scene.current?.jolt() } else if (what === 'gone') {
      const medal = pitMedal(s.time)
      const was = bestStop()
      setResult({ time: s.time, medal, was, lost: s.lost, off: s.off })
      setBest(keepStop(s.time))
      if (medal) scene.current?.cheer(medal === 'gold')
      setNote(null)
      setTimeout(() => setMode((m) => (m === 'on' ? 'over' : m)), 1100)
      sound.cue(medal === 'gold' ? 'win' : medal ? 'good' : 'radio')
    }
  }
  const act = (what) => { if (now.current.mode === 'on' && stop.current) told(press(stop.current, what)) }
  const live = useRef({})
  live.current = { act, told, start }

  useEffect(() => {
    const down = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey) return
      const m = now.current.mode
      if (e.key === 'Escape') { onClose(); return }
      if (m === 'on' && e.code in KEYS) { e.preventDefault(); live.current.act(KEYS[e.code]) } else if (m === 'on' && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); live.current.act(stop.current?.phase === 'in' ? 'brake' : 'go') } else if (e.code === 'KeyR' && m !== 'menu') live.current.start()
    }
    window.addEventListener('keydown', down)
    document.documentElement.classList.add('big-screen')
    root.current?.focus()
    return () => { window.removeEventListener('keydown', down); document.documentElement.classList.remove('big-screen'); sound.hush() }
  }, [onClose])

  useEffect(() => {
    const l = livery(game.teams[PLAYER])
    const signs = [...game.sponsors.deals.map((d) => d.name), ...SPONSOR_NAMES].filter((x, i, all) => x && all.indexOf(x) === i)
    const next = game.calendar[Math.min(game.round, game.calendar.length - 1)]
    let rest = 0
    const s = startPit(box.current, {
      color, accent: l.accent ?? onColor(color), ink: onColor(color), name: game.teams[PLAYER].name, signs, others: Object.values(game.teams).filter((t) => t.id !== PLAYER).map((t) => teamColor(game, t.id)), night: !!SCENERY[next]?.night,
      look: { style: l.pattern, decals: { pods: signs[0] ?? '', rear: signs[1] ?? '', nose: '', front: '' } },
      live: () => (now.current.mode === 'menu' ? null : stop.current),
      tag: (i, x, y, on) => { const n = tags.current[i]; if (!n) return; n.style.left = `${(x * 100).toFixed(2)}%`; n.style.top = `${(y * 100).toFixed(2)}%`; n.classList.toggle('on', on); n.classList.toggle('done', stop.current?.done[i] != null) },
      tick: (dt) => {
        const p = stop.current
        if (now.current.mode === 'menu' || !p) return
        rest += dt
        while (rest >= TICK) { const what = stepStop(p, TICK); if (what) live.current.told(what); rest -= TICK }
        if (clock.current) { const text = (p.time ?? p.clock).toFixed(2); if (clock.current.textContent !== text) clock.current.textContent = text; clock.current.parentNode.classList.toggle('green', p.phase === 'out' || p.clock >= p.light) }
        sound.show(p.phase === 'wheels' ? { kmh: 60, near: 0.35, play: 0.5, crowd: 0.2 } : { kmh: Math.max(50, p.v * 6), near: p.phase === 'in' ? 0.7 : Math.max(0, 1 - p.x / 90), play: 0.5, crowd: 0.2, skid: p.phase === 'in' && p.braking && p.v > 1 ? 0.5 : p.phase === 'out' && p.v < 14 ? 0.7 : 0 })
      },
    })
    scene.current = s
    return () => { scene.current = null; s.dispose() }
    // The game does not change while this is open.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const track = TRACK_BY_ID[game.calendar[Math.min(game.round, game.calendar.length - 1)]]
  const help = { in: ['Brake', 'on the yellow line', 'brake'], wheels: ['', 'Press the wheel that lights up', null], go: ['Go!', 'when the light is green', 'go'] }[stage]
  const nextMedal = result && PIT_MEDALS.toReversed().find(([, k]) => k < result.time)
  return (
    <div className={`drive pit is-${mode}`} role="dialog" aria-modal="true" aria-label="Pit stop" ref={root} tabIndex={-1} style={{ '--accent': color, '--on-accent': onColor(color) }}>
      <div className="dr-view" ref={box} />
      {mode === 'on' && (
        <>
          <div className="pit-clock"><b ref={clock}>0.00</b></div>
          {stage !== 'in' && CORNER_NAMES.map((n, i) => <button key={n} className="pit-tag" ref={(x) => { tags.current[i] = x }} onPointerDown={(e) => { e.preventDefault(); act(i) }} aria-label={n}>{LETTERS[i]}</button>)}
          {note && <div className={`dr-note ${note.tone}`} key={note.at}>{note.text}</div>}
          <div className="pit-help">
            {help[2] ? <button className="primary" onPointerDown={(e) => { e.preventDefault(); act(help[2]) }}>{help[0]}</button> : null}
            <span>{help[1]}{help[2] && <> <kbd>Space</kbd></>}</span>
          </div>
        </>
      )}
      {mode === 'menu' && (
        <div className="dr-menu">
          <div className="dr-head"><div><h2>Pit stop</h2><p>You are the crew. It changes nothing in the game.</p></div><button className="ghost" onClick={onClose}>Back to the team</button></div>
          <div className="dr-setup pit-setup">
            <ol className="pit-steps">
              <li><b>Brake</b> as the nose reaches the yellow line. <kbd>Space</kbd></li>
              <li><b>Four wheels.</b> Press or tap each one as it lights up. {LETTERS.map((l) => <kbd key={l}>{l}</kbd>)}</li>
              <li><b>Go</b> the moment the light is green. <kbd>Space</kbd></li>
            </ol>
            <ul className="dr-aims">{PIT_MEDALS.map(([m, t]) => <li key={m}><Medal kind={m} />{t.toFixed(1)} s</li>)}<li className="yours">{best ? <>Your best <b>{best.toFixed(2)} s</b></> : 'No stop yet'}</li></ul>
            <button className="primary dr-go" onClick={start}>Box, box!</button>
            <p className="dr-keys">Your own crew takes about {crew.toFixed(1)} s on race day. Next stop: {track.name}.</p>
          </div>
        </div>
      )}
      {mode === 'over' && result && (
        <div className="dr-card">
          {result.medal && <Medal kind={result.medal} size={64} />}
          <h2>{result.medal ? `${MEDAL_NAMES[result.medal]}!` : 'Slow stop'}</h2>
          <p className="dr-big">{result.time.toFixed(2)} <small>seconds</small></p>
          <p>{result.time < crew ? `Quicker than your own crew, who take about ${crew.toFixed(1)} s.` : `Your own crew takes about ${crew.toFixed(1)} s.`}{result.lost > 0.02 && ` Mistakes cost ${result.lost.toFixed(2)} s.`}{nextMedal && ` ${(result.time - nextMedal[1]).toFixed(2)} s to find for ${MEDAL_NAMES[nextMedal[0]].toLowerCase()}.`}{result.was && result.time < result.was ? ' Your best yet.' : ''}</p>
          <div className="dr-btns"><button className="primary" onClick={start}>Go again</button><button onClick={onClose}>Back to the team</button></div>
        </div>
      )}
    </div>
  )
}
