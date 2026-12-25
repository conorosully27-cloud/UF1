// The pit stop in 3D (PitStop.jsx, VISUALS.md V12): your garage, your crew of
// sixteen and your car. pit.js says what is happening; this shows it.

import * as THREE from 'three'
import { buildCar } from './carModel.js'
import { carPaint, WHEELS } from './f1Car.js'
import { buildMirror } from './mirror.js'
import { facade, noiseTexture, tarmac } from './nature.js'
import { buildDots, buildPuffs } from './particles.js'
import { buildCrew } from './people.js'
import { BRAKE_AT, WHEEL, green, wanted } from './pit.js'
import { block, canvasTexture, copies, painted } from './shapes.js'
import { buildShot } from './shot.js'
import { buildSky } from './sky.js'
import { clamp } from './trackLine.js'

const AT = [WHEELS[3], WHEELS[1], WHEELS[2], WHEELS[0]] // the corners of pit.js as wheels of the car
const ease = (dt, tau) => 1 - Math.exp(-dt / tau)
const soft01 = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k) }
const KNEEL = { up: -0.44, lean: 0.2, nod: 0.1, aL: [1.15, -0.05, 0.35], aR: [1.15, -0.05, 0.35], lL: [1.45, 0.12, 1.5], lR: [0.08, 0.1, 1.5] }
const CROUCH = { up: -0.3, lean: 0.55, nod: -0.25, aL: [1.05, 0.02, 0.3], aR: [1.05, 0.02, 0.3], lL: [1.0, 0.16, 1.45], lR: [0.6, 0.16, 1.3] }
const STAND = { lean: 0.08, aL: [0.5, 0.1, 1.1], aR: [0.5, 0.1, 1.1] }
const LIFT = { up: -0.12, lean: 0.62, nod: -0.4, aL: [0.95, 0, 0.1], aR: [0.95, 0, 0.1], lL: [0.5, 0.12, 0.5], lR: [-0.25, 0.12, 0.3] }
const ARMS_UP = { aL: [2.7, 0.3, 0.1], aR: [2.7, 0.3, 0.1] }
const HOLD = { lean: 0.22, aL: [1.0, 0.1, 0.4], aR: [1.0, 0.1, 0.4], lL: [0.25, 0.14, 0.2], lR: [-0.2, 0.14, 0.1] }

// `live()` gives the stop as pit.js has it, or null before the first; `tag(i, x, y)`
// says where on the picture corner `i` is; `tick(dt)` is called before every picture.
export function startPit(el, { color, accent, ink, look, name, signs, others, night, live, tag, tick }) {
  const sky = buildSky(night ? 'night' : 'gold', false, 'pits')
  const held = {}
  const shot = buildShot(el, { film: { ...sky.film, vignette: 0.34, glow: 0.32, from: 1.35 }, fov: 38, near: 0.15, far: 2600, onResize: (s, ratio) => held.mirror?.resize(s.width, s.height, ratio * 0.5) })
  const { scene, camera, renderer, level, still } = shot
  const mirror = level > 1 ? buildMirror() : null
  held.mirror = mirror
  const noise = noiseTexture()
  scene.add(sky.group)
  scene.fog = sky.fog
  const around = sky.reflection(renderer, level > 1 ? 4096 : 2048)
  scene.environment = around.texture
  scene.environmentIntensity = sky.reflect
  sky.sun.position.set(-20, 34, 30)
  Object.assign(sky.sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -10, near: 5, far: 90 })
  sky.sun.shadow.mapSize.set(level > 0 ? 2048 : 1024, level > 0 ? 2048 : 1024)
  sky.sun.shadow.normalBias = 0.02
  const add = (mesh, cast = true, take = true) => { mesh.castShadow = cast; mesh.receiveShadow = take; scene.add(mesh); return mesh }
  const matt = (more = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide, ...more })
  const glow = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })
  const word = (text, w, h, paint, back = null) => canvasTexture(w, h, (x) => {
    x.clearRect(0, 0, w, h)
    if (back) { x.fillStyle = back; x.fillRect(0, 0, w, h) }
    x.fillStyle = paint
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    let s = h * 0.72
    do x.font = `850 ${s}px 'Archivo Variable', system-ui, sans-serif`; while (x.measureText(text).width > w * 0.92 && (s -= 4) > 20)
    x.fillText(text, w / 2, h * 0.53)
  })

  // The pit lane, its lines, and your box.
  const paving = new THREE.PlaneGeometry(420, 120).rotateX(-Math.PI / 2)
  paving.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(paving.attributes.position.count * 3).fill(0.17), 3))
  const floor = add(new THREE.Mesh(paving, tarmac(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), noise, { mirror, shine: night ? 0.55 : 0.2 })), false)
  const over = (n) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n })
  const paint = (x, z, w, d, c) => [new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.004, z), c]
  add(new THREE.Mesh(painted([
    paint(0, 0, 7.4, 3.5, color), paint(0, 3.6, 200, 0.12, '#f2f4f7'), paint(0, 8.6, 200, 0.12, '#f2f4f7'), paint(0, -3.2, 200, 0.1, '#f2f4f7'),
    ...[-1, 1].flatMap((s) => [paint(0, s * 1.72, 7.4, 0.09, '#ffffff'), paint(1.72, s * 0.8, 0.62, 0.62, '#ffffff'), paint(-1.72, s * 0.8, 0.62, 0.62, '#ffffff')]), paint(2.95, 0, 0.14, 2.4, '#ffffff'),
  ]), matt({ ...over(1), roughness: 0.8 })), false)
  const title = add(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.62).rotateX(-Math.PI / 2).translate(0, 0.006, 0), new THREE.MeshStandardMaterial({ map: word(name.toUpperCase(), 1024, 244, ink), transparent: true, ...over(2) })), false)
  title.renderOrder = 1
  const mark = add(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 3.5).rotateX(-Math.PI / 2).translate(BRAKE_AT + 2.75, 0.007, 0), new THREE.MeshBasicMaterial({ color: '#ffc814', transparent: true, opacity: 0.9, ...over(2) })), false, false)
  const brakeSign = add(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.8).rotateX(-Math.PI / 2).translate(BRAKE_AT + 2.75, 0.007, 2.5), new THREE.MeshBasicMaterial({ map: word('BRAKE', 512, 158, '#ffc814'), transparent: true, ...over(2) })), false, false)

  // The garages: yours in the middle with its door open, the others' either side.
  const bays = []
  const walls = []
  for (let k = -6; k <= 6; k++) {
    const x = k * 9
    const c = k === 0 ? color : others[(k + 6) % others.length]
    bays.push([block(0.7, 4.2, 6, x - 4.5, 2.1, -8.2), '#d8dde4'], [block(9, 0.9, 0.3, x, 3.75, -5.1), c], [block(8.3, 0.08, 6, x, 0.02, -8.2), k ? '#5b626d' : '#8d959f'], [block(8.3, 3.4, 0.2, x, 1.7, -11), k ? '#363c46' : '#20252e'], [block(9, 0.14, 6, x, 3.35, -8.2), '#aab2bd'])
    if (k) bays.push([block(8.3, 3.3, 0.12, x, 1.65, -5.4), '#b4bbc5'], ...Array.from({ length: 5 }, (_, j) => [block(8.3, 0.04, 0.05, x, 0.55 + j * 0.6, -5.32), '#8d96a2']))
    walls.push({ x, y: 4.2, z: -8.2, sx: 9, sy: 5.4, sz: 6.4, color: '#dfe4ea' })
  }
  // Yours: tool chests, tyre racks, screens.
  bays.push(...[-3, -1.8, 1.8, 3].map((x) => [block(1.1, 1, 0.6, x, 0.5, -10.4), color]), ...[-3, -1.8, 1.8, 3].map((x) => [block(1.12, 0.05, 0.62, x, 1.02, -10.4), '#e9edf2']), [block(2.2, 0.9, 0.5, 0, 0.45, -10.5), '#161a21'])
  add(new THREE.Mesh(painted(bays), matt()))
  add(copies(block(1, 1, 1, 0, 0.5, 0), facade(new THREE.MeshStandardMaterial({ roughness: 0.6 }), noise, { lit: night ? 0.8 : 0.1 }), walls))
  add(new THREE.Mesh(painted([-2.7, 0, 2.7].map((x) => [block(1.6, 0.08, 4.4, x, 3.24, -8), '#ffffff'])), glow('#f3f7ff', 2.6)), false, false)
  const screens = canvasTexture(512, 160, (x) => { x.fillStyle = '#07101c'; x.fillRect(0, 0, 512, 160); for (let k = 0; k < 3; k++) { x.strokeStyle = ['#39c8ff', '#ffc94d', '#3ddc84'][k]; x.lineWidth = 4; x.beginPath(); for (let i = 0; i <= 40; i++) x.lineTo(12 + k * 170 + i * 3.6, 80 + Math.sin(i * 0.5 + k) * 26 + Math.sin(i * 1.7 + k * 2) * 14); x.stroke() } })
  add(new THREE.Mesh(new THREE.PlaneGeometry(4, 1.2).translate(0, 2, -10.86), new THREE.MeshBasicMaterial({ map: screens })), false, false).material.color.setScalar(1.7)
  add(new THREE.Mesh(new THREE.PlaneGeometry(8, 0.8).translate(0, 3.75, -4.93), new THREE.MeshBasicMaterial({ map: word(name.toUpperCase(), 1280, 128, ink, color) })), false, false).material.color.setScalar(night ? 1.5 : 1.05)
  const lampRoom = new THREE.PointLight('#eaf2ff', 38, 16, 1.6)
  lampRoom.position.set(0, 2.9, -7.4)
  scene.add(lampRoom)
  // Tyres in blankets by the wall, and the gantry over the box with its lamps and light.
  const ring = new THREE.CylinderGeometry(0.36, 0.36, 0.38, 26)
  add(copies(ring, new THREE.MeshStandardMaterial({ color: '#15181d', roughness: 0.8 }), [-3.4, -2.5, 2.5, 3.4].flatMap((x) => [0, 1, 2].map((k) => ({ x, y: 0.2 + k * 0.4, z: -4.6 })))))
  add(new THREE.Mesh(painted([[block(9.6, 0.22, 0.3, 0, 4.7, -0.9), '#20252e'], [block(9.6, 0.22, 0.3, 0, 4.7, -3), '#20252e'], ...[-4.6, 0, 4.6].map((x) => [block(0.2, 0.2, 5, x, 4.7, -3), '#20252e']), [block(0.2, 1.1, 0.2, 3.9, 4.15, -0.9), '#20252e'], [block(0.5, 0.95, 0.22, 3.9, 3.3, -0.88), '#0c0e12']]), matt()))
  add(new THREE.Mesh(painted([-3.4, -1.2, 1.2, 3.4].map((x) => [block(1.7, 0.05, 0.16, x, 4.57, -0.9), '#ffffff'])), glow('#fff6e6', night ? 5 : 2)), false, false)
  const bulbs = ['#ff2a22', '#29e06b'].map((c, k) => add(new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12).translate(3.9, 3.56 - k * 0.46, -0.74), glow(c, 1)), false, false))
  const spots = [[-3.5, 5, 3.5], [3.5, 5, 3.5]].map(([x, y, z]) => { const l = new THREE.SpotLight('#fff3df', night ? 210 : 40, 0, 0.75, 0.9); l.position.set(x, y + 2, z); l.target.position.set(0, 0, 0); scene.add(l, l.target); return l })
  // The wall across the lane, with the sponsors on it.
  add(new THREE.Mesh(block(200, 1.1, 0.4, 0, 0.55, 13.4), matt({ vertexColors: false, color: '#e9edf2' })))
  signs.slice(0, 6).forEach((s, k) => add(new THREE.Mesh(new THREE.PlaneGeometry(7, 0.9).rotateY(Math.PI).translate(-24 + k * 9, 0.56, 13.18), new THREE.MeshStandardMaterial({ map: word(s.toUpperCase(), 1024, 132, '#ffffff', ['#15304f', '#7a1c24', '#1c1f26'][k % 3]) })), false))

  // The car, and its wheels: four coming off and four going on.
  const car = buildCar({ color, accent, tiers: { aero: 3, chassis: 2, tyreCare: 2, reliability: 2 }, tyre: '#ffd200', ...look })
  scene.add(car.group)
  for (const w of car.wheels) w.visible = false
  const set = (c) => {
    const m = carPaint({ wheels: true, second: accent })
    m.color.set(c)
    return AT.map(([, , wide]) => { const w = add(new THREE.Mesh(car.wheels[0].geometry, m)); w.scale.set(1, 1, wide); return w })
  }
  const worn = set('#ffd200')
  const fresh = set('#ff3b3b')

  // The crew: at each corner one with the gun and two with wheels, one on each
  // jack and two holding the car steady.
  const crew = buildCrew({ suit: color, second: accent, helmet: color, gloves: '#17191e' }, 16)
  for (const p of crew) scene.add(p.group)
  const gunShape = painted([[new THREE.CylinderGeometry(0.055, 0.07, 0.34, 14).rotateX(Math.PI / 2), '#d23b2e'], [new THREE.CylinderGeometry(0.075, 0.075, 0.1, 14).rotateX(Math.PI / 2).translate(0, 0, 0.2), '#c9ced6'], [block(0.05, 0.2, 0.07, 0, -0.12, -0.1), '#20242b']])
  const guns = AT.map(() => add(new THREE.Mesh(gunShape, matt({ roughness: 0.35 }))))
  const jackShape = painted([[block(0.5, 0.12, 0.7, 0, 0.12, 0.35), '#20242b'], [block(0.06, 0.06, 1.05, 0, 0.42, -0.38), '#c9ced6'], ...[-0.25, 0.25].map((x) => [new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14).rotateZ(Math.PI / 2).translate(x, 0.1, 0.1), '#3b414b']), [block(0.7, 0.05, 0.05, 0, 0.42, -0.9), '#e23b30']])
  const jacks = [0, 1].map(() => add(new THREE.Mesh(jackShape, matt())))

  const soft = buildDots(1500)
  const bright = buildDots(900, { glow: true, power: level > 0 ? 2.2 : 1 })
  const puffs = buildPuffs(1800)
  scene.add(soft.points, bright.points)

  // ---- What is happening ----

  let base = 0 // where the crew have lined up
  let lift = 0
  let cheer = 0 // seconds of cheering left
  let shake = 0
  let spin = 0
  let party = false
  const eye = new THREE.Vector3(1.2, 6, 10)
  const see = new THREE.Vector3(0, 0.4, 0)
  const [wantEye, wantSee, spot] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const sparks = (x, y, z, s, n) => { for (let k = 0; k < n; k++) puffs.throwOut({ x, y, z, vx: (Math.random() - 0.5) * 5, vy: Math.random() * 3, vz: s * (1 + Math.random() * 4), fall: 9, drag: 0.7, life: 0.25 + Math.random() * 0.35, size: 0.055, color: k % 3 ? '#ffb347' : '#fff0c4', alpha: 1, glow: true }) }
  const place = (p, x, z, face, pose, dt, tau = 0.07) => {
    p.group.position.x += (x - p.group.position.x) * ease(dt, 0.09)
    p.group.position.z += (z - p.group.position.z) * ease(dt, 0.09)
    p.group.rotation.y = face
    p.set(pose, ease(dt, tau))
  }
  let fresher = true
  const reset = () => { base = 0; lift = 0; cheer = 0; party = false; fresher = true }
  reset()

  shot.run((ms, raw) => {
    tick(raw)
    const dt = raw
    const s = live()
    const t = ms / 1000
    const x = s ? s.x : 0
    const stopped = !s || s.phase === 'wheels'
    const gone = s?.phase === 'out'
    base += ((s && s.phase !== 'in' ? s.off : 0) - base) * (fresher ? 1 : ease(dt, 0.12))
    const up = s ? (s.phase === 'wheels' && s.settle <= 0.05 && s.clock < s.light - 0.22 ? 1 : 0) : 1
    lift += (up - lift) * ease(dt, 0.045)
    const y = lift * 0.075
    const v = s && s.phase !== 'wheels' ? s.v : 0
    spin -= (v / 0.365) * dt
    car.group.position.set(x, y, 0)
    // Nose down under braking, tail down away.
    car.group.rotation.z = s?.phase === 'in' && s.braking && s.v > 0 ? -0.012 : gone && s.v < 14 ? 0.012 : 0
    const on = s ? wanted(s) : null
    AT.forEach(([wx, wz], i) => {
      const side = Math.sign(wz)
      const began = s ? s.done[i] : null
      const k = began == null ? 0 : (s.clock - began) / WHEEL + (gone ? 9 : 0)
      const hub = [x + wx, 0.365 + y, wz]
      // Old wheel: off the car and away with the one who took it. New one: from the other's hands on to the hub.
      const off = soft01((k - 0.12) / 0.4)
      const in_ = soft01((k - 0.34) / 0.42)
      const offAt = [base + wx + 0.72, 0.5, side * 1.95]
      const onAt = [base + wx - 0.72, 0.5, side * 1.75]
      const go = (w, a, b, f) => w.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + Math.sin(f * Math.PI) * 0.06, a[2] + (b[2] - a[2]) * f + Math.sin(f * Math.PI) * side * 0.35)
      go(worn[i], hub, offAt, off)
      go(fresh[i], onAt, hub, in_)
      worn[i].rotation.z = off > 0 ? 0 : spin
      fresh[i].rotation.z = in_ >= 1 ? spin : 0
      const hot = k > 0 && k < 1.05
      // The one with the gun kneels by the hub, the others crouch either side.
      const [gunner, taker, fitter] = [crew[i * 3], crew[i * 3 + 1], crew[i * 3 + 2]]
      const face = side > 0 ? Math.PI : 0
      const cheering = cheer > 0 && gone
      const joy = { aL: [2.7, 0.3, 0.1 + 0.3 * Math.max(0, Math.sin(t * 9 + i))], aR: [2.7, 0.3, 0.2] }
      const back = s?.phase === 'in' && s.x > -9 && s.x < 0 ? 0.12 : 0 // leaning away as it comes in
      place(gunner, base + wx, side * (Math.abs(wz) + 0.98 + (hot ? -0.06 * Math.sin(t * 60) : 0)), face, cheering ? { ...joy } : { ...KNEEL, lean: KNEEL.lean - back + (hot ? 0.06 : 0) }, dt)
      place(taker, base + wx + 0.78, side * (1.85 + 0.55 * off), face - side * 0.35, cheering ? joy : off > 0.02 ? { ...HOLD, up: -0.12 } : CROUCH, dt)
      place(fitter, base + wx - 0.78, side * (2.35 - 0.5 * in_), face + side * 0.35, cheering ? joy : in_ > 0.05 ? CROUCH : HOLD, dt)
      const reach = clamp(1 - Math.abs(k - 0.5) * 0.5, 0, 1)
      guns[i].visible = !cheering
      guns[i].position.set(gunner.group.position.x, 0.4 + y, side * (Math.abs(wz) + (stopped ? 0.44 : 0.62) - 0.06 * reach))
      guns[i].rotation.set(0, face, hot ? Math.sin(t * 90) * 0.12 : 0)
      if (hot && !still && Math.random() < 0.8) sparks(hub[0], hub[1], side * (Math.abs(wz) + 0.22), side, 3)
      spot.set(x + wx, 0.4 + y, wz + side * 0.2).project(camera)
      tag(i, spot.x / 2 + 0.5, 0.5 - spot.y / 2, on === i)
    })
    const [front, rear, ...hold] = crew.slice(12)
    const working = stopped && s?.phase !== 'in'
    const fx = Math.max(base, x) + 3.55
    place(front, gone ? base + 3.9 : fx + 0.55 + (working ? 0 : 0.5), gone ? -2.1 : 0, -Math.PI / 2, cheer > 0 && gone ? ARMS_UP : working ? LIFT : STAND, dt)
    place(rear, base - 3.75, s?.phase === 'in' ? -2.6 : 0, Math.PI / 2, cheer > 0 && gone ? ARMS_UP : working ? LIFT : STAND, dt)
    jacks[0].position.set(front.group.position.x - 0.95, 0, front.group.position.z)
    jacks[0].rotation.set(-0.16 * lift, -Math.PI / 2, 0)
    jacks[1].position.set(rear.group.position.x + 0.95, 0, rear.group.position.z)
    jacks[1].rotation.set(-0.16 * lift, Math.PI / 2, 0)
    hold.forEach((p, k) => { const side = k ? 1 : -1; place(p, base - 0.15, side * (working ? 1.42 : 2.2), side > 0 ? Math.PI : 0, cheer > 0 && gone ? ARMS_UP : working ? CROUCH : STAND, dt) })
    fresher = false

    // Smoke from the brakes and the rear tyres.
    if (!still && s?.phase === 'in' && s.braking && s.v > 2) for (const [wx, wz] of WHEELS) if (Math.random() < 0.5) puffs.throwOut({ x: x + wx, y: 0.08, z: wz, vx: s.v * 0.3, vy: 0.5, vz: (Math.random() - 0.5), drag: 1.6, life: 0.8, size: 0.25, grow: 1.4, color: '#e9ecef', alpha: 0.22 })
    if (!still && gone && s.v < 17) for (const [wx, wz] of WHEELS.slice(2)) for (let k = 0; k < 3; k++) puffs.throwOut({ x: x + wx, y: 0.08, z: wz + (Math.random() - 0.5) * 0.3, vx: -3 - Math.random() * 3, vy: 0.7 + Math.random(), vz: (Math.random() - 0.5) * 2, drag: 1.4, life: 1.3, size: 0.35, grow: 2.2, color: '#eceef1', alpha: 0.3 })
    if (gone) { cheer = Math.max(0, cheer - dt); if (party && !still && s.x < 60) for (let k = 0; k < 3; k++) puffs.throwOut({ x: base + (Math.random() - 0.5) * 9, y: 4.4, z: (Math.random() - 0.5) * 6, vx: (Math.random() - 0.5) * 2, vy: -0.4, vz: (Math.random() - 0.5) * 2, fall: 1.5, drag: 1, life: 3, size: 0.09, color: ['#ff3b5c', '#ffd23f', '#4affb0', '#4ab4ff', '#ffffff', color][Math.floor(Math.random() * 6)], alpha: 1 }) }

    const go = s && green(s)
    bulbs[0].material.color.set('#ff2a22').multiplyScalar(gone || go ? 0.12 : 3)
    bulbs[1].material.color.set('#29e06b').multiplyScalar(gone || go ? 3.4 : 0.1)
    bright.put(3.9, gone || go ? 3.1 : 3.56, -0.6, 1.1, gone || go ? '#29e06b' : '#ff2a22', 0.7)
    mark.visible = brakeSign.visible = !s || s.phase === 'in'
    mark.material.opacity = 0.65 + 0.35 * Math.sin(t * 9)
    puffs.step(still ? 0 : dt, soft, bright)

    // The camera: along the lane as the car comes in, down among the crew for the
    // wheels, and after the car as it leaves.
    const wide = Math.max(1, 1.5 / shot.aspect)
    if (!s) { const a = still ? 0.3 : t * 0.13; wantEye.set(Math.sin(a) * 6.8, 2.3 + Math.sin(t * 0.2) * 0.5, 4 + Math.cos(a) * 3.4); wantSee.set(0, 0.8, -0.4) } else if (s.phase === 'in') { wantEye.set(-0.6, 5.4, 10.4); wantSee.set(-5.2, 0, 0) } else if (s.phase === 'wheels') { wantEye.set(base + 0.7, 4.3, 5.9); wantSee.set(base, 0.25, 0.15) } else { wantEye.set(base - 3.6, 1.7, 4.6); wantSee.set(Math.min(s.x, base + 24), 0.7, -0.2) }
    if (wide > 1) wantEye.sub(wantSee).multiplyScalar(s?.phase === 'in' ? 1 + (wide - 1) * 0.8 : 1 + (wide - 1) * 0.55).add(wantSee)
    const quick = ease(dt, s?.phase === 'in' ? 0.25 : 0.2)
    eye.lerp(wantEye, still ? 1 : quick)
    see.lerp(wantSee, still ? 1 : quick)
    shake = Math.max(0, shake - dt * 2)
    camera.position.copy(eye)
    camera.lookAt(see)
    if (!still && shake) camera.rotateZ(Math.sin(t * 70) * shake * 0.012)
    const zoom = renderer.domElement.height / 2 / Math.tan((camera.fov * Math.PI) / 360)
    soft.done(zoom)
    bright.done(zoom)
    if (mirror && shot.lens.level > 1) mirror.draw(renderer, scene, camera, 0, [floor, title, mark, brakeSign])
    shot.lens.u.speed.value = gone && !still ? Math.min(0.03, s.v * 0.0012) : 0
    shot.draw(ms)
  })
  return {
    again: reset,
    jolt() { shake = 1 },
    cheer(big) { cheer = 6; party = big },
    dispose: () => shot.dispose([mirror, around, sky, car.names, noise, ...spots]),
  }
}
