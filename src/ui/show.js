// The show around a race in the 3D view: jets over the grid at the start,
// fireworks and confetti at the flag, a television helicopter, balloons and
// birds on a fine day, searchlights by night. Nothing here has any part in the race.

import * as THREE from 'three'
import { block, canvasTexture, copies, painted } from './shapes.js'
import { dice } from './trackLine.js'

// The colours of the smoke the jets trail: the flag of the country.
const FLAGS = {
  melbourne: ['#1c3f94', '#ffffff', '#e4002b'], suzuka: ['#ffffff', '#d3002d', '#ffffff'], miami: ['#e4002b', '#ffffff', '#2a4fae'], austin: ['#e4002b', '#ffffff', '#2a4fae'], monaco: ['#e20919', '#ffffff', '#e20919'], montreal: ['#e8112d', '#ffffff', '#e8112d'],
  barcelona: ['#d3131b', '#ffc400', '#d3131b'], spielberg: ['#ed2939', '#ffffff', '#ed2939'], silverstone: ['#d3122e', '#ffffff', '#1c3f94'], spa: ['#1b1b1b', '#ffd90c', '#ef3340'], budapest: ['#ce2939', '#ffffff', '#477050'], monza: ['#009246', '#ffffff', '#ce2b37'],
  baku: ['#0092bc', '#e4002b', '#00ae65'], singapore: ['#ee2536', '#ffffff', '#ee2536'], saopaulo: ['#009c3b', '#ffdf00', '#2a4fae'], abudhabi: ['#00732f', '#ffffff', '#ff1a1a'],
}
const BURSTS = ['#ff3b5c', '#ffd23f', '#4affb0', '#4ab4ff', '#ff7bf2', '#ffffff', '#ff8a2b']

export function buildShow(trackId, circuit, { stand, still = false }) {
  const { line, night, wet } = circuit
  const group = new THREE.Group()
  const rnd = dice(`show-${trackId}`)
  const flat = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const clock = { value: 0 }

  // Five jets in an arrowhead.
  const jet = painted([[new THREE.ConeGeometry(0.75, 9, 8).rotateZ(-Math.PI / 2), '#e8ebf0'], [new THREE.CylinderGeometry(0.72, 0.45, 2.4, 8).rotateZ(-Math.PI / 2).translate(-5.4, 0, 0), stand], [new THREE.SphereGeometry(0.5, 8, 6).scale(2.4, 0.8, 0.8).translate(1.4, 0.45, 0), '#1c2735'],
    ...[-1, 1].map((s) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([1.5, 0, 0, -5, 0, s * 5, -5, 0, 0], 3)); g.computeVertexNormals(); return [g, stand] }), (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-3, 0.3, 0, -6.6, 2.7, 0, -6.6, 0.3, 0], 3)); g.computeVertexNormals(); return [g, '#f4f5f7'] })()])
  const jets = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(jet, flat()); m.visible = false; group.add(m); return m })
  const start = line.place(0)
  let flight = null // seconds since the jets set off
  let armed = false

  // The helicopter with the cameras on it.
  const heli = new THREE.Group()
  heli.add(new THREE.Mesh(painted([[new THREE.SphereGeometry(1, 14, 10).scale(2.1, 1.15, 1.05), stand], [new THREE.SphereGeometry(1, 12, 8).scale(1.3, 0.85, 0.96).translate(1.05, 0.12, 0), '#182231'], [new THREE.CylinderGeometry(0.34, 0.14, 4.4, 7).rotateZ(Math.PI / 2).translate(-3.6, 0.35, 0), stand], [block(0.8, 1.5, 0.1, -5.6, 0.95, 0), '#f4f5f7'], [new THREE.SphereGeometry(0.34, 8, 6).translate(1.7, -0.95, 0), '#0d0f13'], ...[-0.85, 0.85].flatMap((z) => [[block(3.2, 0.09, 0.09, 0.1, -1.55, z), '#30353d'], [block(0.08, 0.7, 0.08, 0.8, -1.2, z * 0.8), '#30353d'], [block(0.08, 0.7, 0.08, -0.7, -1.2, z * 0.8), '#30353d']])]), flat()))
  const blur = canvasTexture(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(20,22,26,.55)'); g.addColorStop(0.9, 'rgba(20,22,26,.16)'); g.addColorStop(0.97, 'rgba(230,235,240,.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128) })
  const rotor = new THREE.Group()
  rotor.add(new THREE.Mesh(new THREE.CircleGeometry(4.3, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blur, transparent: true, depthWrite: false, side: THREE.DoubleSide })), new THREE.Mesh(block(8.4, 0.05, 0.26), new THREE.MeshLambertMaterial({ color: '#16181c' })), new THREE.Mesh(block(0.26, 0.05, 8.4), new THREE.MeshLambertMaterial({ color: '#16181c' })))
  rotor.position.y = 1.35
  heli.add(rotor)
  heli.visible = !still
  group.add(heli)
  const seat = new THREE.Vector3(0, 60, 0)

  // Balloons and birds, on a day fit for them.
  const balloons = []
  let flock = null
  if (!night && !wet) {
    const SETS = [['#ff5a36', '#ffd23f'], ['#2f6fd6', '#ffffff'], ['#d62b4b', '#ffffff'], ['#1fa57a', '#ffe27a'], ['#7a3fd0', '#ffb1e6'], [stand, '#ffffff']]
    for (let k = 0; k < 6; k++) {
      const g = new THREE.LatheGeometry([[0.01, 10.6], [3.2, 9.8], [5.2, 7.4], [5.5, 5], [4.4, 2.2], [2.2, -0.8], [1.1, -2.2], [0.95, -2.3]].map(([r, y]) => new THREE.Vector2(r, y)), 20).toNonIndexed()
      const p = g.attributes.position
      const shade = []
      const c = new THREE.Color()
      for (let i = 0; i < p.count; i += 3) {
        const a = Math.atan2(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), p.getX(i) + p.getX(i + 1) + p.getX(i + 2))
        c.set(SETS[k][Math.floor(((a / Math.PI + 1) / 2) * 20 + 0.01) % 4 < 2 ? 0 : 1])
        for (let v = 0; v < 3; v++) shade.push(c.r, c.g, c.b)
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3))
      const m = new THREE.Group()
      m.add(new THREE.Mesh(g, flat()), new THREE.Mesh(block(1.7, 1.3, 1.7, 0, -5, 0), new THREE.MeshLambertMaterial({ color: '#7a5533' })))
      const a = k * 1.05 + rnd() * 0.6
      const far = 190 + rnd() * 170
      m.position.set(Math.cos(a) * far, 48 + rnd() * 52, Math.sin(a) * far * 0.8)
      m.userData = { y: m.position.y, k: rnd() * 6 }
      m.scale.setScalar(1.2 + rnd() * 0.5)
      balloons.push(m)
      group.add(m)
    }
    const wing = new THREE.BufferGeometry()
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0.35, 0, 0, -0.25, 0, 0, -0.1, 0, 1.3, 0.35, 0, 0, -0.1, 0, -1.3, -0.25, 0, 0], 3))
    wing.computeVertexNormals()
    const m = new THREE.MeshBasicMaterial({ color: '#2b3038', side: THREE.DoubleSide })
    m.onBeforeCompile = (s) => { s.uniforms.clock = clock; s.vertexShader = `uniform float clock;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += abs(position.z) * 0.6 * sin(clock * 9.0 + instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2]);') }
    flock = new THREE.Group()
    flock.add(copies(wing, m, Array.from({ length: 17 }, (_, k) => ({ x: -Math.ceil(k / 2) * 1.7 + rnd(), y: rnd() * 1.4, z: (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.5 + rnd(), sx: 0.8 }))))
    group.add(flock)
  }

  // Searchlights sweeping the night sky.
  const beams = []
  if (night) {
    // Brightest at the lamp and along the middle, gone at the edges.
    const ray = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 at; varying float face; void main() { at = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); face = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec2 at; varying float face; void main() { gl_FragColor = vec4(vec3(0.62, 0.74, 1.0), 0.17 * pow(1.0 - at.y, 1.6) * smoothstep(0.05, 0.8, face)); }',
    })
    const cone = new THREE.CylinderGeometry(9, 0.7, 170, 20, 1, true).translate(0, 85, 0)
    for (let k = 0; k < 5; k++) {
      const m = new THREE.Mesh(cone, ray)
      const q = line.place(0.02 * (k - 2), (k % 2 ? 1 : -1) * line.pit * -26)
      m.position.set(q.x, 5, q.z)
      m.userData.k = k
      beams.push(m)
      group.add(m)
    }
  }

  let next = 0
  const burst = (puffs, x, y, z, big) => {
    const color = BURSTS[Math.floor(Math.random() * BURSTS.length)]
    const other = Math.random() < 0.4 ? '#ffffff' : BURSTS[Math.floor(Math.random() * BURSTS.length)]
    const n = big ? 130 : 80
    const ring = Math.random() < 0.25
    for (let k = 0; k < n; k++) {
      const up = ring ? (Math.random() - 0.5) * 0.15 : 1 - 2 * ((k + 0.5) / n)
      const a = k * 2.39996
      const r = Math.sqrt(1 - up * up)
      const v = (big ? 24 : 17) * (0.85 + Math.random() * 0.25)
      puffs.throwOut({ x, y, z, vx: Math.cos(a) * r * v, vy: up * v, vz: Math.sin(a) * r * v, fall: 5, drag: 1.5, life: 1.3 + Math.random() * 0.9, size: 1.5, grow: -0.8, color: k % 3 ? color : other, alpha: 1, glow: true })
    }
    puffs.throwOut({ x, y, z, life: 0.25, size: 26, color, alpha: 0.7, glow: true })
  }
  const show = {
    group,
    jets: () => { flight = 0 },
    // One big moment, wherever it happens: confetti over a car.
    confetti(puffs, at, n = 60) {
      for (let k = 0; k < n; k++) puffs.throwOut({ x: at.x + (Math.random() - 0.5) * 14, y: at.y + 7 + Math.random() * 5, z: at.z + (Math.random() - 0.5) * 14, vx: (Math.random() - 0.5) * 3, vy: -1, vz: (Math.random() - 0.5) * 3, fall: 1.4, drag: 0.6, life: 3 + Math.random() * 2, size: 0.42, color: BURSTS[k % BURSTS.length], alpha: 1 })
    },
    // `lead` is how far the leader has gone, in laps; `party` says the flag is
    // out; `look` is what the cameras are on.
    tick(ms, dt, { lead = null, party = false, look, puffs, wide }) {
      clock.value = (ms / 1000) % 3600
      circuit.joy.value += ((party ? 1 : lead !== null && lead > -0.02 && lead < 0.12 ? 0.75 : 0.14) - circuit.joy.value) * Math.min(1, dt * 1.5)
      if (still) return
      if (lead !== null) {
        if (lead < 0) armed = true
        else if (armed && lead < 0.05) { armed = false; if (!wet && flight === null) flight = 0 }
      }
      if (flight !== null) {
        flight += dt
        const along = flight * 78 - 300
        const smoke = FLAGS[trackId] ?? ['#ffffff', '#ffffff', '#ffffff']
        jets.forEach((m, k) => {
          const row = Math.ceil(k / 2)
          const s = k % 2 ? 1 : -1
          const [a, b] = [along - row * 11, s * row * 9]
          m.visible = along < 620
          m.position.set(start.x + start.tx * a - start.tz * b, 40 + Math.max(0, along - 120) ** 2 * 0.0009, start.z + start.tz * a + start.tx * b)
          m.rotation.set(Math.sin(flight * 2 + k) * 0.05, Math.atan2(-start.tz, start.tx), Math.max(0, along - 120) * 0.0016, 'YZX')
          if (along < 420) for (let j = 0; j < 2; j++) puffs.throwOut({ x: m.position.x - start.tx * (6 + j * 0.65), y: m.position.y, z: m.position.z - start.tz * (6 + j * 0.65), drag: 1, life: 5.5, size: 2, grow: 7, color: smoke[k === 0 ? 1 : k % 2 ? 0 : 2], alpha: 0.75 })
        })
        if (along > 700) flight = null
      }
      if (party) {
        next -= dt
        if (next <= 0) {
          next = 0.18 + Math.random() * 0.5
          const q = line.place((Math.random() - 0.5) * 0.09, (Math.random() < 0.5 ? 1 : -1) * (22 + Math.random() * 34))
          burst(puffs, q.x, 34 + Math.random() * 30, q.z, Math.random() < 0.3)
          show.confetti(puffs, look, 14)
        }
      }
      // It keeps the cars in sight from off to one side, never in the way.
      if (look) {
        const a = ms * 0.00005
        seat.set(look.x + Math.cos(a) * 46, 31 + Math.sin(ms * 0.0004) * 2, look.z + Math.sin(a) * 46)
        const from = heli.position.clone()
        if (heli.position.distanceTo(seat) > 220) heli.position.copy(seat)
        heli.position.lerp(seat, 1 - Math.exp(-dt / 1.6))
        const v = from.sub(heli.position).multiplyScalar(-1 / Math.max(dt, 0.001))
        const yaw = Math.atan2(-(look.z - heli.position.z), look.x - heli.position.x)
        heli.rotation.set(0, yaw, -Math.min(0.28, v.length() * 0.004), 'YZX')
        rotor.rotation.y = ms * 0.037
        heli.visible = !wide
      }
      for (const b of balloons) { b.position.y = b.userData.y + Math.sin(ms * 0.0002 + b.userData.k) * 3; b.position.x += dt * 0.5; if (b.position.x > 420) b.position.x = -420 }
      if (flock) { const a = ms * 0.00007; flock.position.set(Math.cos(a) * 130, 30 + Math.sin(ms * 0.0005) * 3, Math.sin(a) * 90); flock.rotation.y = -a - Math.PI / 2 }
      for (const b of beams) { const k = b.userData.k; b.rotation.set(Math.sin(ms * 0.00033 + k * 1.9) * 0.55, 0, Math.cos(ms * 0.00027 + k * 2.3) * 0.55) }
    },
  }
  return show
}
