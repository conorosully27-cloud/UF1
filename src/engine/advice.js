// What deserves the player's attention, and what a building would change.
// Nothing here changes the game: it only reads it (DESIGN.md 5.13).

import { PLAYER, ROUNDS, clone, clock, playerDrivers } from './core.js'
import { money } from './util.js'
import { FACILITIES, FACILITY_COST, ROLES, TUNNEL_RENT, headcountCap, engineerCount, cfdMultiplier, skillTarget, playerOps } from './org.js'
import { cashAhead, headCost, inOverdraft, merchandise, roundsLeft } from './economy.js'
import { AREAS, chassisCap, plannedSpendPerRound, projectCost, rollWidth } from './development.js'
import { TIERS, freeSlots, slotTiers } from './sponsors.js'
import { factoryLoad } from './outlook.js'

const CUSHION = 1.5 // £m: with less than this, one race with a crash or two can put the team in the red
const SPARE = 3 // £m to keep back before suggesting that money be spent
const BETTER = 8 // rating points that make a new key-staff member worth suggesting
const BACKLOG = 4 // rounds of work waiting for the factory that make the queue worth mentioning
const LIST = 4 // tips fill the list up to this length; warnings always show

// Things to look at, warnings first: { id, level: 'warn' | 'tip', text, tab, action }.
export function todo(game) {
  const items = []
  const add = (level, id, tab, action, text) => items.push({ id, level, tab, action, text })
  const o = game.org
  const cash = cashAhead(game, plannedSpendPerRound(game))
  const low = Math.min(game.finance.cash, ...cash)
  const red = inOverdraft(game)
  const frozen = game.finance.austerity > 0

  if (!red && low < 0) {
    const n = cash.findIndex((c) => c < 0) + 1
    add('warn', 'cash', 'finance', 'Finance', `Cash is on course to drop below zero ${n === 1 ? 'at the next race' : `in ${n} rounds`}, reaching ${money(low)}. Ease off upgrades, or bank more of the design work.`)
  } else if (!red && low < CUSHION) {
    add('warn', 'cash', 'finance', 'Finance', `Money is tight: cash is due to get as low as ${money(low)}, and the forecast leaves out crash damage, which can cost about £1m a race.`)
  }
  if (game.confidence < 30) add('warn', 'owner', 'targets', 'Targets', `Owner confidence is down to ${game.confidence.toFixed(0)}. At zero an investor steps in.`)

  const market = Math.max(0, ...playerDrivers(game).map((d) => d.marketability))
  for (const tier of Object.keys(TIERS)) {
    const free = freeSlots(game, tier)
    const offers = game.sponsors.offers.filter((x) => x.tier === tier && x.demand <= market)
    if (free <= 0 || !offers.length) continue
    const label = TIERS[tier].label.toLowerCase()
    const last = Math.min(...offers.map((x) => x.expires)) - clock(game) <= 1
    add('warn', `sponsor-${tier}`, 'commercial', 'Sponsors', `${free === 1 ? `A ${label} sponsor slot is` : `${free} ${label} sponsor slots are`} empty, with ${offers.length === 1 ? 'an offer' : `${offers.length} offers`} on the table${last ? ', one of them about to lapse' : ''}.`)
  }

  const dev = game.dev
  for (const pool of ['aero', 'mech']) {
    const who = pool === 'aero' ? 'The aero designers have' : 'The mechanical designers have'
    if (dev.nextYearShare >= 100 || dev.queues[pool].length) continue
    if (!dev.repeat[pool]) add('tip', `idle-${pool}`, 'car', 'Car', `${who} no upgrade to work on, so all their work goes into next year's car.`)
    else if (dev.repeat[pool].area === 'chassis' && game.teams[PLAYER].car.chassis >= chassisCap(game) - 0.05) {
      add('tip', `capped-${pool}`, 'car', 'Car', `${AREAS.chassis.label} has reached the limit of the bought-in parts, so the repeating upgrade has stopped. Pick another area.`)
    }
  }

  const load = factoryLoad(game)
  if (load.rounds > BACKLOG) add('tip', 'backlog', 'car', 'Car', `Finished designs wait about ${Math.round(load.rounds)} rounds for the factory. More people in Manufacturing would clear them, or bank more design work for next year.`)

  if (game.phase === 'preseason' && game.partsPackage && o.facilities.designOffice.level >= 3 && o.facilities.factory.level >= 3) {
    add('tip', 'inhouse', 'team', 'Power unit', 'The Design Office and Factory are big enough to make your own parts, which lifts the limit on Chassis.')
  }

  const spare = red || frozen ? 0 : low - SPARE
  const open = Object.values(o.facilities).filter((f) => f.level < 5)
  if (open.length && !Object.values(o.facilities).some((f) => f.building)) {
    const cost = Math.min(...open.map((f) => FACILITY_COST[f.level]))
    if (spare > cost) add('tip', 'build', 'hq', 'Staff and HQ', `Nothing is being built, and the budget has room for it: an upgrade starts at ${money(cost)}.`)
  }
  const room = headcountCap(o, 'aero') - engineerCount(o)
  if (room >= 5 && spare > 5 * headCost(o.staff.aero) * roundsLeft(game) / ROUNDS) add('tip', 'room', 'hq', 'Staff and HQ', `The Design Office has room for ${room} more engineers.`)
  const better = game.staffMarket
    .filter((c) => game.reputation >= c.minReputation && c.rating >= o.keyStaff[c.role].rating + BETTER && c.buyout + c.salary < spare && !o.arrivals.some((a) => a.role === c.role))
    .sort((a, b) => (b.rating - o.keyStaff[b.role].rating) - (a.rating - o.keyStaff[a.role].rating))[0]
  if (better) add('tip', 'staff', 'hq', 'Staff and HQ', `${better.name} (${better.rating}) would join as ${ROLES[better.role]}; yours is rated ${o.keyStaff[better.role].rating}.`)

  const warnings = items.filter((x) => x.level === 'warn')
  return [...warnings, ...items.filter((x) => x.level === 'tip').slice(0, Math.max(0, LIST - warnings.length))]
}

// What the next level of a facility changes, as short phrases, worked out by
// comparing the team as it is with the team one level up.
export function nextLevel(game, id) {
  const now = game.org.facilities[id].level
  if (now >= 5) return []
  const up = { ...game, org: clone(game.org) }
  up.org.facilities[id].level = now + 1
  const out = []
  const step = (label, f, show) => {
    const a = f(game)
    const b = f(up)
    if (Math.abs(a - b) > 1e-9) out.push(`${label} ${show(a)} → ${show(b)}`)
  }
  const whole = (x) => x.toFixed(0)
  const share = (x) => `±${Math.round(x * 100)}%`
  step('Aero work', (g) => cfdMultiplier(g.org), (x) => `×${x.toFixed(2)}`)
  step('Room for engineers', (g) => headcountCap(g.org, 'aero'), whole)
  step('Room in Manufacturing', (g) => headcountCap(g.org, 'manufacturing'), whole)
  step('Room in the Race Team', (g) => headcountCap(g.org, 'raceTeam'), whole)
  step('Room in Commercial', (g) => headcountCap(g.org, 'commercial'), whole)
  for (const [dept, label] of [['aero', 'Aero'], ['mech', 'Mechanical'], ['manufacturing', 'Manufacturing'], ['raceTeam', 'Race Team'], ['commercial', 'Commercial']]) step(`${label} skill heads for`, (g) => skillTarget(g.org, dept), whole)
  step('Aero upgrades vary by', (g) => rollWidth(g, 'aero'), share)
  step('Mechanical upgrades vary by', (g) => rollWidth(g, 'mech'), share)
  step('Minor upgrade', (g) => projectCost(g, 'minor', false), (x) => money(x, 2))
  step('Strategy', (g) => playerOps(g.org).strategy, whole)
  step('Pit crew', (g) => playerOps(g.org).pit, whole)
  step('Setup', (g) => playerOps(g.org).setup, whole)
  step('Merchandise', merchandise, (x) => money(x, 2))
  const slots = slotTiers(game).slice()
  for (const t of slotTiers(up)) {
    const i = slots.indexOf(t)
    if (i >= 0) slots.splice(i, 1)
    else out.push(`One more ${TIERS[t].label.toLowerCase()} sponsor`)
  }
  if (id === 'windTunnel' && now === 0) out.push(`Saves ${money(TUNNEL_RENT * ROUNDS)} a season in rent`)
  if (id === 'academy') out.push(now === 0 ? 'Takes on juniors, up to 2' : `Up to ${now + 2} juniors, with more promise`)
  if ((id === 'designOffice' || id === 'factory') && now === 2 && game.partsPackage) out.push(`Half of what making your own parts needs (${FACILITIES[id === 'factory' ? 'designOffice' : 'factory'].name} level 3 too)`)
  return out
}
