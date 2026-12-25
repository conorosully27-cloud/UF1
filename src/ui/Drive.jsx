// Drive a lap yourself (VISUALS.md, V11), loaded only when it is opened: any
// circuit, in your own car, alone against the clock or from the back of a small
// field. It changes nothing in the game; best laps are kept in this browser.

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { PLAYER } from '../engine/game.js'
import { TRACK_BY_ID } from '../engine/data/tracks.js'
import { SPONSOR_NAMES } from '../engine/sponsors.js'
import { TRACK_MAPS } from './data/trackMaps.js'
import { LEVELS, MEDALS, goodLap, lapText, medalFor } from './drive.js'
import { driveKey, keepLap, keepRace, readDrives } from './drives.js'
import { startDrive } from './driveStage.js'
import { download } from './download.js'
import { carCode, onColor, ordinal, teamColor } from './format.js'
import { livery, rivalLook } from './livery.js'
import { Medal, MEDAL_NAMES } from './Medal.jsx'
import { Seg } from './weekendParts.jsx'
import { sound } from './sound.js'
import TrackOutline from './TrackOutline.jsx'
import { trackLine } from './trackLine.js'

const CAMS = ['chase', 'board', 'nose']
const RIVALS = 11
const KEYS = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'gas', w: 'gas', ArrowDown: 'brake', s: 'brake', ' ': 'boost', Shift: 'boost' }
const gearOf = (v) => (v < 1 ? 'N' : Math.min(8, 1 + Math.floor((v / 95) ** 0.8 * 8)))

// The circuit from above with a dot for each car, moved without redrawing the page.
function MiniMap({ trackId, dots }) {
  const line = trackLine(trackId)
  const d = `M${Array.from({ length: 180 }, (_, k) => { const p = line.place(k / 180); return `${p.x.toFixed(1)},${p.z.toFixed(1)}` }).join('L')}Z`
  const [x0, x1, z0, z1] = [Math.min(...line.X), Math.max(...line.X), Math.min(...line.Z), Math.max(...line.Z)]
  return (
    <svg className="dr-map" viewBox={`${x0 - 14} ${z0 - 14} ${x1 - x0 + 28} ${z1 - z0 + 28}`} aria-hidden="true">
      <path d={d} className="m-road" /><path d={d} className="m-line" />
      {Array.from({ length: RIVALS }, (_, i) => <circle key={i} r="7" className="m-dot" ref={(c) => { dots.current[i + 1] = c }} />)}
      <circle r="10" className="m-me" ref={(c) => { dots.current[0] = c }} />
    </svg>
  )
}

export default function Drive({ game, trackId: first, onClose, onPit }) {
  const [trackId, setTrack] = useState(first)
  const [wet, setWet] = useState(false)
  const [level, setLevel] = useState(() => { try { const l = localStorage.getItem('uf1-drive-level'); return LEVELS[l] ? l : 'easy' } catch { return 'easy' } })
  const [kind, setKind] = useState('lap')
  const [mode, setMode] = useState('menu') // menu, on, paused, over, replay
  const [lit, setLit] = useState(null) // the start lights: 0 to 5, null once they are out
  const [result, setResult] = useState(null)
  const [drives, setDrives] = useState(readDrives)
  const [note, setNote] = useState(null)
  const touch = useMemo(() => window.matchMedia?.('(pointer: coarse)').matches, [])
  const box = useRef(null)
  const root = useRef(null)
  const stage = useRef(null)
  const held = useRef(new Set())
  const hud = useRef({})
  const dots = useRef([])
  const now = useRef({})
  const key = driveKey(trackId, wet)
  const best = drives[key]
  const good = goodLap(trackId, wet).time
  now.current = { mode, level, kind, key, cam: now.current.cam ?? 'chase', touch }

  const seat = Object.values(game.drivers).find((d) => d.teamId === PLAYER && d.seat === 'race') ?? game.drivers[game.teams[PLAYER].drivers[0]]
  const say = (text, tone = '') => setNote({ text, tone, at: Date.now() + Math.random() })
  const start = () => {
    held.current.clear()
    setResult(null)
    setNote(null)
    setMode('on')
    if (kind === 'race') stage.current.race(level)
    else stage.current.lap(level, readDrives()[key]?.trail)
    root.current?.focus()
  }
  const toMenu = () => { stage.current?.menu(); setMode('menu'); setResult(null); setLit(null); setNote(null); sound.hush() }
  const pause = (on) => { stage.current?.pause(on); setMode(on ? 'paused' : 'on'); held.current.clear(); if (on) sound.hush() }
  const replay = (on) => { stage.current?.replay(on); setMode(on ? 'replay' : 'over'); if (!on) sound.hush() }
  const nextCam = () => { now.current.cam = CAMS[(CAMS.indexOf(now.current.cam) + 1) % CAMS.length]; stage.current?.camera(now.current.cam) }
  const photo = () => stage.current?.photo((b) => download(b, `uf1-${trackId}-drive.png`))
  const acts = useRef({})
  acts.current = { start, toMenu, pause, nextCam, photo, replay }

  // ---- The hands ----

  useEffect(() => {
    const down = (e) => {
      const { mode: m } = now.current
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (m === 'on' && KEYS[k]) { held.current.add(KEYS[k]); e.preventDefault(); return }
      if (e.repeat || e.metaKey || e.ctrlKey) return
      if (k === 'Escape') { if (m === 'on') acts.current.pause(true); else if (m === 'paused') acts.current.pause(false); else if (m === 'replay') acts.current.replay(false); else if (m === 'over') acts.current.toMenu(); else onClose() } else if (m === 'on' && k === 'c') acts.current.nextCam()
      else if ((m === 'on' || m === 'replay') && k === 'p') acts.current.photo()
      else if ((m === 'on' || m === 'over') && k === 'r') acts.current.start()
    }
    const up = (e) => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (KEYS[k]) held.current.delete(KEYS[k]) }
    const away = () => { if (now.current.mode === 'on') acts.current.pause(true) }
    const hidden = () => { if (document.hidden) away() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', away)
    document.addEventListener('visibilitychange', hidden)
    document.documentElement.classList.add('big-screen')
    root.current?.focus()
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', away)
      document.removeEventListener('visibilitychange', hidden)
      document.documentElement.classList.remove('big-screen')
      sound.hush()
    }
  }, [onClose])
  const hand = () => {
    const h = held.current
    const out = { steer: (h.has('right') ? 1 : 0) - (h.has('left') ? 1 : 0), gas: h.has('gas') || now.current.touch || (LEVELS[now.current.level].brakes && !h.has('brake')) ? 1 : 0, brake: h.has('brake') ? 1 : 0, boost: h.has('boost') }
    // A game controller: left stick, the triggers, and A for the boost.
    const pad = navigator.getGamepads?.().find?.((x) => x?.connected)
    if (pad) {
      const x = pad.axes[0] ?? 0
      if (Math.abs(x) > 0.08) out.steer = x
      out.gas = Math.max(out.gas, pad.buttons[7]?.value ?? 0)
      out.brake = Math.max(out.brake, pad.buttons[6]?.value ?? 0)
      out.boost ||= !!pad.buttons[0]?.pressed
    }
    return out
  }

  // ---- What the drive says ----

  const tell = (what, x) => {
    const { mode: m, kind: k } = now.current
    if (what === 'hud') {
      const el = hud.current
      const put = (name, text) => { const n = el[name]; if (n && n.textContent !== text) n.textContent = text }
      const kmh = Math.round(x.v * 3.6)
      put('speed', String(kmh))
      put('gear', String(gearOf(x.v)))
      put('time', lapText(Math.max(0, x.clock)))
      if (el.delta) { el.delta.textContent = x.delta == null ? '' : `${x.delta < 0 ? '−' : '+'}${Math.abs(x.delta).toFixed(2)}`; el.delta.className = `dr-delta ${x.delta == null ? '' : x.delta <= 0 ? 'up' : 'down'}` }
      put('place', x.place ? `P${x.place}` : '')
      put('laps', `Lap ${Math.min(x.laps, Math.max(1, Math.floor(x.f) + 1))} of ${x.laps}`)
      if (el.charge) { el.charge.style.transform = `scaleX(${x.charge.toFixed(3)})`; el.charge.parentNode.classList.toggle('on', x.boost) }
      if (el.revs) { const g = (x.v / 95) ** 0.8 * 8; el.revs.style.setProperty('--rev', (0.35 + 0.65 * (g % 1)).toFixed(2)) }
      el.tow?.classList.toggle('on', x.tow > 0.25)
      const line = trackLine(trackId)
      const dot = (i, f) => { const c = dots.current[i]; if (!c) return; const on = f != null; c.style.display = on ? '' : 'none'; if (on) { const p = line.place(f); c.setAttribute('cx', p.x.toFixed(1)); c.setAttribute('cy', p.z.toFixed(1)) } }
      dot(0, x.f)
      for (let i = 0; i < RIVALS; i++) dot(i + 1, x.dots[i])
      if (x.mode === 'count') { const n = Math.min(5, Math.max(0, Math.floor((3.1 - x.count - 0.3) / 0.46) + 1)); setLit((was) => (was === n ? was : n)) }
      if (m !== 'menu' && m !== 'paused') sound.show({ kmh: Math.max(45, kmh), near: m === 'on' ? 1 : m === 'replay' ? 0.7 : 0.4, play: 0.5, wet, cars: k === 'race' ? RIVALS : 0, crowd: Math.max(0, 1 - Math.min(((x.f % 1) + 1) % 1, 1 - (((x.f % 1) + 1) % 1)) * 14) * 0.8, skid: m === 'on' || m === 'replay' ? Math.max(x.slide, x.off ? 0.35 : 0) : 0 })
    } else if (what === 'lights') { setLit(0); sound.cue('lights') } else if (what === 'go') { setLit(null); say(k === 'race' ? 'Go!' : 'The clock starts at the line') } else if (what === 'line') { say('Lap time running'); sound.cue('radio') } else if (what === 'split') { say(`${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(2)} s`, x <= 0 ? 'up' : 'down'); sound.cue(x <= 0 ? 'good' : 'radio') } else if (what === 'pass') { say(`Past ${x.code}! P${x.place}`, 'up'); sound.cue('good') } else if (what === 'lost') say(`${x.code} goes by`, 'down')
    else if (what === 'replayed') { setMode('over'); sound.hush() } else if (what === 'hit') { if (m === 'on') sound.cue('hit') } else if (what === 'done') {
      setMode('over')
      setNote(null)
      const was = readDrives()[now.current.key]
      if (x.kind === 'lap') {
        const medal = medalFor(x.time, x.good)
        setResult({ ...x, medal, was: was?.time ?? null })
        setDrives(keepLap(now.current.key, { time: x.time, medal, trail: x.trail }))
        sound.cue(medal === 'gold' ? 'win' : medal || (was?.time ?? 0) > x.time ? 'good' : 'radio')
      } else {
        setResult({ ...x, was: was?.race ?? null })
        setDrives(keepRace(now.current.key, x.place))
        sound.cue(x.place === 1 ? 'win' : x.place <= 3 ? 'cheer' : 'radio')
      }
    }
  }
  const told = useRef(tell)
  told.current = tell

  useEffect(() => {
    const l = livery(game.teams[PLAYER])
    const others = Object.values(game.teams).filter((t) => t.id !== PLAYER).flatMap((t) => t.drivers.map((id) => ({ d: game.drivers[id], t }))).filter((x) => x.d).sort((a, b) => b.d.pace - a.d.pace).slice(0, RIVALS)
      .map(({ d, t }) => { const look = rivalLook(t.id); const color = teamColor(game, t.id); return { color, accent: look.accent ?? (onColor(color) === '#fff' ? '#f4f5f7' : '#15171c'), mark: null, code: carCode(d.name), tyre: 'M', style: look.pattern } })
    const signs = [...game.sponsors.deals.map((d) => d.name), ...SPONSOR_NAMES].filter((x, i, all) => x && all.indexOf(x) === i).slice(0, 11)
    const s = startDrive(box.current, {
      trackId, wet, others, signs, teams: Object.values(game.teams).map((t) => teamColor(game, t.id)), stand: teamColor(game, PLAYER),
      me: { color: teamColor(game, PLAYER), accent: l.accent, mark: null, code: seat ? carCode(seat.name) : 'YOU', tyre: wet ? 'I' : 'S', style: l.pattern },
      hand: () => hand(), tell: (what, x) => told.current(what, x),
    })
    s.camera(now.current.cam)
    stage.current = s
    return () => { stage.current = null; s.dispose() }
    // The game does not change while this is open.
  }, [trackId, wet]) // eslint-disable-line react-hooks/exhaustive-deps

  const press = (what) => ({
    onPointerDown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); held.current.add(what) },
    onPointerUp: () => held.current.delete(what), onPointerCancel: () => held.current.delete(what), onContextMenu: (e) => e.preventDefault(),
  })
  const pickLevel = (v) => { setLevel(v); try { localStorage.setItem('uf1-drive-level', v) } catch { /* just this page */ } }
  const track = TRACK_BY_ID[trackId]
  const aims = MEDALS.map(([m, k]) => [m, good * k])
  const golds = Object.values(drives).filter((d) => d.medal === 'gold').length
  const name = (r) => (r <= 3 ? ['Winner!', 'Second place', 'Third place'][r - 1] : `${ordinal(r)} place`)

  return (
    <div className={`drive is-${mode}`} role="dialog" aria-modal="true" aria-label={`Drive ${track.name}`} ref={root} tabIndex={-1} style={{ '--accent': teamColor(game, PLAYER), '--on-accent': onColor(teamColor(game, PLAYER)) }}>
      <div className="dr-view" ref={box} key={key} />
      {mode !== 'menu' && mode !== 'replay' && (
        <div className="dr-hud" aria-hidden={mode !== 'on'}>
          <div className="dr-top">
            {kind === 'race' ? <><b ref={(n) => { hud.current.place = n }} /><span ref={(n) => { hud.current.laps = n }} /></> : <><b className="dr-time" ref={(n) => { hud.current.time = n }} /><span className="dr-delta" ref={(n) => { hud.current.delta = n }} /></>}
          </div>
          <MiniMap trackId={trackId} dots={dots} />
          <div className="dr-dash">
            <div className="dr-revs" ref={(n) => { hud.current.revs = n }}><i /></div>
            <div className="dr-speed"><b ref={(n) => { hud.current.speed = n }}>0</b><small>km/h</small><em ref={(n) => { hud.current.gear = n }}>N</em></div>
            <div className="dr-charge"><span>Boost</span><div><i ref={(n) => { hud.current.charge = n }} /></div></div>
            <div className="dr-tow" ref={(n) => { hud.current.tow = n }}>Slipstream</div>
          </div>
          {lit !== null && <div className="dr-lights" role="img" aria-label="Start lights">{[1, 2, 3, 4, 5].map((k) => <i key={k} className={lit >= k ? 'on' : ''} />)}</div>}
          {note && <div className={`dr-note ${note.tone}`} key={note.at}>{note.text}</div>}
        </div>
      )}
      {mode === 'on' && (
        <>
          <div className="dr-tools"><button onClick={nextCam}>Camera</button><button onClick={() => pause(true)}>Pause</button></div>
          {touch && <div className="dr-touch"><button {...press('left')} aria-label="Left">◀</button><button {...press('right')} aria-label="Right">▶</button><span /><button className="t-brake" {...press('brake')}>Brake</button><button className="t-boost" {...press('boost')}>Boost</button></div>}
        </>
      )}
      {mode === 'replay' && <><div className="dr-replay"><i />Replay</div><div className="dr-tools"><button onClick={photo}>Photo</button><button onClick={() => replay(false)}>Close replay</button></div></>}
      {mode === 'menu' && (
        <div className="dr-menu">
          <div className="dr-head"><div><h2>Drive it yourself</h2><p>Your car, any circuit. It changes nothing in the game.</p></div><div className="dr-row"><button className="ghost" onClick={onPit}>Do a pit stop</button><button className="ghost" onClick={onClose}>Back to the team</button></div></div>
          <div className="dr-setup">
            <h3>{track.name}</h3>
            <div className="dr-row"><Seg value={kind} options={[['lap', 'Against the clock'], ['race', `Race from ${ordinal(RIVALS + 1)}`]]} onPick={setKind} /><Seg value={wet} options={[[false, 'Dry'], [true, 'Wet']]} onPick={setWet} /></div>
            <div className="dr-row"><Seg value={level} options={Object.entries(LEVELS).map(([k, l]) => [k, l.name])} onPick={pickLevel} /><span className="dr-help">{LEVELS[level].text}</span></div>
            {kind === 'lap'
              ? <ul className="dr-aims">{aims.map(([m, t]) => <li key={m}><Medal kind={m} />{lapText(t)}</li>)}<li className="yours">{best?.time ? <>Your best <b>{lapText(best.time)}</b></> : 'No lap set yet'}</li></ul>
              : <ul className="dr-aims"><li>Two laps, {RIVALS} rivals, and you start last.</li><li className="yours">{best?.race ? <>Your best <b>{ordinal(best.race)}</b></> : 'No race yet'}</li></ul>}
            <button className="primary dr-go" onClick={start}>{kind === 'lap' ? 'Start the lap' : 'To the grid'}</button>
            <p className="dr-keys">{touch ? 'Hold the arrows to steer. The car accelerates by itself.' : <><kbd>←</kbd><kbd>→</kbd> steer {!LEVELS[level].brakes && <><kbd>↑</kbd> gas </>}<kbd>↓</kbd> brake <kbd>Space</kbd> boost <kbd>C</kbd> camera. A game controller works too.</>}</p>
          </div>
          <div className="dr-tracks" role="group" aria-label={`Circuit. ${golds} gold so far`}>
            {Object.keys(TRACK_MAPS).filter((id) => TRACK_BY_ID[id]).map((id) => (
              <button key={id} className={id === trackId ? 'on' : ''} aria-pressed={id === trackId} onClick={() => setTrack(id)}><TrackOutline id={id} size={40} title="" /><span>{TRACK_BY_ID[id].name}</span><Medal kind={drives[driveKey(id, wet)]?.medal} size={12} /></button>
            ))}
          </div>
        </div>
      )}
      {mode === 'paused' && <div className="dr-card"><h2>Paused</h2><div className="dr-btns"><button className="primary" onClick={() => pause(false)}>Carry on</button><button onClick={() => { stage.current.pause(false); start() }}>Start again</button><button onClick={() => { stage.current.pause(false); toMenu() }}>Change circuit</button><button onClick={onClose}>Back to the team</button></div></div>}
      {mode === 'over' && result && (
        <div className="dr-card">
          {result.kind === 'lap' ? <>
            {result.medal && <Medal kind={result.medal} size={64} />}
            <h2>{result.medal ? `${MEDAL_NAMES[result.medal]}!` : 'Lap done'}</h2>
            <p className="dr-big">{lapText(result.time)}</p>
            <p>{!result.was ? 'Your first time here.' : result.time < result.was ? `Your best by ${(result.was - result.time).toFixed(2)} s.` : `${(result.time - result.was).toFixed(2)} s off your best.`}{result.medal !== 'gold' && ` ${(result.time - (aims.toReversed().find(([, t]) => t < result.time)?.[1] ?? 0)).toFixed(2)} s to find for ${MEDAL_NAMES[aims.toReversed().find(([, t]) => t < result.time)?.[0]]?.toLowerCase()}.`}</p>
          </> : <>
            <h2>{name(result.place)}</h2>
            <p className="dr-big">P{result.place} <small>from P{result.of}</small></p>
            <p>{result.place < result.of ? `You passed ${result.of - result.place} ${result.of - result.place === 1 ? 'car' : 'cars'} in two laps.` : 'Nobody passed this time.'}{result.was && result.place < result.was ? ' Your best race here.' : ''}</p>
          </>}
          <div className="dr-btns"><button className="primary" onClick={start}>Go again</button><button onClick={() => replay(true)}>Watch it back</button><button onClick={photo}>Save a photo</button><button onClick={toMenu}>Change circuit</button><button onClick={onClose}>Back to the team</button></div>
        </div>
      )}
    </div>
  )
}
