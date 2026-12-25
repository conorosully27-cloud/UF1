// A pit stop you do yourself: the rules and the clock (PitStop.jsx shows it).
// Brake the car on to its marks, do the four wheels in the order they light up,
// and send it when the light goes green. It changes nothing in the game.

export const CORNERS = ['rl', 'fl', 'rr', 'fr'] // far side first: rear left, front left, rear right, front right
export const ARRIVE = -34 // metres from the marks where the car comes into view
const SPEED = 16 // metres a second along the pit lane
const BRAKE = 20
export const BRAKE_AT = -(SPEED ** 2) / (2 * BRAKE) // where braking stops the car on its marks
const LATE = -2.6 // past here the car brakes by itself, too late
export const WHEEL = 0.34 // seconds a crew needs for a wheel once told
const LIGHT = 0.42 // from the last wheel to the green light: the car has to come down off the jacks
export const SLIP = 0.3 // what a wrong wheel costs
export const EARLY = 0.6 // and leaving before the light

export const PIT_MEDALS = [['gold', 2.2], ['silver', 2.6], ['bronze', 3.2]]
export const pitMedal = (t) => PIT_MEDALS.find(([, k]) => t <= k)?.[0] ?? null
// The game's own stops: 2.4 s at best, more for a crew with less practice (engine/weekend.js).
export const crewTime = (pit) => 2.4 + 0.8 * (0.25 + (100 - pit) * 0.012)

// `random` gives numbers from 0 to 1, for the order of the wheels.
export function newStop(random = Math.random) {
  const order = [0, 1, 2, 3]
  for (let i = 3; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  return { phase: 'in', t: 0, x: ARRIVE, v: SPEED, braking: false, off: 0, settle: 0, order, next: 0, done: [null, null, null, null], locked: 0, clock: 0, light: Infinity, lost: 0, time: null }
}

// The wheel to do now, or null.
export const wanted = (s) => (s.phase === 'wheels' && s.settle <= 0 && s.next < 4 ? s.order[s.next] : null)
export const green = (s) => s.phase === 'wheels' && s.clock >= s.light

// Moves it on by `dt` seconds and says what happened, if anything.
export function stepStop(s, dt) {
  s.t += dt
  if (s.phase === 'in') {
    if (!s.braking && s.x > LATE) s.braking = true
    if (s.braking) s.v = Math.max(0, s.v - BRAKE * dt)
    s.x += s.v * dt
    if (s.v > 0) return null
    s.phase = 'wheels'
    s.off = s.x
    // The crew step across to wherever the car has stopped.
    s.settle = Math.abs(s.x) < 0.35 ? 0 : Math.min(1.1, (Math.abs(s.x) - 0.35) * 0.24)
    s.lost += s.settle
    return Math.abs(s.x) < 0.35 ? 'perfect' : 'stopped'
  }
  if (s.phase === 'wheels') {
    s.clock += dt
    s.settle = Math.max(0, s.settle - dt)
    s.locked = Math.max(0, s.locked - dt)
    if (s.clock >= s.light && s.clock - dt < s.light) return 'green'
    return null
  }
  if (s.phase === 'out') { s.v += 13 * dt; s.x += s.v * dt }
  return null
}

// What a press does: 'brake', a wheel's number, or 'go'. Says what came of it.
export function press(s, what) {
  if (s.phase === 'in') {
    if (what !== 'brake' && what !== 'go') return null
    if (s.braking || s.x < ARRIVE * 0.8) return null
    s.braking = true
    return 'braking'
  }
  if (s.phase !== 'wheels' || s.locked > 0) return null
  if (typeof what === 'number') {
    if (s.settle > 0 || s.next > 3 || s.done[what] !== null) return null
    if (what !== s.order[s.next]) { s.locked = SLIP; s.lost += SLIP; return 'wrong' }
    s.done[what] = s.clock
    s.next++
    if (s.next === 4) s.light = s.clock + LIGHT
    return 'wheel'
  }
  if (what === 'go' && s.next > 3) {
    if (s.clock < s.light) { s.locked = EARLY; s.light = Math.max(s.light, s.clock + EARLY); s.lost += EARLY; return 'early' }
    s.phase = 'out'
    s.time = s.clock
    return 'gone'
  }
  return null
}
