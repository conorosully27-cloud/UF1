import React, { useMemo, useState } from 'react'
import { POOL_DRIVERS, overall } from '../engine/data/drivers.js'
import { SUPPLIERS } from '../engine/data/suppliers.js'
import { signingTerms } from '../engine/contracts.js'
import { START_REPUTATION } from '../engine/game.js'
import { PLAYER_COLORS, TEAMS } from '../engine/data/teams.js'
import { surname } from '../engine/util.js'
import { money, onColor } from './format.js'
import Badge from './Badge.jsx'
import Face from './Face.jsx'
import { CarPreview } from './CarView.jsx'
import { Seg } from './weekendParts.jsx'
import { BADGE_SHAPES, LIVERY_ACCENTS, LIVERY_PATTERNS, livery } from './livery.js'

// The livery's second colour and the badge's shape, with the badge as it will look.
export function LiveryPicker({ team, onPick }) {
  const l = livery(team)
  return (
    <div className="livery">
      <Badge team={team} size={64} />
      <div>
        <p>Second colour</p>
        <div className="swatches">
          {LIVERY_ACCENTS.map((c) => <button key={c} aria-label={`Second colour ${c}`} className={l.accent === c ? 'on' : ''} disabled={c === team.color} style={{ background: c }} onClick={() => onPick({ accent: c })} />)}
        </div>
        <p>Pattern</p>
        <Seg value={l.pattern} options={LIVERY_PATTERNS.map((name, i) => [i, name])} onPick={(pattern) => onPick({ pattern })} />
        <p>Badge</p>
        <div className="swatches">
          {Object.keys(BADGE_SHAPES).map((b) => <button key={b} aria-label={`Badge: ${b}`} className={`shape${l.badge === b ? ' on' : ''}`} onClick={() => onPick({ badge: b })}><Badge team={team} size={26} shape={b} /></button>)}
        </div>
      </div>
    </div>
  )
}

const SEATS = ['Race seat', 'Race seat', 'Reserve']

// Founding the team: how it looks, its power unit, how you will play, and its drivers.
export default function NewGame({ onStart }) {
  const [seed] = useState(() => (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0)
  const [teamName, setTeamName] = useState('')
  const [supplier, setSupplier] = useState('ferrari')
  const [difficulty, setDifficulty] = useState('normal')
  const [seats, setSeats] = useState([null, null, null]) // two race drivers and a reserve
  const [color, setColor] = useState(PLAYER_COLORS[0])
  const [look, setLook] = useState({ accent: '#ffffff', badge: 'shield', pattern: 0 })
  const [involvement, setInvolvement] = useState('live')

  const pool = useMemo(() => POOL_DRIVERS
    .map((d) => ({ d, ovr: overall(d), terms: signingTerms(d, START_REPUTATION, seed, 1) }))
    .sort((a, b) => b.ovr - a.ovr), [seed])
  const suppliers = Object.values(SUPPLIERS)
  const named = !!teamName.trim()
  const ready = named && seats[0] && seats[1]
  const missing = [!named && 'a team name', !(seats[0] && seats[1]) && (seats[0] || seats[1] ? 'one more race driver' : 'two race drivers')].filter(Boolean).join(' and ')
  const paint = look.accent === color ? { ...look, accent: color === '#ffffff' ? '#111318' : '#ffffff' } : look
  const team = { name: teamName.trim() || 'Your team', color, livery: paint }
  // Signing fills the first empty seat, race seats first.
  const sign = (id) => setSeats((s) => { const i = s.indexOf(null); return i < 0 ? s : s.map((x, k) => (k === i ? id : x)) })
  const release = (id) => setSeats((s) => s.map((x) => (x === id ? null : x)))
  const byId = (id) => POOL_DRIVERS.find((d) => d.id === id)

  return (
    <div className="found">
      <header className="found-stage" style={{ '--accent-2': paint.accent }}>
        <div className="found-title">
          <Badge team={team} size={72} />
          <div><p>Ultimate F1 Manager</p><h1>{team.name}</h1><p>The twelfth team on the 2027 grid</p></div>
        </div>
        <div className="found-car"><CarPreview color={color} accent={paint.accent} pattern={paint.pattern} /></div>
      </header>
      <div className="found-form">
        <section className="panel">
          <h2>Name and colours</h2>
          <label className="field">Team name<input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Your team" maxLength={28} /></label>
          <p>Team colour</p>
          <div className="swatches">
            {PLAYER_COLORS.map((c) => <button key={c} aria-label={`Team colour ${c}`} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => { setColor(c); document.documentElement.style.setProperty('--accent', c); document.documentElement.style.setProperty('--on-accent', onColor(c)) }} />)}
          </div>
          <LiveryPicker team={team} onPick={(l) => setLook({ ...look, ...l })} />
        </section>
        <section className="panel">
          <h2>Power unit</h2>
          <div className="supply">
            {suppliers.map((s) => {
              const locked = s.minReputation > START_REPUTATION
              return (
                <button key={s.id} className={supplier === s.id ? 'on' : ''} aria-pressed={supplier === s.id} disabled={locked} onClick={() => setSupplier(s.id)}>
                  <b>{s.name}</b><span>{money(s.price, 0)} a season</span>
                  <small>Power {s.power - 1} · Reliability {s.reliability}</small>
                  {locked && <small>Needs reputation {s.minReputation}</small>}
                </button>
              )
            })}
          </div>
          <h2>How you play</h2>
          <p>Race weekends</p>
          <Seg value={involvement} options={[['live', 'On the pit wall'], ['quick', 'Quick sim']]} onPick={setInvolvement} />
          <p className="muted small">{involvement === 'live' ? 'You make the calls during practice, qualifying and the race.' : 'One click a weekend. You can still run any race live.'}</p>
          <p>Difficulty</p>
          <Seg value={difficulty} options={[['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]} onPick={setDifficulty} />
        </section>
      </div>
      <section>
        <h2>Sign your drivers</h2>
        <p className="muted">You need two race drivers. A reserve is optional and is paid a fifth of the salary. An interest of 60 signs at the asking salary; below that the driver wants more money. Backing is an estimate until signed.</p>
        <div className="scroll">
          <table>
            <thead><tr><th>Driver</th><th /><th className="n">Overall</th><th className="n">Age</th><th className="n">Salary to sign</th><th>Backing</th><th className="n">Interest</th><th>Terms</th><th className="n">Pace</th><th className="n">Racecraft</th><th className="n">Consistency</th><th className="n">Wet</th><th className="n">Feedback</th><th className="n">Market.</th></tr></thead>
            <tbody>
              {pool.map(({ d, ovr, terms }) => {
                const seat = seats.indexOf(d.id)
                return (
                  <tr key={d.id} className={seat >= 0 ? 'me' : ''}>
                    <td><span className="facename"><Face driver={d} color={seat >= 0 ? color : '#4a5160'} size={34} />{d.name}</span></td>
                    <td>{seat >= 0 ? <button onClick={() => release(d.id)}>Release</button> : <button disabled={!terms.possible || !seats.includes(null)} onClick={() => sign(d.id)}>Sign</button>}</td>
                    <td className="n"><b>{ovr}</b></td><td className="n">{d.age}</td>
                    <td className="n">{terms.possible ? money(terms.salary, 2) : '—'}</td>
                    <td>{terms.backingHigh < 0.05 ? 'None' : `${money(terms.backingLow)}–${money(terms.backingHigh)}`}</td>
                    <td className="n">{terms.interest}</td>
                    <td>{!terms.possible ? 'Will not sign yet' : terms.loan ? `One-season loan from ${TEAMS.find((t) => t.id === d.loanFrom)?.name ?? d.loanFrom}` : terms.premium > 1 ? `Wants ${Math.round((terms.premium - 1) * 100)}% over demand` : 'Signs at asking terms'}</td>
                    <td className="n">{d.pace}</td><td className="n">{d.racecraft}</td><td className="n">{d.consistency}</td><td className="n">{d.wet}</td><td className="n">{d.feedback}</td><td className="n">{d.marketability}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      <div className="controls found-bar">
        <ul className="seats">
          {seats.map((id, i) => {
            const d = id && byId(id)
            return (
              <li key={i} className={d ? 'is-filled' : ''}>
                {d ? <Face driver={d} color={color} size={34} /> : <i />}
                <span><small>{SEATS[i]}</small><b>{d ? surname(d.name) : i === 2 ? 'Optional' : 'Empty'}</b></span>
              </li>
            )
          })}
        </ul>
        <span className="muted small found-missing">{ready ? '' : `Still needed: ${missing}`}</span>
        <button className="primary" disabled={!ready} onClick={() => onStart({ seed, teamName: teamName.trim(), color, livery: paint, involvement, supplier, driverIds: [seats[0], seats[1]], reserveId: seats[2], difficulty })}>Start the 2027 season</button>
      </div>
    </div>
  )
}
