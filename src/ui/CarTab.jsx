import React, { useState } from 'react'
import { PLAYER, effectiveCar } from '../engine/core.js'
import {
  SIZES, APPROACHES, AREAS, capacity, expectedGain, projectCost, startProject, cancelProject, chassisCap, diminishing,
  tighteningPlan, rollWidth, TIGHTENING,
} from '../engine/development.js'
import { arrivals, factoryLoad, gapAhead, gridRank, raceAhead, worth } from '../engine/outlook.js'
import { TRACK_BY_ID } from '../engine/data/tracks.js'
import { money, ordinal, pct, plural, trackCode } from './format.js'
import CarView from './CarView.jsx'
import { Meter } from './parts.jsx'
import { Seg } from './weekendParts.jsx'

const describe = (p) => `${SIZES[p.size].label} ${AREAS[p.area].label}, ${APPROACHES[p.approach].label.toLowerCase()}${p.rush ? ', rushed' : ''}`
const APPROACH_TEXT = {
  safe: '85% of the gain, half the spread',
  standard: 'The full gain, the usual spread',
  aggressive: '175% of the gain, but one in five does nothing',
}

// "Monza", or "Melbourne, next year".
function raceName(game, n) {
  const r = raceAhead(game, n)
  return r ? `${r.track.name}${r.seasons === 1 ? ', next year' : r.seasons > 1 ? `, in ${r.seasons} years` : ''}` : 'Not for years'
}

function worthText(w) {
  if (w.kind === 'lap') return w.seconds < 0.0005 ? 'No time gained' : `${w.seconds.toFixed(3)} s a lap`
  if (w.kind === 'failure') return `${((w.now - w.then) * 100).toFixed(1)}% fewer breakdowns`
  return `${((1 - w.then) * 100).toFixed(1)}% less tyre wear`
}

// What the next races reward, so the work can be aimed at them.
function Ahead({ game }) {
  const next = game.calendar.slice(game.round, game.round + 6).map((id) => TRACK_BY_ID[id])
  if (next.length < 2) return null
  return (
    <div className="ahead">
      <div className="ahead-key muted small"><b>What the next races reward</b><span><i className="k-aero" />Aero</span><span><i className="k-chassis" />Chassis</span><span><i className="k-power" />Power</span></div>
      <ol>
        {next.map((t) => (
          <li key={t.id} title={`${t.name}: Aero ${pct(t.w.aero)}, Chassis ${pct(t.w.chassis)}, Power ${pct(t.w.power)}`}>
            <span className="ahead-bar" aria-hidden="true"><i className="k-aero" style={{ flex: t.w.aero }} /><i className="k-chassis" style={{ flex: t.w.chassis }} /><i className="k-power" style={{ flex: t.w.power }} /></span>
            <b>{trackCode(t.id)}</b>
          </li>
        ))}
      </ol>
    </div>
  )
}

// Four cards to choose a rating from, with where each stands on the grid.
function AreaPicker({ game, area, setArea, size, approach, rush }) {
  return (
    <div className="areas">
      {Object.entries(AREAS).map(([id, a]) => {
        const r = gridRank(game, id)
        const due = arrivals(game, { area: id, size, approach, rush }).new
        const w = worth(game, id, expectedGain(game, id, size, approach).expected, due ?? 1)
        const full = id === 'chassis' && game.teams[PLAYER].car.chassis >= chassisCap(game) - 0.05
        return (
          <button key={id} className={`area${area === id ? ' on' : ''}`} aria-pressed={area === id} onClick={() => setArea(id)}>
            <span>{a.label}</span><strong>{r.mine.toFixed(1)}</strong>
            <small>{ordinal(r.rank)} of {r.teams}{r.bestId !== PLAYER && <> · best {r.best.toFixed(0)}, {game.teams[r.bestId].name}</>}</small>
            <Meter value={(r.mine - 30) / 70} mark={(r.best - 30) / 70} label={`${r.mine.toFixed(0)}, against a best of ${r.best.toFixed(0)}`} />
            <em>{full ? 'At the limit of the bought-in parts' : worthText(w)}</em>
          </button>
        )
      })}
    </div>
  )
}

function Upgrade({ game, act }) {
  const [area, setArea] = useState('aero')
  const [size, setSize] = useState('minor')
  const [approach, setApproach] = useState('standard')
  const [rush, setRush] = useState(false)
  const dev = game.dev
  const pool = AREAS[area].pool
  const spec = { area, size, approach, rush }
  const exp = expectedGain(game, area, size, approach)
  const cost = projectCost(game, size, rush)
  const due = arrivals(game, spec).new
  const gap = gapAhead(game)
  const w = worth(game, area, exp.expected, due ?? 1)
  const sameSpec = (a) => !!a && a.area === area && a.size === size && a.approach === approach && !!a.rush === rush
  const top = Math.max(exp.high, 0.01)
  return (
    <div className="panel upgrade">
      <h2>Start an upgrade</h2>
      <Ahead game={game} />
      <AreaPicker game={game} area={area} setArea={setArea} size={size} approach={approach} rush={rush} />
      <div className="upgrade-how">
        <div><span className="kicker">Size</span><Seg value={size} options={Object.entries(SIZES).map(([id, s]) => [id, s.label])} onPick={setSize} /><small className="muted">{SIZES[size].units} units of work</small></div>
        <div><span className="kicker">Approach</span><Seg value={approach} options={Object.entries(APPROACHES).map(([id, a]) => [id, a.label])} onPick={setApproach} /><small className="muted">{APPROACH_TEXT[approach]}</small></div>
        <div><span className="kicker">Factory</span><Seg value={rush} options={[[false, 'In turn'], [true, 'Rush']]} onPick={setRush} /><small className="muted">{rush ? 'Front of the factory queue, 50% dearer' : 'Built after the parts ahead of it'}</small></div>
      </div>
      <dl className="facts upgrade-facts">
        <div><dt>Expected gain</dt><dd>+{exp.expected.toFixed(2)}</dd></div>
        <div><dt>On track</dt><dd>{worthText(w)}</dd></div>
        <div><dt>On the car for</dt><dd className={!due || raceAhead(game, due).seasons ? 'late' : ''}>{raceName(game, due)}</dd></div>
        <div><dt>Cost</dt><dd>{money(cost, 2)}</dd></div>
      </dl>
      <div className="spread" role="img" aria-label={`Likely between +${exp.low.toFixed(2)} and +${exp.high.toFixed(2)}`}>
        <span className="spread-line"><i style={{ left: `${(100 * exp.low) / top}%`, right: 0 }} /><b style={{ left: `${(100 * exp.expected) / top}%` }} /></span>
        <small className="muted" style={{ marginLeft: `${(100 * exp.low) / top}%` }}>+{exp.low.toFixed(2)}</small><small className="muted">+{exp.high.toFixed(2)}</small>
      </div>
      <p className="muted small">
        {exp.dud > 0 && <>There is a {pct(exp.dud)} chance of no gain at all. </>}
        {w.kind === 'lap' && gap && <>The car ahead on pace, {game.teams[gap.id].name}, is {gap.seconds.toFixed(2)} s a lap quicker on an average track. </>}
        Results vary by ±{pct(rollWidth(game, pool) * APPROACHES[approach].width)}. A new part gives less in its first race.
      </p>
      <div className="actions">
        <button className="primary" onClick={() => act((g) => { startProject(g, spec) })}>Start for {money(cost, 2)}</button>
        <label>
          <input type="checkbox" checked={sameSpec(dev.repeat[pool])} onChange={(e) => act((g) => { g.dev.repeat[pool] = e.target.checked ? spec : null })} />
          {' '}Keep starting this whenever the {pool === 'aero' ? 'aero' : 'mechanical'} designers run out of work
        </label>
      </div>
      {dev.repeat[pool] && !sameSpec(dev.repeat[pool]) && <p className="muted">Now repeating: {describe(dev.repeat[pool])}. <button className="linkish" onClick={() => act((g) => { g.dev.repeat[pool] = null })}>Stop</button></p>}
    </div>
  )
}

const SHOWN = 4 // parts listed in a queue before the rest are folded away

// One stop on the way to the car: the parts there, how far along each is and
// the race it should be ready for.
function Stage({ game, title, note, parts, due, done, empty, onCancel }) {
  const row = (p) => (
    <li key={p.id}>
      <div><b>{SIZES[p.size].label} {AREAS[p.area].label}</b><span className="muted small">{APPROACHES[p.approach].label}{p.rush ? ', rushed' : ''} · {raceName(game, due[p.id])}</span></div>
      <Meter value={done(p) / p.units} label={`${done(p).toFixed(1)} of ${p.units} units done`} />
      {onCancel && <button className="ghost" onClick={() => onCancel(p.id)}>Cancel</button>}
    </li>
  )
  const rest = parts.slice(SHOWN)
  return (
    <div className="stage">
      <h3>{title}</h3><p className="muted small">{note}</p>
      {parts.length ? <ol className="parts-list">{parts.slice(0, SHOWN).map(row)}</ol> : <p className="stage-empty muted">{empty}</p>}
      {rest.length > 0 && <details className="more"><summary>{rest.length} more waiting</summary><ol className="parts-list">{rest.map(row)}</ol></details>}
    </div>
  )
}

function Pipeline({ game, act }) {
  const dev = game.dev
  const cap = capacity(game)
  const due = arrivals(game)
  const load = factoryLoad(game)
  const share = dev.nextYearShare
  const now = dev.log.filter((l) => l.season === game.season)
  const outpaced = load.design > load.build * 1.05
  return (
    <>
      <h2>On its way to the car</h2>
      <div className="pipeline">
        {['aero', 'mech'].map((p) => (
          <Stage key={p} game={game} title={p === 'aero' ? 'Aero design' : 'Mechanical design'} due={due} done={(x) => x.done} parts={dev.queues[p]}
            note={`${(cap[p] * (1 - share / 100)).toFixed(1)} units a race`} onCancel={(id) => act((g) => cancelProject(g, id))}
            empty={dev.repeat[p] ? `Next: ${describe(dev.repeat[p])}` : "Nothing to draw, so all their work goes into next year's car"} />
        ))}
        <Stage game={game} title="Factory" due={due} done={(x) => x.buildDone} parts={dev.builds} empty="Nothing to build"
          note={`${cap.build.toFixed(1)} units a race${load.rounds >= 1.5 ? ` · about ${Math.round(load.rounds)} races of work waiting` : ''}`} />
        <div className="stage">
          <h3>On the car</h3><p className="muted small">{now.length ? `${plural(now.length, 'upgrade')} this season` : 'No upgrades yet this season'}</p>
          <ol className="parts-list">
            {now.slice(-5).reverse().map((l, i) => (
              <li key={i}><div><b>{SIZES[l.size].label} {AREAS[l.area].label}</b><span className="muted small">{TRACK_BY_ID[game.calendar[l.round]]?.name}</span></div><b className={l.dud ? 'bad' : 'good'}>{l.dud ? 'No gain' : `+${l.gain.toFixed(2)}`}</b></li>
            ))}
          </ol>
        </div>
      </div>
      {outpaced && <p className="muted">The designers draw {load.design.toFixed(1)} units a race and the factory builds {load.build.toFixed(1)}, so the queue keeps growing. Hire in Manufacturing, or bank more work for next year: that needs no building.</p>}
    </>
  )
}

function NextYear({ game, act }) {
  const dev = game.dev
  const share = dev.nextYearShare
  const hard = tighteningPlan(game)
  const loss = (id) => (id !== 'aero' && id !== 'chassis' ? pct(TIGHTENING[id]) : game.tighteningKnown ? pct(id === hard ? TIGHTENING.hard : TIGHTENING.soft) : `${pct(TIGHTENING.soft)} or ${pct(TIGHTENING.hard)}`)
  return (
    <div className="panel nextyear">
      <h2>Next year's car</h2>
      <label className="share"><span>Design work banked for next year</span><b>{share}%</b>
        <input type="range" min="0" max="100" step="10" value={share} onChange={(e) => act((g) => { g.dev.nextYearShare = Number(e.target.value) })} />
      </label>
      <dl className="facts">
        <div><dt>Aero banked</dt><dd>{dev.banked.aero.toFixed(1)}</dd></div>
        <div><dt>Mechanical banked</dt><dd>{dev.banked.mech.toFixed(1)}</dd></div>
        {Object.entries(AREAS).map(([id, a]) => <div key={id}><dt>{a.label} lost this winter</dt><dd>{loss(id)}</dd></div>)}
      </dl>
      <p className="muted small">
        {game.tighteningKnown ? `This winter's rule change hits ${AREAS[hard].label} hardest.` : 'After round 8 we learn whether the winter rule change hits Aero or Chassis hardest.'}{' '}
        Banked work costs nothing to build and is added after the change, so none of it is lost. Mechanical work goes 60% to Chassis and 20% each to Tyre Care and Reliability. Designers with nothing to draw bank their work too.
      </p>
    </div>
  )
}

export default function CarTab({ game, act }) {
  const car = game.teams[PLAYER].car
  const eff = effectiveCar(game, PLAYER)
  const dev = game.dev
  const cap = capacity(game)
  return (
    <div className="workshop">
      <h2>Car</h2>
      <CarView game={game} />
      <Upgrade game={game} act={act} />
      <Pipeline game={game} act={act} />
      <NextYear game={game} act={act} />
      <details className="fold">
        <summary>Ratings in detail</summary>
        <div>
          <div className="scroll"><table>
            <thead><tr><th>Rating</th><th className="n">Now</th><th className="n">As raced</th><th className="n">Gain per unit of work</th></tr></thead>
            <tbody>
              {Object.entries(AREAS).map(([id, a]) => <tr key={id}><td>{a.label}</td><td className="n">{car[id].toFixed(1)}</td><td className="n">{eff[id].toFixed(1)}</td><td className="n">{pct(diminishing(car[id]))}</td></tr>)}
              <tr><td>Power</td><td className="n">{eff.power.toFixed(1)}</td><td className="n">{eff.power.toFixed(1)}</td><td className="n">—</td></tr>
            </tbody>
          </table></div>
          <p className="muted">
            "As raced" includes the power unit's reliability and any part still in its first race. Ten units of work make one rating point at 100% gain. The aero testing allowance is {pct(game.atr[PLAYER])}, set by last year's championship ({cap.aero.toFixed(1)} units a race in all).
            {game.partsPackage && <> Chassis is limited to {chassisCap(game).toFixed(0)} while you use the bought-in parts package.</>}
          </p>
        </div>
      </details>
      {dev.log.length > 0 && (
        <details className="fold">
          <summary>Every upgrade fitted ({dev.log.length})</summary>
          <div><div className="scroll"><table>
            <thead><tr><th>Season</th><th>Round</th><th>Upgrade</th><th className="n">Gain</th></tr></thead>
            <tbody>
              {dev.log.slice(-40).reverse().map((l, i) => (
                <tr key={i}><td>{l.season}</td><td>{l.round + 1}</td><td>{describe(l)}</td><td className={`n ${l.dud ? 'bad' : ''}`}>{l.dud ? 'No gain' : `+${l.gain.toFixed(2)}`}</td></tr>
              ))}
            </tbody>
          </table></div></div>
        </details>
      )}
    </div>
  )
}
