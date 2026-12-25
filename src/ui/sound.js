// The sound of the game, made in code: engines, crowd, rain, and the short
// sounds that go with what happens. Nothing is recorded and nothing is loaded.
// One player for the whole page; the screens tell it what they are showing.

const KEY = 'uf1-sound'
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { return {} } }

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))

// White noise, two seconds to loop. Its own generator: the same every time.
function noise(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const d = b.getChannelData(0)
  let s = 22695477
  for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; d[i] = s / 2147483648 }
  return b
}

// The engine note for a speed: pitch climbs through each gear and drops at the change.
export function engineNote(kmh, gears) {
  const x = clamp((kmh - 40) / 310, 0, 1)
  if (!gears) return 90 + 200 * x
  const g = Math.min(gears - 1, Math.floor(x * gears))
  return (105 + 95 * (g / Math.max(1, gears - 1))) * (0.95 + 0.42 * (x * gears - g))
}

// Everything that makes a noise, wired to `out`. Works on a live page and
// offline (which is how it is checked: tests cannot listen).
export function buildSound(ctx, out) {
  const hiss = noise(ctx)
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g }
  const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n }
  const loop = (to, rate = 1) => { const n = ctx.createBufferSource(); n.buffer = hiss; n.loop = true; n.playbackRate.value = rate; n.connect(to); n.start(); return n }

  // The car being followed.
  const engine = gain(0, out)
  const tone = filter('lowpass', 900, 0.9, engine)
  const drive = ctx.createWaveShaper()
  drive.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 2.2))
  drive.connect(tone)
  const voices = [['sawtooth', 1.6, 0.34], ['sawtooth', 1.61, 0.26], ['square', 0.8, 0.14], ['sawtooth', 2.4, 0.14]].map(([type, k, v]) => {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = 100 * k
    o.connect(gain(v, drive))
    o.start()
    return [o, k]
  })
  const wind = gain(0, out)
  loop(filter('bandpass', 1400, 0.5, wind))
  // The rest of the field, somewhere round the circuit: a low drone that swells and falls.
  const field = gain(0, out)
  const far = filter('lowpass', 420, 0.7, field)
  for (const f of [87, 101, 118, 134]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(gain(0.12, far)); o.start() }
  const swell = ctx.createOscillator()
  swell.frequency.value = 0.23
  swell.connect(gain(90, far.frequency))
  swell.start()
  const crowd = gain(0, out)
  loop(filter('bandpass', 850, 0.7, crowd), 0.7)
  const skid = gain(0, out)
  loop(filter('bandpass', 1250, 5, skid), 1.3)
  const rain = gain(0, out)
  loop(filter('highpass', 2200, 0.4, rain))

  const to = (param, v, tau) => param.setTargetAtTime(v, ctx.currentTime, tau)
  const beep = (t, f, len, vol, type = 'sine', slide = f) => {
    const g = gain(0, out)
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    o.frequency.linearRampToValueAtTime(slide, t + len)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.01)
    g.gain.setValueAtTime(vol, t + Math.max(0.011, len - 0.04))
    g.gain.linearRampToValueAtTime(0, t + len)
    o.connect(g)
    o.start(t)
    o.stop(t + len + 0.02)
    o.onended = () => g.disconnect()
  }
  const burst = (t, f, q, len, vol, rise = 0.01) => {
    const g = gain(0, out)
    const n = ctx.createBufferSource()
    n.buffer = hiss
    n.loop = true
    n.connect(filter('bandpass', f, q, g))
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol, t + rise)
    g.gain.exponentialRampToValueAtTime(0.0006, t + len)
    n.start(t, (f % 170) / 100)
    n.stop(t + len + 0.02)
    n.onended = () => g.disconnect()
  }
  const cheer = (t, vol, len) => { burst(t, 900, 0.8, len, vol, len * 0.2); burst(t, 1700, 1.1, len * 0.9, vol * 0.5, len * 0.25) }

  const CUES = {
    // The start: a beep for each light as it comes on (see .lights in styles.css), then away.
    lights: (t) => { for (const s of [0.3, 0.76, 1.22, 1.68, 2.15]) beep(t + s, 440, 0.16, 0.16); beep(t + 2.6, 880, 0.5, 0.16); cheer(t + 2.6, 0.5, 3) },
    radio: (t) => { burst(t, 2600, 2, 0.09, 0.4); beep(t + 0.05, 1250, 0.07, 0.15, 'square'); beep(t + 0.14, 1250, 0.07, 0.15, 'square') },
    sc: (t) => { for (const s of [0, 0.42]) { beep(t + s, 740, 0.2, 0.24, 'triangle'); beep(t + s + 0.2, 554, 0.2, 0.24, 'triangle') } },
    pit: (t) => { for (const s of [0, 0.34]) for (let i = 0; i < 7; i++) burst(t + s + i * 0.028, 3100, 4, 0.03, 0.9, 0.003) },
    gun: (t) => { for (let i = 0; i < 9; i++) burst(t + i * 0.024, 3300 + i * 60, 4, 0.03, 0.8, 0.003); burst(t + 0.24, 1500, 3, 0.05, 0.7, 0.003) },
    drop: (t) => { burst(t, 260, 1, 0.14, 0.9, 0.003); beep(t, 1046, 0.12, 0.14, 'square') },
    bad: (t) => { beep(t, 196, 0.24, 0.16, 'triangle'); beep(t + 0.22, 147, 0.5, 0.16, 'triangle') },
    good: (t) => { [523, 659, 784].forEach((f, i) => beep(t + i * 0.1, f, 0.22, 0.1, 'triangle')) },
    hit: (t) => { burst(t, 190, 0.8, 0.35, 1.1, 0.004); burst(t, 2400, 1.5, 0.16, 0.5, 0.003) },
    cheer: (t) => cheer(t, 0.55, 3.2),
    win: (t) => { [523, 659, 784, 1047].forEach((f, i) => beep(t + i * 0.13, f, i === 3 ? 0.7 : 0.18, 0.11, 'triangle')); cheer(t + 0.2, 0.8, 5) },
  }
  let last = 0
  return {
    // What is on screen: `kmh` of the car followed (null for none), how `near`
    // it is (0 to 1), the playback's speed, `wet`, `crowd` (0 to 1), `cars` running, and `skid` (0 to 1) for tyres sliding.
    show({ kmh = null, near = 0, play = 1, wet = false, crowd: people = 0, cars = 0, skid: slide = 0 }) {
      const on = kmh != null
      // Played fast, gears would chatter: fewer of them, then none.
      const gears = play <= 0.5 ? 8 : play <= 1 ? 5 : 0
      if (on) {
        const f = engineNote(kmh, gears)
        for (const [o, k] of voices) to(o.frequency, f * k, 0.025)
        const pulling = kmh >= last - 0.4
        to(tone.frequency, (pulling ? 1500 : 700) + 6 * kmh, 0.05)
        to(engine.gain, near * (pulling ? 0.3 : 0.17), 0.05)
        to(wind.gain, near * near * 0.1 * (kmh / 300) ** 2, 0.08)
        last = kmh
      } else { to(engine.gain, 0, 0.12); to(wind.gain, 0, 0.12) }
      to(field.gain, cars ? 0.05 + 0.13 * Math.min(1, cars / 20) * (1 - near * 0.6) : 0, 0.3)
      to(crowd.gain, 0.02 + 0.16 * people, 0.25)
      to(rain.gain, wet ? 0.05 : 0, 0.5)
      to(skid.gain, 0.5 * slide, 0.04)
    },
    hush() { for (const g of [engine, wind, field, crowd, rain, skid]) to(g.gain, 0, 0.15) },
    cue(name, delay = 0) { CUES[name]?.(ctx.currentTime + 0.02 + delay) },
  }
}

// ---- The page's player ----

const saved = typeof localStorage === 'undefined' ? {} : read()
let settings = { on: saved.on !== false, volume: saved.volume ?? 0.6 }
let ctx = null
let master = null
let rig = null
const watchers = new Set()

function wake() {
  if (!settings.on || typeof window === 'undefined') return
  if (!ctx) {
    const Ctx = window.AudioContext ?? window.webkitAudioContext
    if (!Ctx) return
    try {
      ctx = new Ctx()
      master = ctx.createGain()
      master.gain.value = settings.volume
      const limit = ctx.createDynamicsCompressor()
      limit.connect(ctx.destination)
      master.connect(limit)
      rig = buildSound(ctx, master)
    } catch { ctx = null; return }
  }
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {})
}

// Browsers allow sound only after a tap or a key.
if (typeof window !== 'undefined') {
  for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, wake, { capture: true, passive: true })
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend(); else wake() })
}

export const sound = {
  get: () => settings,
  watch: (fn) => { watchers.add(fn); return () => watchers.delete(fn) },
  set(change) {
    settings = { ...settings, ...change }
    try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* not kept: fine */ }
    if (settings.on) wake()
    else rig?.hush()
    if (master) master.gain.setTargetAtTime(settings.on ? settings.volume : 0, ctx.currentTime, 0.03)
    for (const fn of watchers) fn()
  },
  show: (what) => { if (settings.on) rig?.show(what) },
  hush: () => rig?.hush(),
  cue: (name, delay) => { if (settings.on && ctx?.state === 'running') rig?.cue(name, delay) },
}
