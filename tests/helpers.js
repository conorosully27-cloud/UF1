// What the checks share: the test team, counting passes and failures, and
// the closing summary.

import { newGame } from '../src/engine/game.js'

// A new team to test with: decisions and targets off, unless asked for.
export const testGame = (seed, extra = {}) => newGame({ seed, teamName: 'Test GP', supplier: 'ferrari', driverIds: ['herta', 'doohan'], options: { decisions: false, targets: false }, ...extra })

let failures = 0
export function check(name, ok, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}

export const expectThrow = (fn) => { try { fn(); return false } catch { return true } }

// Prints how it went and ends the check, with an exit code for tests/run.js.
export function summarize(what = 'checks') {
  console.log(failures ? `\n${failures} of the ${what} FAILED` : `\nAll ${what} passed`)
  process.exit(failures ? 1 : 0)
}
