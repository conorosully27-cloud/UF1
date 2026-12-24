import React from 'react'
import { PLAYER } from '../engine/core.js'
import { changeSupplier, setPartsPackage } from '../engine/game.js'
import { chassisCap } from '../engine/development.js'
import { PARTS_PACKAGE_PRICE } from '../engine/data/suppliers.js'
import { money, plural, teamColor } from './format.js'
import { Meter, Pips, TeamName } from './parts.jsx'

export default function TeamTab({ game, act }) {
  const team = game.teams[PLAYER]
  const f = game.org.facilities
  const pre = game.phase === 'preseason'
  const canInHouse = f.designOffice.level >= 3 && f.factory.level >= 3
  const mine = game.suppliers[team.supplier]
  const by = (a, b, d = 0) => { const x = +(a - b).toFixed(d); return x === 0 ? null : <span className={x > 0 ? 'good' : 'bad'}> {x > 0 ? '+' : '−'}{Math.abs(x).toFixed(d)}</span> }
  return (
    <div>
      <h2>Power unit</h2>
      <p className="muted">{pre ? 'Suppliers can be changed until the season starts.' : 'Suppliers can be changed in pre-season.'} Ratings and prices drift each winter, and weaker suppliers tend to catch up.</p>
      <div className="cards">
        {Object.values(game.suppliers).sort((a, b) => b.power - a.power).map((s) => {
          const on = s.id === team.supplier
          const users = Object.values(game.teams).filter((t) => t.supplier === s.id && t.id !== PLAYER)
          const short = game.reputation < s.minReputation
          return (
            <div key={s.id} className={`card supplier${on ? ' is-mine' : ''}`} style={{ '--tc': teamColor(game, s.worksTeam) }}>
              <div className="card-top"><h3>{s.name}</h3>{on ? <span className="chip ok">Your supplier</span> : <span>{money(s.price, 0)} <span className="muted small">a season</span></span>}</div>
              <div className="dept-row"><span className="muted">Power</span><b>{(s.power - 1).toFixed(0)}{!on && by(s.power, mine.power)}</b><Meter value={(s.power - 61) / 40} label={`Power ${(s.power - 1).toFixed(0)}`} /></div>
              <div className="dept-row"><span className="muted">Reliability</span><b>{s.reliability.toFixed(0)}{!on && by(s.reliability, mine.reliability)}</b><Meter value={(s.reliability - 60) / 40} label={`Reliability ${s.reliability.toFixed(0)}`} /></div>
              <p className="small supplier-users">{users.map((t) => <TeamName key={t.id} game={game} id={t.id} />)}</p>
              <div className="card-end">{on ? <span className="muted">{money(s.price, 0)} a season</span> : <><button disabled={!pre || short} onClick={() => act((g) => changeSupplier(g, s.id))}>Switch</button>{short && <span className="muted small">Wants reputation {s.minReputation}; yours is {game.reputation.toFixed(0)}</span>}</>}</div>
            </div>
          )
        })}
      </div>

      <h2>Your own parts</h2>
      <div className="panel">
        <p>
          {game.partsPackage
            ? <>You buy parts from {game.teams[mine.worksTeam].name} for <b>{money(PARTS_PACKAGE_PRICE, 0)}</b> a season. It adds 15% to mechanical design work and keeps Chassis from falling below 45, but Chassis cannot pass <b>{chassisCap(game).toFixed(0)}</b>.</>
            : <>You make your own parts, so nothing holds Chassis back. The bought-in package costs {money(PARTS_PACKAGE_PRICE, 0)} a season, adds 15% to mechanical design work, and limits Chassis to 8 below the supplier's own car.</>}
        </p>
        {game.partsPackage && (
          <dl className="facts">
            {[['designOffice', 'Design Office'], ['factory', 'Factory']].map(([id, name]) => <div key={id}><dt>{name}</dt><dd><Pips level={f[id].level} /></dd><small className={f[id].level >= 3 ? 'good' : 'muted'}>{f[id].level >= 3 ? '✓ Ready' : `${plural(3 - f[id].level, 'level')} to go`}</small></div>)}
          </dl>
        )}
        {game.partsPackage
          ? <div className="actions"><button disabled={!pre || !canInHouse} onClick={() => act((g) => setPartsPackage(g, false))}>Go in-house</button><span className="muted small">Needs both at level 3{pre ? '' : ', and is decided in pre-season'}</span></div>
          : <button disabled={!pre} onClick={() => act((g) => setPartsPackage(g, true))}>Buy the package again</button>}
      </div>
    </div>
  )
}
