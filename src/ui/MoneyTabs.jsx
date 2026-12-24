import React from 'react'
import {
  perRound, forecast, projectedCapSpend, COST_CAP, OVERDRAFT, prizeThisSeason, ownerFunding, inOverdraft,
} from '../engine/economy.js'
import { plannedSpendPerRound } from '../engine/development.js'
import { money, pct } from './format.js'
import { CashChart } from './Charts.jsx'
import { Meter } from './parts.jsx'

const LABELS = {
  prize: 'Prize money', sponsors: 'Sponsor fees', backing: 'Driver backing', merchandise: 'Merchandise', owner: 'Owner funding',
  bonuses: 'Sponsor and target bonuses', other: 'Other', workforce: 'Workforce', keyStaff: 'Key staff', drivers: 'Drivers',
  powerUnit: 'Power unit and parts', raceOps: 'Race operations', carBuild: 'Car build', facilities: 'Facilities', development: 'Development',
  damage: 'Crash damage', interest: 'Loan interest (before borrowing was withdrawn)',
}

// Shown while cash is below zero: what is frozen, and how close the investor is.
export function OverdraftNotice({ game }) {
  const f = game.finance
  const deep = f.cash < OVERDRAFT
  return (
    <div className="err">
      <b>In the red: {money(f.cash, 2)}.</b> No new spending can start until cash is back above zero; running costs carry on, and designers bank their work for free.
      {deep
        ? <> Below {money(OVERDRAFT, 0)}: {f.overdraftRounds >= 1 ? 'still down here after the next race and an investor takes over' : 'two races in a row down here and an investor takes over'}.</>
        : <> Below {money(OVERDRAFT, 0)} after two races in a row brings in an investor.</>}
    </div>
  )
}

export function FinanceTab({ game }) {
  const f = game.finance
  const pr = perRound(game)
  const planned = plannedSpendPerRound(game)
  const sum = (x) => Object.values(x).reduce((t, v) => t + v, 0)
  // Income and costs share one scale, so their bars can be compared.
  const most = Math.max(0.01, ...Object.values(f.season.income), ...Object.values(f.season.costs))
  const ledger = (title, rows, perRoundRows) => (
    <table className="ledger">
      <thead><tr><th>{title}</th><th /><th className="n">This season so far</th><th className="n">Each round now</th></tr></thead>
      <tbody>
        {Object.keys(rows).sort((a, b) => rows[b] - rows[a]).map((k) => <tr key={k}><td>{LABELS[k]}</td><td className="ledger-bar"><Meter value={rows[k] / most} tone={title === 'Costs' ? 'spent' : ''} label={money(rows[k], 2)} /></td><td className="n">{money(rows[k], 2)}</td><td className="n">{perRoundRows[k] !== undefined ? money(perRoundRows[k], 2) : '—'}</td></tr>)}
        <tr><th>Total</th><th /><th className="n">{money(sum(rows), 2)}</th><th className="n">{money(sum(perRoundRows), 2)}</th></tr>
      </tbody>
    </table>
  )
  return (
    <div>
      <h2>Finance</h2>
      <dl className="facts">
        <div><dt>Cash</dt><dd>{money(f.cash, 2)}</dd></div>
        <div><dt>At season end</dt><dd className={forecast(game, planned) < 0 ? 'bad' : ''}>{money(forecast(game, planned), 1)}</dd></div>
        <div><dt>Each round{planned > 0 ? ', with repeating upgrades' : ''}</dt><dd className={pr.net - planned < 0 ? 'bad' : ''}>{money(pr.net - planned, 2)}</dd></div>
        <div><dt>Prize money this season</dt><dd>{money(prizeThisSeason(game))}</dd></div>
        <div><dt>Owner funding</dt><dd>{money(ownerFunding(game))}</dd></div>
        <div><dt>Cost cap</dt><dd>{money(projectedCapSpend(game), 0)} <small>of {money(COST_CAP, 0)}</small></dd></div>
      </dl>
      {inOverdraft(game) && <OverdraftNotice game={game} />}
      <CashChart game={game} planned={planned} />
      <p className="muted">
        The forecast leaves out sponsor bonuses and crash damage. There is no borrowing: cash can dip into an overdraft of up to {money(OVERDRAFT, 0)}, but while
        the team is in the red no new spending can start (upgrades, facilities, hiring, pay rises, buyouts) until cash is back above zero. Two rounds in a row below
        {' '}{money(OVERDRAFT, 0)} brings in an investor, who clears the debt for a permanent 5% of prize money{f.prizeShareLost > 0 ? ` (${pct(f.prizeShareLost)} already signed away)` : ''}.
      </p>
      <div className="row">
        <div>{ledger('Income', f.season.income, pr.income)}</div>
        <div>{ledger('Costs', f.season.costs, pr.costs)}</div>
      </div>

      {f.history.length > 0 && (
        <>
          <h3>Past seasons</h3>
          <table>
            <thead><tr><th>Season</th><th className="n">Income</th><th className="n">Costs</th><th className="n">Cost-cap spend</th><th className="n">Cash at end</th></tr></thead>
            <tbody>{f.history.map((h) => <tr key={h.season}><td>{h.season}</td><td className="n">{money(h.totalIncome)}</td><td className="n">{money(h.totalCosts)}</td><td className="n">{money(h.cap)}</td><td className="n">{money(h.cashEnd)}</td></tr>)}</tbody>
          </table>
        </>
      )}
    </div>
  )
}
