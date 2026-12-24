import React, { createContext, useContext, useEffect, useMemo } from 'react'
import Face from './Face.jsx'
import { sound } from './sound.js'

// Moments: the big things that happen on a race weekend, shown over the
// screen. Big ones fill the screen and wait for a tap; banners sweep across
// and clear themselves. They queue, so two at once play one after the other.

export const MomentContext = createContext({ show: () => {}, active: null })
export const useMoments = () => useContext(MomentContext)

const BANNER_MS = { lights: 4300, default: 2700 }
// What each kind of moment sounds like (the names are cues in sound.js).
const SOUNDS = { lights: 'lights', sc: 'sc', redflag: 'sc', out: 'bad', clash: 'bad', red: 'bad', crisis: 'bad', flag: 'cheer', win: 'win', onetwo: 'win', podium: 'win', champions: 'win', pole: 'win', firstpoints: 'win', points: 'good', top3: 'good', q2first: 'good', q3first: 'good', q3: 'good', frontrow: 'good', star: 'good', signed: 'good', sponsor: 'good', rival: 'good' }
const PLACE = { 1: 'gold', 2: 'silver', 3: 'bronze' }

function Lights() {
  return (
    <div className="lights">
      {[0, 1, 2, 3, 4].map((i) => <span key={i} style={{ '--i': i }}><i /><i /></span>)}
    </div>
  )
}

// A driver in a moment: their face (`d.face`, from faceOf in raceMoments.js)
// where the moment has one, otherwise a dot in their colour.
function Drivers({ list, size }) {
  if (!list?.length) return null
  return (
    <div className="m-drivers">
      {list.map((d) => <span key={d.name} className="m-driver" style={{ '--dc': d.color }}>{d.face && size ? <Face driver={d.face} color={d.face.color} mood={d.face.mood} size={size} /> : <i />}{d.name}{d.text ? <b>{d.text}</b> : null}</span>)}
    </div>
  )
}

// One driver's face, large, for a moment about them alone.
const OneFace = ({ f, size }) => (f ? <div className="m-face"><Face driver={f} color={f.color} mood={f.mood} size={size} /></div> : null)

function Banner({ m }) {
  return (
    <div className={`moment-banner m-${m.kind}`} role="status" aria-live="polite" style={{ '--dur': `${BANNER_MS[m.kind] ?? BANNER_MS.default}ms`, '--dc': m.color }}>
      <div className="m-dim" />
      <div className="m-strip">
        {m.kind === 'lights' ? <><Lights /><div className="m-title m-go">Lights out</div></> : (
          <div className="m-inner">
            <OneFace f={m.face} size={52} />
            {m.kicker && <div className="m-kicker">{m.kicker}</div>}
            <div className="m-title">{m.title}</div>
            {m.sub && <div className="m-sub">{m.sub}</div>}
            <Drivers list={m.drivers} size={30} />
          </div>
        )}
      </div>
    </div>
  )
}

function Confetti({ colors }) {
  const bits = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    left: (i * 37) % 100, delay: ((i * 53) % 100) / 60, dur: 2.4 + ((i * 29) % 10) / 6, rot: (i * 47) % 360, color: colors[i % colors.length], w: 6 + (i % 3) * 3,
  })), [colors])
  return <div className="confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, background: b.color, width: b.w, transform: `rotate(${b.rot}deg)` }} />)}</div>
}

function Big({ m, onDone }) {
  return (
    <div className={`moment-big m-${m.kind}`} role="dialog" aria-modal="true" aria-label={m.title} onClick={onDone}>
      {m.confetti?.length !== 0 && <Confetti colors={m.confetti ?? ['#ffd23f', '#ffffff', m.color ?? '#ff5a36']} />}
      <div className="m-card" onClick={(e) => e.stopPropagation()}>
        {m.ribbon && <div className="m-ribbon">{m.ribbon}</div>}
        {m.kicker && <div className="m-kicker">{m.kicker}</div>}
        {m.place && <div className={`m-place ${PLACE[m.place] ?? ''}`}>P{m.place}</div>}
        {m.drivers?.length === 1 && <OneFace f={m.drivers[0].face} size={112} />}
        <OneFace f={m.face} size={112} />
        <div className="m-title">{m.title}</div>
        {m.sub && <div className="m-sub">{m.sub}</div>}
        <Drivers list={m.drivers} size={m.drivers?.length === 1 ? null : 44} />
        {m.stats && <div className="m-stats" style={{ '--cols': m.stats.length <= 4 ? m.stats.length : Math.ceil(m.stats.length / 2) }}>{m.stats.map((x) => <div key={x.label} className="m-stat"><b>{x.value}</b><span>{x.label}</span></div>)}</div>}
        {m.lines?.length > 0 && <ul className="m-lines">{m.lines.map((x) => <li key={x}>{x}</li>)}</ul>}
        <button className="primary" autoFocus onClick={onDone}>Continue</button>
      </div>
    </div>
  )
}

export function MomentLayer({ queue, onDone }) {
  const m = queue[0]
  useEffect(() => { if (m) sound.cue(SOUNDS[m.kind]) }, [m])
  useEffect(() => {
    if (!m || m.size === 'big') return undefined
    const t = setTimeout(onDone, BANNER_MS[m.kind] ?? BANNER_MS.default)
    return () => clearTimeout(t)
  }, [m, onDone])
  useEffect(() => {
    if (m?.size !== 'big') return undefined
    const key = (e) => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      // Otherwise Enter also presses Continue, on this moment or the next one.
      e.preventDefault()
      if (!e.repeat) onDone()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [m, onDone])
  if (!m) return null
  return m.size === 'big' ? <Big key={m.key} m={m} onDone={onDone} /> : <Banner key={m.key} m={m} />
}
