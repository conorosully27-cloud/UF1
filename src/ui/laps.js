import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// A clock for watching a lap: from 0 to `length` seconds of real time each
// time `key` changes to something new (null: stopped). Returns the time, or null.
export function useRun(key, length) {
  const [run, setRun] = useState({ key: null, t: 0 })
  useEffect(() => {
    if (key == null) return undefined
    let raf
    let last = performance.now()
    let t = 0
    setRun({ key, t })
    const tick = (now) => {
      t += Math.min(0.1, (now - last) / 1000)
      last = now
      setRun({ key, t })
      if (t < length) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [key, length])
  return key != null && run.key === key ? run.t : null
}

// Slides the rows of a list to their new places when its order changes.
// Rows carry `data-row`; `order` is the order as a string.
export function useSlide(order) {
  const list = useRef(null)
  const tops = useRef({})
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const now = {}
    for (const row of el.querySelectorAll('[data-row]')) {
      const id = row.dataset.row
      now[id] = row.offsetTop
      const by = (tops.current[id] ?? now[id]) - now[id]
      if (by && !still) row.animate?.([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' })
    }
    tops.current = now
  }, [order])
  return list
}

const CLIP_SECONDS_A_LAP = 13 // highlights play at under half speed

// Watching a finished race again: its highlights, clip by clip, or the race
// from any lap on. `frames` are the laps kept for playback.
export function useReplay(frames, clips, lapSeconds) {
  const [at, setAt] = useState(null) // { i: clip, or null for the race itself; lap; p }
  const [playing, setPlaying] = useState(false)
  const speedRef = useRef(1)
  useEffect(() => {
    if (!playing) return undefined
    let raf
    let last = performance.now()
    const tick = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      setAt((a) => {
        if (!a) return a
        if (a.i !== null) {
          const p = a.p + dt / CLIP_SECONDS_A_LAP
          if (p < clips[a.i].to) return { ...a, p }
          return a.i + 1 < clips.length ? { i: a.i + 1, lap: clips[a.i + 1].lap, p: clips[a.i + 1].from } : null
        }
        const p = a.p + (dt * speedRef.current) / lapSeconds
        if (p < 1) return { ...a, p }
        return a.lap + 1 < frames.length ? { i: null, lap: a.lap + 1, p: 0 } : null
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, clips, frames, lapSeconds])
  const clip = at && at.i !== null ? clips[at.i] : null
  const show = (i) => setAt({ i, lap: clips[i].lap, p: clips[i].from })
  return {
    on: !!at, playing: !!at && playing, setPlaying, clip, i: at?.i ?? null, p: at?.p ?? 0,
    frame: at ? frames.find((f) => f.lap === at.lap) : null,
    setSpeed: (x) => { speedRef.current = x },
    start: () => { show(0); setPlaying(true) },
    next: () => { if (at.i + 1 < clips.length) show(at.i + 1); else setAt(null) },
    seek: (lap) => { setAt({ i: null, lap, p: 0 }); setPlaying(true) },
    stop: () => setAt(null),
  }
}
