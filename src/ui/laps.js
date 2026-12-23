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
