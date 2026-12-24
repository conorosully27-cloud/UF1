import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildCircuit, buildField, buildSafetyCar, buildSpecks, buildRain, disposeScene, trackLine, CAR_LENGTH } from './trackScene.js'
import { onColor } from './format.js'

// The race in 3D (VISUALS.md, V6), loaded only when a 3D view is on screen.
// It is told where the cars are (`scene`, from sceneCars in circuit.js) and
// draws them; nothing here feeds back into the race. The views:
//   circuit  the whole track from above; drag to turn it
//   tv       a director follows the race: your cars, close fights, the leader
//            (or, for a replay, the car the clip is about)
//   car0/1   behind one of your cars
//   grid     along the grid before the start

const MAX_CARS = 26
const SHOT_MS = 9000 // how long the director holds a shot
const half = (deg) => Math.tan((deg * Math.PI) / 360)
const ease = (dt, tau) => 1 - Math.exp(-dt / tau)

export default function Track3D({ trackId, scene: data, wet, speed = 1, view, clip, teams, stand, onFocus, onSlow }) {
  const box = useRef(null)
  const live = useRef(null)
  live.current = { data, view, clip, speed, onFocus, onSlow }
  const garage = teams.join()

  useEffect(() => {
    const el = box.current
    const coarse = window.matchMedia?.('(pointer: coarse)').matches
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    let ratio = Math.min(2, window.devicePixelRatio || 1)
    renderer.setPixelRatio(ratio)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.domElement.style.opacity = 0 // until there is something to see
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const circuit = buildCircuit(trackId, { teams: garage ? garage.split(',') : [], stand, wet })
    const line = trackLine(trackId)
    scene.add(circuit.group)
    scene.fog = circuit.fog
    const haze = { near: scene.fog.near, far: scene.fog.far }
    // The scenery's shadows are drawn once: nothing that casts one ever moves.
    const map = coarse ? 2048 : 4096
    circuit.sun.shadow.mapSize.set(map, map)
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    const field = buildField(MAX_CARS, onColor)
    const safety = buildSafetyCar()
    const spray = wet ? buildSpecks(MAX_CARS * 9, '225,232,240', 2.6, 0.5) : null
    const smoke = buildSpecks(36, '60,62,66', 5, 0.5)
    const rain = wet ? buildRain() : null
    scene.add(field.group, safety.group, smoke)
    if (spray) scene.add(spray)
    if (rain) scene.add(rain.lines)

    const camera = new THREE.PerspectiveCamera(36, 1.6, 1, 2600)
    const controls = new OrbitControls(camera, renderer.domElement)
    Object.assign(controls, { enablePan: false, enableDamping: true, autoRotate: !still, autoRotateSpeed: 0.3, minDistance: 90, maxDistance: 900, maxPolarAngle: Math.PI * 0.44 })
    // It sways from side to side until someone turns it by hand.
    controls.addEventListener('start', () => { controls.autoRotate = false })
    // On a touch screen the view must not catch the page's scrolling.
    if (coarse) { controls.enabled = false; renderer.domElement.style.touchAction = 'auto' }

    // The middle and size of the circuit, for the view of all of it.
    const ends = (list) => [Math.min(...list), Math.max(...list)]
    const [x0, x1] = ends(line.X)
    const [z0, z1] = ends(line.Z)
    const centre = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2)
    let aspect = 1.6
    let height = 300
    const wide = () => {
      camera.fov = 32
      camera.updateProjectionMatrix()
      controls.target.copy(centre)
      // Back away until every part of the circuit is in the picture, with
      // room to sway and for the buttons along the top.
      const tilt = 0.92 // radians down from level
      const v = new THREE.Vector3()
      for (let d = 180; d < 900; d += 12) {
        let fits = true
        for (const sway of [-0.3, 0, 0.3]) {
          camera.position.set(centre.x + Math.sin(sway) * Math.cos(tilt) * d, Math.sin(tilt) * d, centre.z + Math.cos(sway) * Math.cos(tilt) * d)
          camera.lookAt(centre)
          camera.updateMatrixWorld()
          for (let i = 0; i < line.n && fits; i += 12) { v.set(line.X[i], line.Y[i], line.Z[i]).project(camera); fits = Math.abs(v.x) < 0.94 && v.y < 0.8 && v.y > -0.92 }
        }
        if (fits) break
      }
      camera.position.set(centre.x, camera.position.y, centre.z + Math.cos(tilt) * (camera.position.y / Math.sin(tilt)))
    }
    const resize = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h)
      aspect = w / h
      height = h
      camera.aspect = aspect
      camera.updateProjectionMatrix()
      if (live.current.view === 'circuit') wide()
    }
    resize()
    const sizes = new ResizeObserver(resize)
    sizes.observe(el)
    let onScreen = true
    const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting })
    seen.observe(el)

    // ---- Cars ----

    const index = new Map()
    const slot = (id) => { if (!index.has(id)) index.set(id, index.size); return index.get(id) }
    const poses = [] // where each car was drawn last
    const p = {}
    // Moves every car to where the race says it is. Cars take the racing
    // line, and pull out when they are nose to tail.
    const drive = (dt, size) => {
      const used = new Set()
      let ahead = null
      const paired = live.current.data.cars.some((c) => c.ghost)
      for (const car of live.current.data.cars) {
        const i = slot(car.id)
        if (i >= MAX_CARS) continue
        used.add(i)
        const q = (poses[i] ??= { lat: 0, f: car.f, on: false })
        const jump = !q.on || Math.abs(car.f - q.f) > 0.2
        q.v = jump || !dt ? 0 : ((car.f - q.f) * line.length) / dt
        let lat = line.racingLine(car.f)
        if (car.f < 0 && car.f > -0.12 && !car.slow) lat = (Math.round((-car.f - 0.004) / 0.0035) % 2 ? 1.25 : -1.25) // on the grid
        if (car.out) lat = -line.pit * 3.9
        else if (paired) lat = lat * 0.5 + (car.ghost ? 1.1 : -1.1) // two laps shown together, side by side
        else if (!car.pit) {
          const gap = ahead ? (ahead.f - car.f) * line.length : 99
          q.side = gap < CAR_LENGTH * 1.15 && car.f > 0 ? -(ahead.side || 1) : 0
          if (q.side) lat = Math.max(-1.75, Math.min(1.75, lat * 0.4 + q.side * 1.25))
          ahead = { f: car.f, side: q.side }
        }
        q.lat = jump ? lat : q.lat + (lat - q.lat) * ease(dt, 0.18)
        if (car.pit) line.lane(car.f, p)
        else line.place(car.f, q.lat, p)
        // Which way it points: from a little behind to a little in front.
        const b = {}
        const a = {}
        const e = 1.4 / line.length
        if (car.pit) { line.lane(car.f - e, b); line.lane(car.f + e, a) } else { line.place(car.f - e, q.lat, b); line.place(car.f + e, q.lat, a) }
        const l = Math.hypot(a.x - b.x, a.z - b.z) || 1
        Object.assign(q, { on: true, f: car.f, car, x: p.x, y: p.y, z: p.z, hx: (a.x - b.x) / l, hz: (a.z - b.z) / l })
        field.paint(i, car)
      }
      for (const i of index.values()) if (!used.has(i) && poses[i]?.on) { poses[i].on = false; field.hide(i) }
      return size
    }
    const dress = (size) => {
      const { view: now } = live.current
      const px = (n) => (n / height) * 2 * half(camera.fov)
      const first = live.current.data.cars[0]
      for (const [, i] of index) {
        const q = poses[i]
        if (!q?.on) continue
        const d = Math.hypot(camera.position.x - q.x, camera.position.y - q.y, camera.position.z - q.z)
        const close = now !== 'circuit' && d < (now === 'grid' ? 34 : now === 'tv' ? 95 : 60) && d > 9
        const shown = q.car.out ? 0 : q.car.mark ? (d > 9 ? px(now === 'circuit' ? 19 : 22) : 0) : now === 'circuit' ? (q.car === first && !q.car.slow ? px(15) : 0) : close ? px(15) : 0
        field.move(i, q, size * (q.car.mark && now === 'circuit' ? 1.35 : 1), shown)
      }
      field.done()
    }

    // ---- Cameras ----

    // For the start: as far up the road as still has a clear view of the grid.
    let startAt = 0.085
    while (startAt > 0.02) {
      const a = line.place(startAt, line.pit * -4.4)
      const b = line.place(-0.03)
      if (!circuit.blocked({ x: a.x, y: 8, z: a.z }, { x: b.x, y: 1, z: b.z })) break
      startAt -= 0.005
    }

    const look = new THREE.Vector3()
    const from = new THREE.Vector3()
    const goal = { back: 20, up: 9 }
    let shown = null // the view and car the camera is on
    let shot = { at: -1e9, id: null, turn: 0, n: 0 }
    let reach = null
    let lift = 0
    // A point on the circuit averaged over a stretch, so the camera glides.
    const glide = (f, span, pit, out) => {
      let x = 0, y = 0, z = 0
      for (let k = -4; k <= 4; k++) { const q = pit ? line.lane(f + (k * span) / 4, p) : line.place(f + (k * span) / 4, 0, p); x += q.x; y += q.y; z += q.z }
      return out.set(x / 9, y / 9, z / 9)
    }
    const running = () => live.current.data.cars.filter((c) => !c.out && !c.ghost)
    // Who the director shows next: your better car, the closest fight, the leader, your other car.
    const choose = (n) => {
      const cars = running()
      const mine = cars.filter((c) => c.mark)
      let fight = null
      let best = 0.012
      for (let i = 1; i < cars.length; i++) { const g = cars[i - 1].f - cars[i].f; if (!cars[i].pit && !cars[i - 1].pit && g < best) { best = g; fight = cars[i] } }
      return [mine[0], fight, cars[0], mine[1] ?? fight][n % 4] ?? mine[0] ?? cars[0]
    }
    const aim = (ms, dt) => {
      const { view: now, data: d, speed: sp } = live.current
      const cars = d.cars
      let id = null
      if (now === 'circuit' || !cars.length) {
        if (shown !== 'circuit') { wide(); shown = 'circuit' }
        Object.assign(scene.fog, { near: 700, far: 1900 }) // from this high, haze would hide the track
        if (Math.abs(controls.getAzimuthalAngle()) > 0.3 && controls.getAzimuthalAngle() * controls.autoRotateSpeed < 0) controls.autoRotateSpeed *= -1
        controls.update()
        camera.near = 40
        camera.updateProjectionMatrix()
        look.copy(centre)
        live.current.onFocus?.(null)
        return 2.5
      }
      if (now === 'grid') {
        // Slowly up the grid and back, low, looking along the cars.
        const f = -0.052 + 0.025 * Math.sin(ms / 5200)
        glide(still ? -0.02 : f + 0.008, 0.002, false, look)
        line.place(still ? 0.001 : f + 0.028, line.pit * 5.2, p)
        from.set(p.x, 5.5, p.z)
        look.y = 0.6
        camera.fov = 44
        shown = 'grid'
      } else {
        let car = now === 'car0' || now === 'car1' ? cars.find((c) => c.slot === +now[3]) : null
        const tv = !car || car.out
        const field0 = running()
        const start = tv && !live.current.clip?.focus && field0[0] && field0[0].f < 0.07 && field0[0].f > -0.02 && field0.length > 4
        if (tv) {
          // One of your cars in the pits is worth a cut; otherwise shots change on the clock.
          const pit = field0.find((c) => c.mark && c.pit)
          const held = field0.find((c) => c.id === shot.id)
          const { clip: part } = live.current
          if (part) {
            if (shot.clip !== part) {
              const n = shot.n + 1
              shot = { at: ms, id: part.focus, turn: shot.turn + 1.9, n, clip: part, side: null }
              // Every other clip is filmed from beside the track, half way through
              // it, with the camera turning to follow, where there is a clear view.
              if (n % 2 && part.focus && !still) for (const s of [line.pit, -line.pit]) {
                const mid = (part.from + part.to) / 2
                const at = line.place(mid, s * 7.5)
                if (!shot.side && line.distance(at.x, at.z) > 6 && [-0.06, -0.02, 0.03].every((x) => !circuit.blocked({ x: at.x, y: 4.2, z: at.z }, { ...line.place(mid + x), y: 1 }))) shot.side = { x: at.x, y: 4.2 + at.y, z: at.z }
              }
            }
          } else if (pit && shot.id !== pit.id) shot = { at: ms, id: pit.id, turn: ms / 9000, n: shot.n }
          else if (!held || ms - shot.at > SHOT_MS) { const next = choose(shot.n + 1); shot = { at: ms, id: next?.id, turn: shot.turn + 1.9, n: shot.n + 1 } }
          car = (part ? cars : field0).find((c) => c.id === shot.id) ?? field0[0]
        }
        if (!car) return 1
        id = car.id
        const side = tv && !start && live.current.clip && shot.side
        const key = `${now}|${id}|${start}|${live.current.clip ? shot.n : ''}`
        const cut = shown !== key
        shown = key
        const pace = Math.max(0, Math.log2(sp) + 1) // 0 at half speed or slower
        if (start) {
          // The start, from the end of the straight.
          glide(field0[0].f - 0.02, 0.01, false, look)
          line.place(startAt, line.pit * -4.4, p)
          from.set(p.x, 8, p.z)
          camera.fov = 30
        } else if (side) {
          // From beside the track, zooming to keep the car the same size.
          const q = poses[slot(id)]
          look.set(q.x, q.y + 0.6, q.z)
          from.set(side.x, side.y, side.z)
          camera.fov = Math.max(9, Math.min(52, (2 * Math.atan(9 / from.distanceTo(look)) * 180) / Math.PI))
        } else if (tv) {
          // From a helicopter that keeps up with the car and drifts round it.
          const span = car.pit ? 0.004 : 0.008 + 0.004 * pace
          glide(car.f, span, car.pit, look)
          // In the pit lane it hangs over the track, facing the garages.
          const facing = car.pit ? (line.lane(car.f, p), Math.atan2(-line.pit * p.tx, line.pit * p.tz) + 0.45) : shot.turn
          const a = facing + ((ms - shot.at) / 1000) * (still ? 0 : 0.07)
          const r = (car.pit ? 19 : 36) + 13 * pace
          from.set(look.x + Math.cos(a) * r, look.y + (car.pit ? 21 : 15) + 9 * pace, look.z + Math.sin(a) * r)
          camera.fov = 38
        } else {
          // Behind the car: closer and lower the slower the playback.
          const target = { back: car.pit ? 10.5 + 9 * pace : Math.min(...[0, 0.01, 0.025].map((x) => line.behind(car.f + x * Math.min(4, sp), 10.5 + 9 * pace))), up: 3.7 + 4.2 * pace }
          const k = cut ? 1 : ease(dt, 0.6)
          goal.back += (target.back - goal.back) * (cut ? 1 : ease(dt, target.back < goal.back ? 0.05 : 0.5)) // in quickly for a hairpin, out gently after it
          goal.up += (target.up - goal.up) * k
          glide(car.f + (3 + 5 * pace) / line.length, (3 + 4 * pace) / line.length, car.pit, look)
          glide(car.f - goal.back / line.length, (goal.back * 0.4) / line.length, car.pit, from)
          from.y += goal.up
          look.y += 0.9
          camera.fov = 50
        }
        // Climb while a building or a tree hides the car, and come back down after.
        if (tv && !start && !side) {
          if (cut) lift = 0
          const rise = (y) => ({ x: from.x, y: from.y + y, z: from.z })
          if (cut) while (lift < 60 && circuit.blocked(rise(lift), look)) lift += 6
          else lift = Math.max(0, Math.min(60, lift + (circuit.blocked(rise(lift), look) ? 22 : circuit.blocked(rise(lift - 5), look) ? 0 : -9) * dt))
          from.y += lift
        }
        if (cut || !reach) reach = { from: from.clone(), look: look.clone() }
        else if (tv && !start && !side) { const k = ease(dt, 0.12); reach.from.lerp(from, k); reach.look.lerp(look, k); from.copy(reach.from); look.copy(reach.look) }
      }
      Object.assign(scene.fog, haze)
      camera.position.copy(from)
      camera.lookAt(look)
      camera.near = 0.8
      camera.updateProjectionMatrix()
      live.current.onFocus?.(id)
      return Math.max(1, Math.min(1.7, camera.position.distanceTo(look) / 42))
    }

    // ---- Weather and trouble ----

    const specks = (ms) => {
      const cars = live.current.data.cars
      const s = smoke.geometry.attributes.position
      const gone = cars.filter((c) => c.out).slice(0, 2)
      for (let i = 0; i < s.count; i++) {
        const q = gone.length ? poses[slot(gone[i % gone.length].id)] : null
        const t = (ms / 2600 + i / s.count) % 1
        if (q) s.setXYZ(i, q.x + Math.sin(i * 7.3) * t * 2.4 + t * 3, q.y + 0.8 + t * 7, q.z + Math.cos(i * 4.1) * t * 2.4)
        else s.setXYZ(i, 0, -999, 0)
      }
      s.needsUpdate = true
      if (spray) {
        const w = spray.geometry.attributes.position
        let k = 0
        for (const q of poses) for (let j = 0; j < 9; j++, k++) {
          if (k >= w.count) break
          if (!q?.on || q.car.out || q.car.pit || Math.abs(q.v) < 12) { w.setXYZ(k, 0, -999, 0); continue }
          const t = (ms / 380 + j / 9) % 1
          w.setXYZ(k, q.x - q.hx * (2 + t * 6) + Math.sin(j * 5 + k) * t, q.y + 0.5 + t * 1.7, q.z - q.hz * (2 + t * 6) + Math.cos(j * 3 + k) * t)
        }
        w.needsUpdate = true
      }
      rain?.fall(ms, look, live.current.view === 'circuit' ? 330 : 80, 1)
    }

    // ---- The loop ----

    let last = performance.now()
    let size = 1
    let slow = { t: 0, n: 0 }
    renderer.setAnimationLoop((ms) => {
      const raw = ms - last
      last = ms
      if (!onScreen || document.hidden) { slow = { t: 0, n: 0 }; return }
      const dt = Math.max(0, Math.min(0.1, raw / 1000))
      drive(dt)
      size = aim(ms, dt)
      dress(size)
      const { sc } = live.current.data
      safety.group.visible = sc != null
      if (sc != null) {
        line.place(sc, line.racingLine(sc), p)
        safety.group.position.set(p.x, p.y + 0.22, p.z)
        safety.group.rotation.y = Math.atan2(-p.tz, p.tx)
        safety.group.scale.setScalar((CAR_LENGTH / 5.6) * size)
        safety.flash(ms)
      }
      specks(ms)
      renderer.render(scene, camera)
      renderer.domElement.style.opacity = 1
      // Too slow on this device: draw fewer pixels, and in the end give up on 3D.
      if (raw < 1000) { slow.t += raw; slow.n++ }
      if (slow.n >= 45) {
        const mean = slow.t / slow.n
        slow = { t: 0, n: 0 }
        if (mean > 38 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.7); renderer.setPixelRatio(ratio); resize() } else if (mean > 240) live.current.onSlow?.()
      }
    })
    return () => {
      renderer.setAnimationLoop(null)
      sizes.disconnect()
      seen.disconnect()
      controls.dispose()
      disposeScene(scene)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [trackId, wet, garage, stand])

  return <div ref={box} className="tv-canvas"><div className="tv-wait">Setting up the cameras…</div></div>
}
