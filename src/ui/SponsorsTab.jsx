import React from 'react'
import { PLAYER, clock, playerDrivers } from '../engine/core.js'
import { TIERS, SHAPES, slotTiers, freeSlots, acceptOffer, endDeal } from '../engine/sponsors.js'
import { merchandise } from '../engine/economy.js'
import { dealOutlook } from '../engine/outlook.js'
import { hashString } from '../engine/rng.js'
import { money, plural, teamColor } from './format.js'
import { PromiseLine } from './parts.jsx'

const INKS = ['#2f6fed', '#0f9d76', '#c2410c', '#7c3aed', '#be185d', '#0e7490', '#a16207', '#475569']

// A made-up mark for a made-up company: its initials on a colour of its own.
function Logo({ name, size = 48 }) {
  const h = hashString(`logo|${name}`)
  const initials = name.split(/[\s&]+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('')
  const shape = [<rect key="s" width="48" height="48" rx="10" />, <circle key="s" cx="24" cy="24" r="24" />, <path key="s" d="M24 0 48 13v22L24 48 0 35V13Z" />][(h >> 4) % 3]
  return <svg className="logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true"><g fill={INKS[h % INKS.length]}>{shape}</g><text x="24" y="31" textAnchor="middle" fill="#fff">{initials}</text></svg>
}

function Deal({ game, act, d }) {
  const look = dealOutlook(game, d)
  const last = d.seasonsLeft <= 1
  return (
    <div className="card deal">
      <div className="deal-top"><Logo name={d.name} /><div><span className="muted small">{TIERS[d.tier].label} sponsor</span><h3>{d.name}</h3></div><p><b>{money(d.fee, 2)}</b><span className="muted small">a season</span></p></div>
      {d.target ? <><p>{d.target.label} for <b>{money(d.bonus, 2)}</b> more</p><PromiseLine p={look.promise} /></> : <p className="muted">A flat fee, with nothing to prove.</p>}
      <div className="deal-end">
        <span className={`small ${last && look.today < 50 ? 'bad' : 'muted'}`}>
          {last ? `Last season of the deal. If it ended today they would ${look.today >= 50 ? 'offer to renew' : 'leave'}` : `${plural(d.seasonsLeft, 'season')} left`} · satisfaction {d.satisfaction.toFixed(0)}
        </span>
        <button className="ghost" onClick={() => { if (window.confirm(`End the deal with ${d.name}? There is a buy-out cost.`)) act((g) => endDeal(g, d.id)) }}>End</button>
      </div>
    </div>
  )
}

function Offer({ game, act, o }) {
  const free = freeSlots(game, o.tier) > 0
  const market = Math.max(0, ...playerDrivers(game).map((d) => d.marketability))
  const short = o.demand > market
  const left = o.expires - clock(game)
  return (
    <div className="panel offer-card">
      <div className="deal-top"><Logo name={o.name} /><div><span className="muted small">{TIERS[o.tier].label} sponsor{o.renewal ? ', wants to renew' : ''}</span><h3>{o.name}</h3></div><p><b>{plural(o.seasons, 'season')}</b><span className={`small ${left <= 1 ? 'bad' : 'muted'}`}>open for {plural(left, 'round')}</span></p></div>
      {!free && <p className="chip">No free {TIERS[o.tier].label.toLowerCase()} slot</p>}
      {o.demand > 0 && <p className={`chip ${short ? 'no' : 'ok'}`}>Wants a driver with Marketability {o.demand}{short ? `: your best is ${market}` : ''}</p>}
      <div className="shapes">
        {Object.entries(SHAPES).map(([id, sh]) => (
          <div key={id}>
            <h4>{sh.label}</h4>
            <p><b>{money(o.value * sh.fee, 2)}</b> <span className="muted small">a season, whatever happens</span></p>
            <p className="shape-bonus">{sh.bonus ? <><b className="good">+{money(o.value * sh.bonus, 2)}</b> <span className="small">{o.targets[id].label}</span></> : <span className="muted small">No bonus and no target</span>}</p>
            <button disabled={!free || short} onClick={() => act((g) => acceptOffer(g, o.id, id))}>Sign</button>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function CommercialTab({ game, act }) {
  const s = game.sponsors
  const slots = slotTiers(game)
  const open = Object.keys(TIERS).flatMap((t) => Array.from({ length: Math.max(0, freeSlots(game, t)) }, (_, i) => ({ t, key: `${t}${i}` })))
  const fees = s.deals.reduce((t, d) => t + d.fee, 0)
  const bonuses = s.deals.reduce((t, d) => t + (d.bonus || 0), 0)
  return (
    <div style={{ '--tc': teamColor(game, PLAYER) }}>
      <h2>Sponsors</h2>
      <dl className="facts">
        <div><dt>Fees this season</dt><dd>{money(fees, 1)}</dd></div>
        <div><dt>Bonuses to play for</dt><dd>{money(bonuses, 1)}</dd></div>
        <div><dt>Merchandise</dt><dd>{money(merchandise(game), 1)}</dd></div>
        <div><dt>Slots filled</dt><dd>{slots.length - open.length} <small>of {slots.length}</small></dd></div>
      </dl>
      <div className="cards">
        {s.deals.slice().sort((a, b) => b.fee - a.fee).map((d) => <Deal key={d.id} game={game} act={act} d={d} />)}
        {open.map(({ t, key }) => <div key={key} className="card is-empty"><b>Empty {TIERS[t].label.toLowerCase()} slot</b><span className="muted small">{s.offers.some((o) => o.tier === t) ? 'There is an offer for it below' : 'No offers for it yet'}</span></div>)}
      </div>
      <p className="muted">A sponsor renews at a satisfaction of 50 or more when the deal ends. Meeting the target adds 12, missing it costs 10, and finishing above or below last year's position moves it by 3 a place. A bigger Commercial Centre opens more slots.</p>

      <h2>Offers</h2>
      {s.offers.length === 0 && <p className="muted">No offers on the table. More arrive as the Commercial department grows.</p>}
      {s.offers.map((o) => <Offer key={o.id} game={game} act={act} o={o} />)}
    </div>
  )
}
