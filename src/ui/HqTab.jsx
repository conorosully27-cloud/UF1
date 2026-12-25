import React, { useState } from 'react'
import { PLAYER } from '../engine/core.js'
import { FACILITIES, FACILITY_COST, FACILITY_TIME, DEPTS, ROLES, headcountCap, deptHeads, engineerCount, skillTarget, playerOps, facilityUpkeep } from '../engine/org.js'
import { buildFacility, hire, fire, setPay, hireKeyStaff } from '../engine/hq.js'
import { headCost } from '../engine/economy.js'
import { nextLevel } from '../engine/advice.js'
import { staffEffect } from '../engine/outlook.js'
import { money, ordinal, plural, teamColor } from './format.js'
import DriveButton from './DriveButton.jsx'
import HqView from './HqView.jsx'
import StaffFace from './StaffFace.jsx'
import { Meter, Pips } from './parts.jsx'
import { Seg } from './weekendParts.jsx'

const GOOD_AT = {
  technicalDirector: 'Mechanical design, and the skill of its people',
  headOfAero: 'Aero design, and the skill of its people',
  chiefStrategist: 'Race calls, and the pit crew',
  raceEngineer1: 'Setting up car 1',
  raceEngineer2: 'Setting up car 2',
  commercialDirector: 'What sponsors offer',
}
const PAY_LEVELS = [['low', 'Low'], ['market', 'Market'], ['premium', 'Premium']]

function Facility({ game, act, id, frozen }) {
  const f = game.org.facilities[id]
  const b = f.building
  const cost = FACILITY_COST[f.level] * (1 - (game.bonus.facilityDiscount || 0))
  const gains = nextLevel(game, id)
  return (
    <div id={`hq-${id}`} className={`card facility${b ? ' is-busy' : ''}`}>
      <div className="card-top"><h3>{FACILITIES[id].name}</h3><Pips level={f.level} next={!!b} /></div>
      <p className="muted small">{FACILITIES[id].effect}.</p>
      {b ? (
        <div className="card-end"><Meter value={1 - b.roundsLeft / FACILITY_TIME[f.level]} label="How far the building work is" /><span>Level {f.level + 1} in {plural(b.roundsLeft, 'round')}</span></div>
      ) : f.level >= 5 ? <p className="card-end good">As good as it gets</p> : (
        <>
          <ul className="gains">{gains.map((x) => <li key={x}>{x}</li>)}</ul>
          <div className="card-end"><button disabled={frozen} onClick={() => act((g) => buildFacility(g, id))}>Upgrade</button><span><b>{money(cost)}</b> <span className="muted">over {plural(FACILITY_TIME[f.level], 'round')}</span></span></div>
        </>
      )}
    </div>
  )
}

function Department({ game, act, id, frozen }) {
  const o = game.org
  const d = o.staff[id]
  const joining = deptHeads(d) - d.heads
  const shared = id === 'aero' || id === 'mech'
  const cap = headcountCap(o, id)
  const used = shared ? engineerCount(o) : deptHeads(d)
  const room = cap - used
  const target = skillTarget(o, id)
  const moving = Math.abs(target - d.skill) >= 0.5
  return (
    <div className="card dept">
      <div className="card-top"><h3>{DEPTS[id].name}</h3><span className="muted">{money(deptHeads(d) * headCost(d))} a season</span></div>
      <div className="dept-row"><span className="muted">People</span><b>{d.heads}{joining > 0 && <small className="good"> +{joining} joining</small>}</b><Meter value={used / cap} label={`${used} of ${cap} places used`} /><small className="muted">{room > 0 ? `Room for ${room}` : 'Full'}{shared ? ' (shared)' : ''}</small></div>
      <div className="dept-row"><span className="muted">Skill</span><b>{d.skill.toFixed(0)}</b><Meter value={d.skill / 100} mark={target / 100} label={`Skill ${d.skill.toFixed(0)}, heading for ${target.toFixed(0)}`} /><small className="muted">{moving ? `Heading for ${target.toFixed(0)}` : 'Settled'}</small></div>
      <div className="dept-ends">
        <label className="muted small">Pay<Seg value={d.pay} options={PAY_LEVELS} onPick={(p) => act((g) => setPay(g, id, p))} /></label>
        <span><button aria-label={`Let 5 people go from ${DEPTS[id].name}`} disabled={d.heads < 10} onClick={() => act((g) => fire(g, id, 5))}>−5</button><button aria-label={`Hire 5 for ${DEPTS[id].name}`} disabled={frozen || room < 5} onClick={() => act((g) => hire(g, id, 5))}>+5</button><button aria-label={`Hire 10 for ${DEPTS[id].name}`} disabled={frozen || room < 10} onClick={() => act((g) => hire(g, id, 10))}>+10</button></span>
      </div>
    </div>
  )
}

function Candidate({ game, act, c, frozen }) {
  const mine = game.org.keyStaff[c.role].rating
  const by = c.rating - mine
  const wanted = game.reputation >= c.minReputation
  const coming = game.org.arrivals.some((a) => a.role === c.role)
  return (
    <li className={by <= 0 ? 'is-worse' : ''}>
      <StaffFace name={c.name} size={48} mood={wanted ? 0.3 : -0.4} />
      <div>
        <p><b>{c.name}</b> <strong>{c.rating}</strong> <span className={by > 0 ? 'good' : 'bad'}>{by > 0 ? `+${by}` : by < 0 ? `−${-by}` : 'the same'}</span></p>
        <p className="muted small">{money(c.salary, 2)} a season{c.buyout ? ` · ${money(c.buyout, 2)} to buy out` : ''} · {c.leave ? `starts in ${plural(c.leave, 'round')}` : 'starts now'}</p>
        {by > 0 && <p className="small effects">{staffEffect(game, c.role, c.rating).map((e) => <span key={e.label}>{e.label} {e.from && <>{e.from} → </>}<b className={e.good ? 'good' : 'bad'}>{e.to}</b></span>)}</p>}
      </div>
      {wanted ? <button disabled={frozen || coming} title={coming ? 'Someone is already on the way for this role' : undefined} onClick={() => act((g) => hireKeyStaff(g, c.id))}>Hire</button> : <span className="muted small">Wants reputation {c.minReputation}</span>}
    </li>
  )
}

function Role({ game, act, role, frozen }) {
  const o = game.org
  const k = o.keyStaff[role]
  const next = o.arrivals.find((a) => a.role === role)
  const list = game.staffMarket.filter((c) => c.role === role).sort((a, b) => b.rating - a.rating)
  const better = list.filter((c) => c.rating > k.rating && game.reputation >= c.minReputation).length
  const [open, setOpen] = useState(false)
  return (
    <div className={`card role${open ? ' is-open' : ''}`}>
      <div className="role-top">
        <StaffFace name={k.name} color={teamColor(game, PLAYER)} size={76} />
        <div><span className="muted small">{ROLES[role]}</span><h3>{k.name}</h3><p className="muted small">{GOOD_AT[role]} · {money(k.salary, 2)} a season</p></div>
        <strong title="Rating out of 100">{k.rating}</strong>
      </div>
      {next && <p className="chip ok">{next.person.name} ({next.person.rating}) takes over in {plural(next.roundsLeft, 'round')}</p>}
      {list.length === 0 ? <p className="muted small">No one is available for this role.</p> : (
        <button className="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : better ? `${plural(better, 'better candidate')} would join` : `${plural(list.length, 'candidate')}, none better would join`}</button>
      )}
      {open && <ul className="candidates">{list.map((c) => <Candidate key={c.id} game={game} act={act} c={c} frozen={frozen} />)}</ul>}
    </div>
  )
}

const PLACES = [['hq-buildings', 'Facilities'], ['hq-raceday', 'On race day'], ['hq-departments', 'Departments'], ['hq-staff', 'Key staff']]

// From a building to its card, which lights up for a moment.
function showCard(id) {
  const card = document.getElementById(`hq-${id}`)
  if (!card) return
  card.scrollIntoView({ block: 'center', behavior: 'smooth' })
  card.classList.remove('is-shown')
  void card.offsetWidth // so the light starts over
  card.classList.add('is-shown')
  card.querySelector('button')?.focus({ preventScroll: true })
}

export default function HqTab({ game, act }) {
  const o = game.org
  const ops = playerOps(o)
  const frozen = game.finance.austerity > 0
  const rivals = (k) => Object.values(game.teams).filter((t) => t.id !== PLAYER).map((t) => t.ops[k])
  return (
    <div>
      {frozen && <div className="err">Austerity: building and hiring are frozen for {plural(game.finance.austerity, 'more round')}.</div>}
      <nav className="jumps" aria-label="On this page">{PLACES.map(([id, label]) => <button key={id} onClick={() => document.getElementById(id)?.scrollIntoView({ block: 'start' })}>{label}</button>)}</nav>
      <h2 id="hq-buildings">Facilities</h2>
      <HqView game={game} onPick={showCard} />
      <p className="muted">Two builds can run at once, each paid for in equal instalments. Upkeep is {money(facilityUpkeep(o))} a season.</p>
      <div className="cards">{Object.keys(FACILITIES).map((id) => <Facility key={id} game={game} act={act} id={id} frozen={frozen} />)}</div>

      <h2 id="hq-raceday">On race day</h2>
      <div className="cards ops">
        {[['pit', 'Pit crew'], ['strategy', 'Strategy'], ['setup', 'Setup']].map(([k, label]) => {
          const theirs = rivals(k)
          const avg = theirs.reduce((s, x) => s + x, 0) / theirs.length
          const rank = 1 + theirs.filter((x) => x > ops[k]).length
          return <div className="card" key={k}><div className="card-top"><h3>{label}</h3><strong>{ops[k].toFixed(0)}</strong></div><Meter value={ops[k] / 100} mark={avg / 100} label={`${label} ${ops[k].toFixed(0)}, rivals average ${avg.toFixed(0)}`} /><span className="muted small">{rank === 1 ? 'The best on the grid' : `${ordinal(rank)} of ${theirs.length + 1} on the grid · rivals average ${avg.toFixed(0)}`}</span>{k === 'pit' && <DriveButton trackId="pit" className="ghost">Do a pit stop yourself</DriveButton>}</div>
        })}
      </div>

      <h2 id="hq-departments">Departments</h2>
      <p className="muted">Skill moves half a point a round towards its mark, set by the department's building, its pay and its boss. New people take three rounds to settle in; letting someone go costs a quarter of a year's pay. Aero and Mechanical Design share the Design Office's {headcountCap(o, 'aero')} places.</p>
      <div className="cards">{Object.keys(DEPTS).map((id) => <Department key={id} game={game} act={act} id={id} frozen={frozen} />)}</div>

      <h2 id="hq-staff">Key staff</h2>
      <p className="muted">Your reputation is {game.reputation.toFixed(0)}: better people want a better-known team. Those working elsewhere need buying out and then wait out their notice. The candidates change at mid-season and each winter.</p>
      <div className="cards roles">{Object.keys(ROLES).map((role) => <Role key={role} game={game} act={act} role={role} frozen={frozen} />)}</div>
    </div>
  )
}
