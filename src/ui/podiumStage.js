// The podium after a race, in 3D (VISUALS.md, V12): the top three with their
// trophies, champagne and confetti, their cars parked below, the crowd in front,
// under the sky of the circuit. It runs through a few camera shots and starts over.

import * as THREE from 'three'
import { SCENERY } from './data/scenery.js'
import { buildCar } from './carModel.js'
import { buildMirror } from './mirror.js'
import { buildCrowd, crown, leafy, noiseTexture, tarmac } from './nature.js'
import { buildDots, buildPuffs } from './particles.js'
import { buildPerson } from './people.js'
import { block, canvasTexture, copies, painted } from './shapes.js'
import { buildShot } from './shot.js'
import { buildSky } from './sky.js'
import { clamp, dice } from './trackLine.js'

const CONFETTI = ['#ff3b5c', '#ffd23f', '#4affb0', '#4ab4ff', '#ff7bf2', '#ffffff', '#ff8a2b']
const METAL = ['#f2b632', '#cfd6df', '#c67c3d']
const STEPS = [[0, 0.95], [-1.75, 0.62], [1.75, 0.38]] // first, second, third: where, how high
const DECK = 1.5
const LOOP = 27 // seconds from one run of the ceremony to the next

// `top`: the first three, in order, each `{ color, accent, style, face, number }`.
export function startPodium(el, { trackId, name, wet, top, signs, stand }) {
  const setting = SCENERY[trackId] ?? {}
  const kind = setting.night ? 'night' : setting.light ?? 'day'
  const sky = buildSky(kind, wet, trackId)
  const lamplit = sky.dark || kind === 'dusk' || wet
  const mirrorBox = {}
  const shot = buildShot(el, { film: { ...sky.film, vignette: 0.36, glow: 0.26, from: 1.45 }, fov: 32, near: 0.2, far: 2600, onResize: (s, ratio) => mirrorBox.it?.resize(s.width, s.height, ratio * 0.5) })
  const { scene, camera, renderer, level, still } = shot
  const mirror = level > 1 ? buildMirror() : null
  mirrorBox.it = mirror
  const rnd = dice(`podium-${trackId}`)
  const noise = noiseTexture()
  scene.add(sky.group)
  scene.fog = sky.fog
  const around = sky.reflection(renderer, level > 1 ? 4096 : 2048)
  scene.environment = around.texture
  scene.environmentIntensity = sky.reflect
  // The sun comes from in front of the stage, so faces are lit.
  sky.sun.position.set(-26, 30, 34)
  Object.assign(sky.sun.shadow.camera, { left: -13, right: 13, top: 12, bottom: -8, near: 5, far: 90 })
  sky.sun.shadow.mapSize.set(level > 0 ? 2048 : 1024, level > 0 ? 2048 : 1024)
  sky.sun.shadow.normalBias = 0.02
  if (lamplit) {
    for (const x of [-6, 6]) {
      const l = new THREE.SpotLight('#fff1da', 120, 0, 0.5, 0.8)
      l.position.set(x, 8.5, 9)
      l.target.position.set(x * 0.1, 2.6, 0)
      scene.add(l, l.target)
    }
  }
  const add = (mesh, cast = true, take = true) => { mesh.castShadow = cast; mesh.receiveShadow = take; scene.add(mesh); return mesh }
  const flat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })

  // The ground, and the pit building the stage stands against.
  const paving = new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2)
  paving.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(paving.attributes.position.count * 3).fill(0.13), 3))
  const floor = add(new THREE.Mesh(paving, tarmac(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), noise, { wet, mirror, shine: lamplit ? 0.5 : 0.18 })), false)
  add(new THREE.Mesh(painted([
    [block(60, 0.35, 9, 0, 7.6, -8), '#f1f3f6'], [block(60, 7.4, 6, 0, 3.7, -8.6), '#c3c9d2'], [block(60, 0.5, 0.2, 0, 7.05, -3.5), stand],
    ...Array.from({ length: 12 }, (_, k) => [block(0.35, 7.4, 0.4, -27.5 + k * 5, 3.7, -5.5), '#e9ecf0']),
  ]), flat()))
  const pane = new THREE.MeshStandardMaterial({ color: '#0e1722', roughness: 0.08, metalness: 0.2, emissive: lamplit ? '#ffcf8a' : '#000000', emissiveIntensity: 0.2 })
  add(copies(block(4.3, 2.5, 0.1), pane, Array.from({ length: 11 }, (_, k) => ({ x: -25 + k * 5, y: 5.2, z: -5.55 }))), false)

  // The backdrop: the circuit's name over rows of small ones.
  const rows = signs.length ? signs : ['UF1']
  const cloth = canvasTexture(2048, 1024, (x, w, h) => {
    x.fillStyle = '#10141c'
    x.fillRect(0, 0, w, h)
    const g = x.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, stand); g.addColorStop(0.5, '#10141c'); g.addColorStop(1, stand)
    x.globalAlpha = 0.32; x.fillStyle = g; x.fillRect(0, 0, w, h); x.globalAlpha = 1
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillStyle = 'rgba(255,255,255,.62)'
    x.font = "750 40px 'Archivo Variable', system-ui, sans-serif"
    for (let r = 0; r < 7; r++) for (let k = 0; k < 6; k++) { const at = rows[(r * 3 + k) % rows.length].toUpperCase(); x.fillText(at, (k + 0.5 + (r % 2) * 0.5) * (w / 6), 400 + r * 98, w / 6 - 50) }
    x.fillStyle = '#fff'
    let size = 210
    do x.font = `850 ${size}px 'Archivo Variable', system-ui, sans-serif`; while (x.measureText(name.toUpperCase()).width > w - 260 && (size -= 8) > 60)
    x.fillText(name.toUpperCase(), w / 2, 180)
    x.fillStyle = stand
    x.fillRect(w / 2 - 170, 302, 340, 14)
  })
  cloth.anisotropy = 8
  const wall = add(new THREE.Mesh(new THREE.PlaneGeometry(9.6, 4.8).translate(0, DECK + 2.55, -1.75), new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.7, emissive: '#ffffff', emissiveMap: cloth, emissiveIntensity: lamplit ? 0.3 : 0.12 })), true)
  wall.material.envMapIntensity = 0.4

  // The stage: a deck with a lit edge, three steps with their numbers, and a frame of lamps.
  add(new THREE.Mesh(painted([
    [block(10.4, DECK, 4.6, 0, DECK / 2, 0.1), '#191d25'], [block(10.5, 0.1, 4.7, 0, DECK, 0.1), '#2a303b'],
    ...[-5.05, 5.05].flatMap((x) => [[block(0.32, 5.6, 0.32, x, DECK + 2.8, -1.7), '#c9ced6'], [block(0.32, 0.32, 3.2, x, DECK + 5.5, -0.3), '#c9ced6']]), [block(10.4, 0.36, 0.36, 0, DECK + 5.5, -1.7), '#c9ced6'], [block(10.4, 0.36, 0.36, 0, DECK + 5.5, 1.2), '#c9ced6'],
    ...Array.from({ length: 6 }, (_, k) => [block(1.6, 0.25 * (k + 1), 0.34, 6.1, 0.125 * (k + 1), 1.9 - k * 0.34), '#333a46']),
  ]), flat()))
  const glow = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) })
  add(new THREE.Mesh(block(10.4, 0.07, 0.06, 0, DECK - 0.16, 2.44), glow(stand, 2.4)), false, false)
  const lamps = Array.from({ length: 7 }, (_, k) => ({ x: -4.2 + k * 1.4, y: DECK + 5.26, z: 1.2 }))
  add(copies(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 14), glow('#fff3dc', lamplit ? 5 : 2.2), lamps), false, false)
  const plate = (n) => canvasTexture(256, 256, (x) => { x.fillStyle = '#f5f6f8'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#12151b'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = "850 210px 'Archivo Variable', system-ui, sans-serif"; x.fillText(String(n), 128, 140) })
  STEPS.forEach(([x, h], i) => {
    add(new THREE.Mesh(painted([[block(1.7, h, 1.5, x, DECK + h / 2 + 0.05, -0.35), '#eef0f3'], [block(1.72, 0.07, 1.52, x, DECK + h + 0.05, -0.35), METAL[i]]]), flat()))
    add(new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.62, h * 0.78), Math.min(0.62, h * 0.78)).translate(x, DECK + h / 2 + 0.03, 0.405), new THREE.MeshStandardMaterial({ map: plate(i + 1), roughness: 0.5 })), false)
  })

  // The three of them, each with a trophy and a bottle.
  const cup = (i) => {
    const s = [1, 0.84, 0.76][i]
    const g = new THREE.LatheGeometry([[0.001, 0], [0.075, 0], [0.075, 0.03], [0.02, 0.06], [0.018, 0.13], [0.05, 0.17], [0.1, 0.24], [0.115, 0.36], [0.105, 0.36], [0.085, 0.25], [0.001, 0.19]].map(([r, y]) => new THREE.Vector2(r * s, y * s)), 28)
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: METAL[i], metalness: 1, roughness: 0.16, envMapIntensity: 1.5, side: THREE.DoubleSide }))
    const group = new THREE.Group()
    group.add(m)
    for (const k of [-1, 1]) group.add(new THREE.Mesh(new THREE.TorusGeometry(0.06 * s, 0.011 * s, 8, 18, Math.PI).rotateZ((-k * Math.PI) / 2).translate(k * 0.1 * s, 0.28 * s, 0), m.material))
    group.children.forEach((q) => { q.castShadow = true })
    // Held by the stem in a raised hand: the hand hangs upside down, so the cup does too.
    group.rotation.x = Math.PI
    group.position.set(0, -0.02, 0.03)
    return group
  }
  const bottleShape = painted([[new THREE.LatheGeometry([[0.001, 0], [0.043, 0], [0.045, 0.17], [0.017, 0.25], [0.017, 0.31], [0.001, 0.312]].map(([r, y]) => new THREE.Vector2(r, y)), 16), '#1d3b26'], [new THREE.CylinderGeometry(0.0462, 0.0455, 0.09, 16, 1, true).translate(0, 0.1, 0), '#f3e9c8'], [new THREE.CylinderGeometry(0.0195, 0.019, 0.08, 12).translate(0, 0.28, 0), '#e2b84a']])
  const people = top.map((t, i) => {
    const p = buildPerson({ suit: t.color, second: t.accent, face: { ...t.face, joy: i === 0 ? 1 : 0.6 } })
    const [x, h] = STEPS[i]
    p.group.position.set(x, DECK + h + 0.085, -0.3)
    p.base = p.group.position.y
    scene.add(p.group)
    p.cup = cup(i)
    p.hands[1].add(p.cup)
    p.bottle = new THREE.Mesh(bottleShape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2 }))
    p.bottle.rotation.x = Math.PI * 0.62
    p.bottle.position.set(0, 0, 0.02)
    p.bottle.visible = false
    p.hands[0].add(p.bottle)
    p.mouth = new THREE.Object3D()
    p.mouth.position.y = 0.31
    p.bottle.add(p.mouth)
    return p
  })

  // Their cars, nose out in front of the stage.
  const cars = top.slice(0, level > 1 ? 3 : 1).map((t, i) => {
    const car = buildCar({ color: t.color, accent: t.accent, style: t.style, tiers: { aero: 3, chassis: 2, tyreCare: 2, reliability: 2 }, decals: t.decals })
    car.group.position.set([0, -3.5, 3.5][i], 0, [6.3, 5.8, 5.8][i])
    car.group.rotation.y = -Math.PI / 2 + [0.12, 0.3, -0.3][i]
    scene.add(car.group)
    return car
  })

  // The crowd below, seen from behind their heads, and trees beyond the pits.
  const clock = { value: 0 }
  const joy = { value: 1 }
  const fans = []
  for (let r = 0; r < 9; r++) for (let k = 0; k < 44; k++) { const x = -20 + k * 0.92 + rnd() * 0.5; if (Math.abs(x) > (r < 5 ? 5.4 + r * 0.25 : 0)) fans.push({ x, y: 0, z: 4.5 + r * 1.05 + rnd() * 0.4, sx: 1.72 + rnd() * 0.2, color: rnd() < 0.5 ? [top[0].color, stand][k % 2] : ['#e8ebf0', '#d8483f', '#2f6fd6', '#f2c230', '#2f3440'][Math.floor(rnd() * 5)] }) }
  add(buildCrowd(fans, clock, joy, { dim: sky.dark ? 0.42 : wet ? 0.6 : lamplit ? 0.6 : 1, size: 1 }), false, false)
  add(copies(block(1.9, 1.05, 0.06, 0, 0.53, 0), new THREE.MeshStandardMaterial({ color: '#b9c0ca', roughness: 0.4, metalness: 0.6 }), [-1, 1].flatMap((s) => Array.from({ length: 5 }, (_, k) => ({ x: s * (5.3 + (k > 0 ? 0.2 : 0)), z: 3.6 + k * 2, ry: Math.PI / 2 })))))
  const { m, dress } = leafy(setting.kind === 'palm' ? 'palm' : setting.kind === 'pine' ? 'pine' : 'round', sky.sunDir)
  const leaves = dress(Object.assign(m, { customProgramCacheKey: () => 'still' }))
  add(copies(crown(setting.kind ?? 'round', 0.4), leaves, Array.from({ length: 22 }, () => ({ x: (rnd() - 0.5) * 120, y: 0, z: -34 - rnd() * 24, sx: 3 + rnd() * 1.6, ry: rnd() * 6, color: ['#7fa654', '#6b9447', '#8bab5c'][Math.floor(rnd() * 3)] }))), false, false)

  const soft = buildDots(1800)
  const bright = buildDots(600, { glow: true, power: level > 0 ? 2 : 1 })
  const puffs = buildPuffs(2200)
  scene.add(soft.points, bright.points)

  // ---- The ceremony ----

  const cheer = (i, t) => {
    const wave = Math.sin(t * 5 + i * 2)
    return { up: 0, lean: -0.06, turn: 0.12 * Math.sin(t * 0.9 + i), look: 0.35 * Math.sin(t * 0.8 + i * 2), nod: -0.12, aR: [2.72 + 0.1 * wave, 0.2, 0.18], aL: i === 0 ? [2.6, 0.45 + 0.12 * wave, 0.35 + 0.2 * wave] : [0.5 + 0.3 * wave, 0.5, 1.6] }
  }
  const jump = (i, t) => { const a = Math.max(0, Math.sin(t * 6.4 + i * 1.7)); return { ...cheer(i, t), up: 0, hop: a * 0.24, lL: [0.2 * a, 0.1, 0.5 * a], lR: [0.1 * a, 0.1, 0.4 * a], aL: [2.75, 0.3, 0.1] } }
  const spray = (i, t) => {
    // The two at the sides turn on the winner, who turns on each of them in turn.
    const to = i === 0 ? (Math.sin(t * 0.9) > 0 ? 1 : -1) : i === 1 ? 1 : -1
    const shake = Math.sin(t * 21 + i) * 0.13
    return { lean: 0.12, turn: to * 0.72, look: to * 0.3, nod: -0.04, aL: [1.25 + shake, 0.1, 0.7 + shake], aR: [1.2 + shake, -0.18, 0.85 + shake], lL: [0.18, 0.12, 0.1], lR: [-0.14, 0.12, 0.1] }
  }
  const from = new THREE.Vector3()
  const look = new THREE.Vector3()
  // Each shot: when it ends, and where the camera is and looks a part `k` of the way through.
  const SHOTS = [
    [5.5, (k) => [[-6 + 4.5 * k, 6.2 - 2.4 * k, 16.4 - 1.4 * k], [0, 2.7, 0], 33]],
    [9.5, (k) => [[1.7 - 0.9 * k, DECK + 1.75, 5.4 - 0.4 * k], [0, DECK + 2.25, -0.3], 27]],
    [13, (k) => [[-0.6 + 0.6 * k, DECK + 1.6, 6.2], [-0.9 + 1.8 * k, DECK + 1.72, -0.3], 32]],
    [18, (k) => [[4.8 - 1.2 * k, DECK + 1.35 + 0.4 * k, 4.6], [-0.2, DECK + 1.75, -0.2], 38]],
    [22, (k) => [[-2.6 + 1.4 * k, 2.1 + 0.2 * k, 15.6 - 0.4 * k], [0.1, 2.4, 0], 31]],
    [LOOP, (k) => [[7 - 5 * k, 3.2 + 1.8 * k, 15 + 1.5 * k], [0, 2.7, 0], 32]],
  ]
  let t = still ? 7 : 0
  let owed = 0
  const spot = new THREE.Vector3()
  const way = new THREE.Vector3()
  shot.run((ms, dt) => {
    t = still ? 7 : (t + dt) % LOOP
    clock.value = still ? 1 : (ms / 1000) % 3600
    const act = t < 9.5 || t > 24 ? cheer : t < 12.4 ? jump : t < 22 ? spray : jump
    people.forEach((p, i) => {
      const pose = act(i, still ? 1 : ms / 1000)
      p.set(pose, still ? 1 : 1 - Math.exp(-dt / 0.13))
      p.group.position.y = p.base + (pose.hop ?? 0)
      p.cup.visible = act !== spray
      p.bottle.visible = act === spray
      if (act === spray && t > 13.2) {
        p.group.updateMatrixWorld(true)
        p.mouth.getWorldPosition(spot)
        // At the one they have turned on, a little over the head.
        const mark = people[i === 0 ? (Math.sin((ms / 1000) * 0.9) > 0 ? 2 : 1) : 0].group.position
        way.set(mark.x, mark.y + 1.9, mark.z).sub(spot).normalize()
        for (let k = 0; k < 12; k++) { const v = 4.6 + Math.random() * 2.6; puffs.throwOut({ x: spot.x, y: spot.y, z: spot.z, vx: way.x * v + (Math.random() - 0.5) * 1.3, vy: way.y * v + 1.4 + (Math.random() - 0.5) * 1.3, vz: way.z * v + (Math.random() - 0.5) * 1.3, fall: 7.5, drag: 0.9, life: 0.55 + Math.random() * 0.45, size: 0.07, grow: k ? 0.2 : 0.7, color: k % 2 ? '#fffbe9' : '#ffeebc', alpha: k ? 0.85 : 0.35 }) }
      }
    })
    // Confetti: cannons at each side when the cups go up, then a steady fall.
    if (!still) {
      const paper = (x, y, z, vx, vy, vz) => puffs.throwOut({ x, y, z, vx, vy, vz, fall: 1.7, drag: 1.1, life: 4 + Math.random() * 2, size: 0.085, color: CONFETTI[Math.floor(Math.random() * CONFETTI.length)], alpha: 1 })
      if ((t > 1.2 && t < 1.7) || (t > 9.6 && t < 10.1)) for (const s of [-1, 1]) for (let k = 0; k < 26; k++) paper(s * 5, DECK + 0.3, 1.6, -s * (2 + Math.random() * 7), 7 + Math.random() * 7, (Math.random() - 0.35) * 5)
      owed += dt * 85
      while (owed > 1) { owed -= 1; paper((Math.random() - 0.5) * 12, 7.5 + Math.random() * 2, -1 + Math.random() * 8, (Math.random() - 0.5) * 1.2, -0.6, (Math.random() - 0.5) * 1.2) }
    }
    for (const l of lamps) bright.put(l.x, l.y - 0.1, l.z, lamplit ? 1.1 : 0.6, '#ffe9bd', 0.3)
    puffs.step(still ? 0 : dt, soft, bright)
    const n = SHOTS.findIndex(([end]) => t < end)
    const begin = n ? SHOTS[n - 1][0] : 0
    const [a, b, fov] = SHOTS[n][1](clamp((t - begin) / (SHOTS[n][0] - begin), 0, 1))
    // A tall, narrow picture stands back, so all three steps fit.
    const wide = Math.max(1, 1.45 / shot.aspect)
    look.set(...b)
    from.set(...a).sub(look).multiplyScalar(n === 1 || n === 2 ? 1 + (wide - 1) * 0.6 : wide).add(look)
    camera.position.copy(from)
    camera.fov = fov
    camera.lookAt(look)
    camera.updateProjectionMatrix()
    const zoom = renderer.domElement.height / 2 / Math.tan((camera.fov * Math.PI) / 360)
    soft.done(zoom)
    bright.done(zoom)
    if (mirror && shot.lens.level > 1) mirror.draw(renderer, scene, camera, 0, [floor])
    shot.draw(ms)
  })
  return { dispose: () => shot.dispose([mirror, around, sky, ...cars.map((c) => c.names)]) }
}
