// Checks the pit stop you do yourself (VISUALS.md, V12): the car stops on its
// marks when braked at the line, mistakes cost what they should, nobody can
// get round the rules, and the medals can be won. No drawing, no browser.
import { ARRIVE, BRAKE_AT, EARLY, PIT_MEDALS, SLIP, crewTime, green, newStop, pitMedal, press, stepStop, wanted } from '../src/ui/pit.js'

let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${more ? `  ${more}` : ''}`) }
const dt = 1 / 240
// Small seeds start almost alike, so they are spread out first.
const dice = (k) => { let seed = (k * 104729 * 7919) % 2147483647; return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 } }

// Someone who brakes `off` metres late, needs `react` seconds for each press,
// and may get the first wheel wrong or leave before the light.
function run({ seed = 1, off = 0, react = 0.35, wrong = false, early = false, brake = true } = {}) {
  const s = newStop(dice(seed))
  let since = 0
  let slipped = !wrong
  let jumped = !early
  const said = []
  while (s.phase !== 'out' && s.t < 60) {
    const what = stepStop(s, dt)
    if (what) said.push(what)
    if (s.phase === 'in') { if (brake && !s.braking && s.x >= BRAKE_AT + off) said.push(press(s, 'brake')); continue }
    const next = wanted(s)
    since = next !== null || green(s) || (!jumped && s.next > 3) ? since + dt : 0
    if (since < react || s.locked > 0) continue
    if (next !== null) { const it = slipped ? next : (next + 1) % 4; slipped = true; const got = press(s, it); said.push(got); since = 0 } else if (!jumped && s.next > 3) { jumped = true; said.push(press(s, 'go')); since = 0 } else if (green(s)) said.push(press(s, 'go'))
  }
  return { s, said }
}

const clean = Array.from({ length: 20 }, (_, k) => run({ seed: k + 1 }))
check('braking at the line stops the car on its marks', clean.every(({ s, said }) => said.includes('perfect') && Math.abs(s.off) < 0.35), `off by ${Math.max(...clean.map(({ s }) => Math.abs(s.off))).toFixed(2)} m at most`)
check('a clean stop loses nothing', clean.every(({ s }) => s.lost === 0))
check('all four wheels are done, in the order asked', clean.every(({ s }) => s.done.every((x) => x !== null) && s.order.every((w, i) => i === 0 || s.done[w] > s.done[s.order[i - 1]])))
check('the order changes from stop to stop', new Set(clean.map(({ s }) => s.order.join(''))).size > 8)
const times = [0.2, 0.3, 0.4, 0.6].map((react) => run({ react }).s.time)
check('quicker hands make a quicker stop', times.every((t, i) => i === 0 || t > times[i - 1]), times.map((t) => t.toFixed(2)).join(', '))
check('gold can be won, but not by anyone', pitMedal(times[1]) === 'gold' && pitMedal(times[2]) !== 'gold' && pitMedal(times[3]) !== 'silver')
const late = run({ off: 3 })
check('stopping long costs time', late.s.off > 2 && late.s.lost > 0.3 && late.s.time > run().s.time + 0.3, `${late.s.off.toFixed(1)} m long, ${late.s.lost.toFixed(2)} s lost`)
const never = run({ brake: false })
check('a car nobody brakes still stops, too far on', never.s.off > 2 && never.s.off < 5)
const slip = run({ wrong: true })
check('a wrong wheel costs time', slip.said.includes('wrong') && slip.s.lost >= SLIP && slip.s.time > run().s.time + SLIP * 0.9)
const jump = run({ early: true, react: 0.2 })
check('leaving before the light costs time', jump.said.includes('early') && jump.s.time > run({ react: 0.2 }).s.time + EARLY * 0.4)
const s = newStop(dice(3))
check('nothing can be pressed out of turn', press(s, 2) === null && press(s, 'go') === null && s.x === ARRIVE && !s.braking)
const again = run().s
const time = again.time
check('nothing changes once the car has gone', press(again, 'go') === null && press(again, 1) === null && again.time === time)
check('the medals and the crew are in the same range as the game', PIT_MEDALS.every(([, k], i) => i === 0 || k > PIT_MEDALS[i - 1][1]) && crewTime(100) > 2.4 && crewTime(100) < crewTime(50) && crewTime(50) < 3.6, `crew of 50: ${crewTime(50).toFixed(2)} s`)
console.log(failed ? `\n${failed} of the checks FAILED` : '\nAll checks passed')
process.exit(failed ? 1 : 0)
