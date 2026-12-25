// The team's headquarters in 3D (VISUALS.md, V12): a small campus by a lake with
// a building for each facility, growing with its level, a crane where one is
// being built and a fenced plot where there is none yet. The team's car goes
// round the test track outside. One unit is about three metres.

import * as THREE from 'three'
import { buildCar } from './carModel.js'
import { buildMirror } from './mirror.js'
import { bladePicture, crown, facade, grounded, leafy, noiseTexture, tuft } from './nature.js'
import { buildDots } from './particles.js'
import { block, canvasTexture, copies, painted } from './shapes.js'
import { buildShot } from './shot.js'
import { buildSky } from './sky.js'
import { dice } from './trackLine.js'

// Where each stands, and how much room it has.
const PLOTS = {
  windTunnel: [-26, -5, 17, 7], cfd: [-13, -11.5, 8, 7], designOffice: [0, -6, 17, 7], commercial: [13.5, -11.5, 7, 7],
  academy: [23, -12.2, 11, 6], simulator: [-15, 4.4, 8, 7], raceOps: [11.5, 4.8, 13, 6], factory: [29.2, 1.8, 16, 9],
}
export const PLACES = Object.keys(PLOTS)
const box = (x, y, z, w, h, d) => [new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z)]

// Each facility at a level: `walls` are boxes of windows, `solid` plain shapes,
// `glow` lit ones, `top` how high it stands. Places are from the middle of the plot.
const BUILD = {
  designOffice(l, c) {
    const h = 1.6 + l * 1.25
    return {
      walls: [[0, 0, 0, 14, h, 5.4, '#dfe5ec'], [-4.6, 0, 1.1, 4, h * 0.7, 6, '#cfd8e2'], ...(l > 2 ? [[3.4, h, 0, 6.4, 1.1 + (l - 3) * 0.9, 4, '#e8edf2']] : [])],
      solid: [[...box(0, h, 0, 14.5, 0.2, 5.9), '#f6f8fa'], [...box(3.6, 0, 3.2, 3.4, 0.16, 1.6).map((g) => g.translate(0, 1.15, 0)), c.accent], [...box(2.2, 0, 3.8, 0.14, 1.2, 0.14), '#cfd6de'], [...box(5, 0, 3.8, 0.14, 1.2, 0.14), '#cfd6de'], ...[-5.5, -3.8].map((x) => [...box(x, h * 0.7, 1.4, 1, 0.45, 1.6), '#aab4c0'])],
      glow: [[new THREE.BoxGeometry(14.52, 0.09, 0.08).translate(0, h - 0.05, 2.93), c.color]],
      sign: [0, h + 0.2, 2.7, 8.4], top: h + (l > 2 ? 2 : 1),
    }
  },
  commercial(l, c) {
    const h = 2.4 + l * 1.7
    return { walls: [[0, 0, 0, 4.4, h, 4.4, '#c8d6e4'], [0, 0, 2.4, 6.2, 1.1, 2.2, '#e7ebf0']], solid: [[...box(0, h, 0, 4.7, 0.18, 4.7), '#f6f8fa'], [...box(0.8, h, -0.8, 1.6, 0.6, 1.6), '#aab4c0'], [new THREE.CylinderGeometry(0.04, 0.07, 1.6 + l * 0.2, 6).translate(-1.4, h + 0.9, 1.2), '#e8ecf0']], glow: Array.from({ length: l }, (_, k) => [new THREE.BoxGeometry(4.46, 0.07, 4.46).translate(0, 1.6 + k * 1.7, 0), c.color]), top: h + 1.4 }
  },
  cfd(l, c) {
    const racks = Math.max(1, l)
    return { walls: [], solid: [[...box(0, 0, -0.6, 7, 2.2, 5), '#2c333e'], [...box(0, 2.2, -0.6, 7.3, 0.18, 5.3), '#e9edf2'], ...Array.from({ length: racks }, (_, k) => [new THREE.CylinderGeometry(0.5, 0.56, 0.7, 16).translate(-2.6 + k * 1.3, 2.7, -1.4), '#c3cad4']), ...Array.from({ length: racks }, (_, k) => [new THREE.CylinderGeometry(0.4, 0.4, 0.05, 16).translate(-2.6 + k * 1.3, 3.07, -1.4), '#1a1e25'])], glow: Array.from({ length: racks * 3 }, (_, k) => [new THREE.BoxGeometry(0.16, 1.5, 0.05).translate(-3 + (k + 0.5) * (6 / (racks * 3)), 1.1, 1.93), k % 3 ? '#39c8ff' : c.color]), top: 3.4 }
  },
  windTunnel(l, c) {
    const long = 7 + l * 1.7
    const tube = new THREE.CylinderGeometry(1.55, 1.55, long, 28).rotateZ(Math.PI / 2).translate(-0.6, 1.7, 0)
    return { walls: [[-long / 2 - 1.2, 0, 0.2, 3, 2.6, 5.4, '#dfe5ec']], solid: [[tube, '#eef1f5'], ...Array.from({ length: Math.floor(long / 1.7) }, (_, k) => [new THREE.TorusGeometry(1.57, 0.08, 8, 30).rotateY(Math.PI / 2).translate(-0.6 - long / 2 + 0.8 + k * 1.7, 1.7, 0), k % 2 ? '#c5ccd6' : c.color]), [new THREE.CylinderGeometry(2.5, 1.55, 1.5, 32, 1, true).rotateZ(-Math.PI / 2).translate(long / 2 + 0.1, 1.9, 0), '#d5dbe3'], ...[-0.3, 0.3].map((k) => [...box(-0.6 + long * k, 0, 0, 0.5, 1, 2.6), '#8f99a6'])], glow: [], fan: [long / 2 + 0.55, 1.9, 0, 2.3], top: 4.2 }
  },
  simulator(l, c) {
    const r = 1.9 + l * 0.28
    return { walls: [[0, 0, 0.4, r * 2 + 1.6, 1.1, r * 2 + 0.4, '#dfe5ec']], solid: [[new THREE.IcosahedronGeometry(r, 2).scale(1, 0.86, 1).translate(0, 1.1, 0), '#eef2f6'], [new THREE.CylinderGeometry(r + 0.18, r + 0.18, 0.2, 40).translate(0, 1.15, 0), '#aeb7c3']], glow: [[new THREE.TorusGeometry(r * 0.985, 0.05, 8, 60).rotateX(Math.PI / 2).translate(0, 1.42, 0), c.color], [new THREE.TorusGeometry(r * 0.72, 0.04, 8, 50).rotateX(Math.PI / 2).translate(0, 1.1 + r * 0.6, 0), c.color]], top: 1.4 + r }
  },
  academy(l) {
    const kerb = []
    for (let k = 0; k < 26; k++) { const a = (k / 26) * Math.PI * 2; kerb.push([new THREE.BoxGeometry(0.5, 0.1, 0.22).rotateY(-a + Math.PI / 2).translate(Math.cos(a) * 4.3, 0.06, 5.2 + Math.sin(a) * 1.7), k % 2 ? '#e03a3a' : '#ffffff']) }
    const wings = Math.min(3, l)
    return { walls: Array.from({ length: wings }, (_, k) => [-2.9 + k * 2.9, 0, 0, 2.7, 1.5 + (l > 3 ? 1 : 0), 4, '#f0e3cf']), solid: [...Array.from({ length: wings }, (_, k) => [new THREE.CylinderGeometry(0.01, 1.95, 1, 4).rotateY(Math.PI / 4).scale(1.06, 1, 1.5).translate(-2.9 + k * 2.9, 2 + (l > 3 ? 1 : 0), 0), '#b4553c']), ...(l > 1 ? kerb : [])], glow: [], top: 3.2 + (l > 3 ? 1 : 0), flag: [4.6, 1.6, 2.6 + l * 0.35] }
  },
  factory(l, c) {
    const teeth = 2 + l
    const w = teeth * 1.9
    const saw = (k) => { const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.9, 0), new THREE.Vector2(0, 1.05)]); return new THREE.ExtrudeGeometry(s, { depth: 7, bevelEnabled: false }).translate(-w / 2 + k * 1.9, 2.3, -3.5) }
    return { walls: [], solid: [[...box(0, 0, 0, w, 2.3, 7), '#dce2ea'], ...Array.from({ length: teeth }, (_, k) => [saw(k), k % 2 ? '#e9edf2' : '#d3dae3']), [...box(0, 1.75, 0, w + 0.06, 0.26, 7.06), c.color], ...Array.from({ length: Math.ceil(teeth / 2) }, (_, k) => [...box(-w / 2 + 1.6 + k * 3.8, 0, 3.52, 1.9, 1.5, 0.08), '#59626f']), [new THREE.CylinderGeometry(0.28, 0.34, 3 + l * 0.3, 14).translate(w / 2 - 0.8, 2.6 + l * 0.15, -2.4), '#b9c1cc']], glow: Array.from({ length: teeth }, (_, k) => [new THREE.PlaneGeometry(6.4, 0.72).rotateY(-Math.PI / 2).translate(-w / 2 + k * 1.9 - 0.02, 2.82, 0), '#ffe3ab']), top: 4.2, steam: [w / 2 - 0.8, 4.4 + l * 0.3, -2.4] }
  },
  raceOps(l, c) {
    const trucks = 1 + Math.ceil(l / 2)
    const lorry = (k) => { const x = 0.6 + k * 1.75; return [[...box(x, 0.3, 1.2, 1.15, 1.35, 4), c.color], [...box(x, 0.3, 1.2, 1.17, 0.2, 4.02), c.accent], [...box(x, 0.25, 3.8, 1.1, 1.15, 1), '#f2f4f7'], [...box(x, 0.85, 4.31, 0.96, 0.42, 0.03), '#1b222c'], ...[-0.4, 0.4, 2.6].flatMap((z) => [-0.5, 0.5].map((s) => [new THREE.CylinderGeometry(0.26, 0.26, 0.2, 12).rotateZ(Math.PI / 2).translate(x + s, 0.26, 1 + z), '#16181c']))] }
    return { walls: [[-4, 0, -0.6, 4.6, 1.5 + l * 0.45, 4.2, '#dfe5ec']], solid: [[...box(-4, 1.5 + l * 0.45, -0.6, 4.9, 0.16, 4.5), '#f6f8fa'], [...box(-4, 0, 1.53, 3.2, 1.15, 0.06), '#3b434f'], ...Array.from({ length: trucks }, (_, k) => lorry(k)).flat()], glow: [[new THREE.BoxGeometry(4.64, 0.08, 0.05).translate(-4, 1.42, 1.54), c.color]], top: 2.4 + l * 0.45 }
  },
}

// The test track round the campus: a closed line of points.
const LOOP = new THREE.CatmullRomCurve3([[-37, -13], [-20, -19.5], [4, -18.6], [22, -19.8], [37.5, -14], [39.5, -1], [36, 9.4], [21, 11.4], [6, 10.2], [-6, 11.6], [-22, 11], [-35, 8.6], [-39.5, -2]].map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal')
const band = (from, to, y, n = 360) => {
  const pos = [], uv = [], index = []
  for (let i = 0; i <= n; i++) {
    const p = LOOP.getPointAt((i / n) % 1)
    const t = LOOP.getTangentAt((i / n) % 1)
    for (const w of [from, to]) { pos.push(p.x - t.z * w, y, p.z + t.x * w); uv.push(i, w === from ? 0 : 1) }
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  if (g.attributes.normal.getY(0) < 0) { index.reverse(); g.setIndex(index); g.computeVertexNormals() }
  return g
}

// `levels` gives each facility `{ level, building }`; `car` is the car's look;
// `tag(id, x, y)` says where on the picture a name goes.
export function startHq(el, { levels, ink: ink2, name, color, accent, car: dressed, staff = 200, night = false, tag }) {
  const sky = buildSky(night ? 'night' : 'gold', false, 'hq')
  const held = {}
  const shot = buildShot(el, { film: { ...sky.film, vignette: 0.3 }, fov: 27, near: 2, far: 2600, onResize: (s, ratio) => held.mirror?.resize(s.width, s.height, ratio * 0.5) })
  const { scene, camera, renderer, level, still } = shot
  const mirror = level > 1 ? buildMirror() : null
  held.mirror = mirror
  const rnd = dice('campus')
  const noise = noiseTexture()
  scene.add(sky.group)
  scene.fog = new THREE.Fog(sky.fog.color, 160, 900)
  const around = sky.reflection(renderer, level > 1 ? 4096 : 2048)
  scene.environment = around.texture
  scene.environmentIntensity = sky.reflect * (night ? 0.7 : 1)
  Object.assign(sky.sun.shadow.camera, { left: -52, right: 52, top: 40, bottom: -40, near: 200, far: 640 })
  sky.sun.shadow.mapSize.set(level > 0 ? 4096 : 2048, level > 0 ? 4096 : 2048)
  sky.sun.shadow.normalBias = 0.05
  const add = (mesh, cast = true, take = true) => { mesh.castShadow = cast; mesh.receiveShadow = take; scene.add(mesh); return mesh }
  const matt = (more = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, ...more })
  const c = { color, accent }
  const clock = { value: 0 }
  const alive = (m, code) => {
    m.onBeforeCompile = (s) => { s.uniforms.clock = clock; s.vertexShader = `uniform float clock;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n#ifdef USE_INSTANCING\n{ float ph = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.61; ${code} }\n#endif`) }
    m.customProgramCacheKey = () => code
    return m
  }

  // Land with a lake in front of it, hills behind.
  const lake = (x, z) => { const a = (x + 2) / 27; const b = (z - 21.5) / (6.4 + Math.sin(x * 0.22) * 1.1); return a * a + b * b }
  const land = new THREE.PlaneGeometry(520, 420, 260, 210).rotateX(-Math.PI / 2).translate(0, 0, -70)
  const at = land.attributes.position
  const tints = []
  const [g1, g2, g3, ink] = ['#6c9a48', '#5a8a3e', '#8a9a5a', ''].map((x) => new THREE.Color(x || '#fff'))
  for (let i = 0; i < at.count; i++) {
    const [x, z] = [at.getX(i), at.getZ(i)]
    const far = Math.max(0, Math.hypot(x * 0.8, z) - 52)
    const deep = lake(x, z)
    at.setY(i, (far > 0 && z < 20 ? (1 - Math.cos(Math.min(1, far / 110) * Math.PI)) * (6 + 5 * Math.sin(x * 0.035) + 3 * Math.sin(z * 0.05 + x * 0.02)) : 0) - (deep < 1.12 ? 1.6 * Math.min(1, (1.12 - deep) * 5) : 0))
    ink.copy(g1).lerp(g2, 0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(z * 0.13) * 2)).lerp(g3, deep > 1 && deep < 1.3 ? 0.6 : 0).multiplyScalar((0.94 + rnd() * 0.12) * (night ? 0.42 : 1))
    tints.push(ink.r, ink.g, ink.b)
  }
  land.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3))
  land.computeVertexNormals()
  add(new THREE.Mesh(land, grounded(new THREE.MeshLambertMaterial({ vertexColors: true }), noise, { rough: 0.6 })), false)
  const water = new THREE.Mesh(new THREE.PlaneGeometry(64, 20).rotateX(-Math.PI / 2).translate(-2, -0.22, 21.5), new THREE.ShaderMaterial({
    uniforms: { ...(mirror?.uniforms ?? { mirror: { value: null }, mirrorAt: { value: new THREE.Matrix4() } }), noise: { value: noise }, clock, low: { value: new THREE.Color(night ? '#1c2750' : '#79aecd') }, deep: { value: new THREE.Color(night ? '#03070f' : '#12404a') }, shine: { value: mirror ? 1 : 0 } },
    vertexShader: 'uniform mat4 mirrorAt; varying vec3 at; varying vec4 seen; void main() { at = position; seen = mirrorAt * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D mirror, noise; uniform vec3 low, deep; uniform float clock, shine; varying vec3 at; varying vec4 seen;
      void main() {
        vec2 w = vec2(texture2D(noise, at.xz / 9.0 + clock * 0.013).g, texture2D(noise, at.zx / 7.0 - clock * 0.011).g) - 0.5;
        float slant = pow(1.0 - normalize(cameraPosition - at).y, 2.0);
        vec3 above = shine > 0.5 ? min(texture2D(mirror, seen.xy / seen.w + w * vec2(0.02, 0.06), 0.6).rgb, vec3(4.0)) : low;
        gl_FragColor = vec4(mix(deep, above, 0.3 + 0.6 * slant), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  scene.add(water)

  // The test track, paths and a car park.
  const tar = grounded(new THREE.MeshStandardMaterial({ color: '#3d434c', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), noise, { rough: 0.5 })
  add(new THREE.Mesh(band(-1.05, 1.05, 0.05), tar), false)
  const candy = canvasTexture(8, 4, (x) => { x.fillStyle = '#e8edf2'; x.fillRect(0, 0, 8, 4); x.fillStyle = '#d8323a'; x.fillRect(0, 0, 4, 4) })
  candy.wrapS = THREE.RepeatWrapping
  candy.repeat.set(1.5, 1)
  for (const s of [-1, 1]) add(new THREE.Mesh(band(s * 1.05, s * 1.27, 0.07), new THREE.MeshStandardMaterial({ map: candy, roughness: 0.7 })), false)
  const slab = (x, z, w, d, paint = '#a9adb0', y = 0.04) => [new THREE.BoxGeometry(w, 0.06, d).translate(x, y, z), paint]
  const paths = [slab(0, -1.2, 62, 1.5), slab(0, 3.4, 1.7, 11), slab(-20.2, -3, 1.4, 14), slab(6, -7, 1.3, 13), slab(19.5, -4, 1.4, 17), slab(-7, -7, 1.3, 13), ...Object.values(PLOTS).map(([x, z, w, d]) => slab(x, z, w, d, '#bfc3c4', 0.05))]
  add(new THREE.Mesh(painted([...paths, slab(-1.6, 6.8, 10.5, 4.6, '#565c65', 0.055), ...Array.from({ length: 12 }, (_, k) => slab(-6.4 + k * 0.88, 5.6, 0.06, 1.8, '#eef1f4', 0.065)), ...Array.from({ length: 12 }, (_, k) => slab(-6.4 + k * 0.88, 8, 0.06, 1.8, '#eef1f4', 0.065))]), matt({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })), false)
  const parked = []
  for (let k = 0; k < 22; k++) if (rnd() < Math.min(0.95, 0.25 + staff / 420)) parked.push({ x: -5.96 + (k % 11) * 0.88, z: k < 11 ? 5.6 : 8, y: 0.08, color: ['#e9ecf0', '#30353d', '#b9242c', '#2d5fb3', '#8b939f', '#d9b13b', color][Math.floor(rnd() * 7)], sx: 1 })
  add(copies(painted([[block(0.54, 0.2, 1.26, 0, 0.2, 0), '#ffffff'], [block(0.46, 0.18, 0.66, 0, 0.38, -0.05), '#5c6672'], ...[-0.26, 0.26].flatMap((x) => [-0.4, 0.4].map((z) => [new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10).rotateZ(Math.PI / 2).translate(x, 0.12, z), '#1a1c20']))]), matt({ roughness: 0.35 }), parked))

  // The buildings.
  const walls = []
  const lit = []
  const solid = []
  const signs = []
  const fans = []
  const cranes = []
  const steam = []
  const flags = [[-3.4, 1.2, 3.6], [-1.9, 1.2, 3.6], [1.9, 1.2, 3.6], [3.4, 1.2, 3.6]]
  const tops = {}
  for (const id of PLACES) {
    const [px, pz, pw, pd] = PLOTS[id]
    const { level: l, building } = levels[id]
    const move = ([g, paint]) => [g.translate(px, 0.06, pz), paint]
    if (l > 0) {
      const b = BUILD[id](l, c)
      walls.push(...b.walls.map(([x, y, z, w, h, d, paint]) => ({ x: px + x, y: y + 0.06, z: pz + z, sx: w, sy: h, sz: d, color: paint })))
      solid.push(...b.solid.map(move))
      lit.push(...b.glow.map(move))
      if (b.sign) signs.push([px + b.sign[0], b.sign[1], pz + b.sign[2], b.sign[3]])
      if (b.fan) fans.push([px + b.fan[0], b.fan[1], pz + b.fan[2], b.fan[3]])
      if (b.flag) flags.push([px + b.flag[0], pz + b.flag[1], b.flag[2]])
      if (b.steam) steam.push([px + b.steam[0], b.steam[1], pz + b.steam[2]])
      tops[id] = b.top
    } else {
      // A plot still to be built on: bare earth inside a fence.
      solid.push(slab(px, pz, pw * 0.9, pd * 0.9, '#9b8560', 0.07))
      const [w, d] = [pw * 0.45, pd * 0.45]
      for (const s of [-1, 1]) { for (let k = 0; k <= 8; k++) solid.push([block(0.08, 0.6, 0.08, px - w + (k * w) / 4, 0.3, pz + s * d), '#d9dde2']); solid.push([block(w * 2, 0.07, 0.05, px, 0.52, pz + s * d), '#e8963a'], [block(0.05, 0.07, d * 2, px + s * w, 0.52, pz), '#e8963a']) }
      tops[id] = 1.2
    }
    if (building) {
      // Scaffolding round it, and a crane that swings its load about.
      const high = Math.max(2.4, tops[id] + 0.6)
      const [w, d] = [pw * 0.46, pd * 0.47]
      for (let k = 0; k <= 6; k++) for (const s of [-1, 1]) solid.push([block(0.07, high, 0.07, px - w + (k * w) / 3, high / 2, pz + s * d), '#e2a33a'])
      for (let y = 1; y < high; y += 1.05) for (const s of [-1, 1]) solid.push([block(w * 2, 0.06, 0.06, px, y, pz + s * d), '#e2a33a'], [block(0.06, 0.06, d * 2, px + s * w, y, pz), '#e2a33a'], [block(w * 2, 0.04, 0.42, px, y - 0.06, pz + s * (d + 0.18)), '#b98d55'])
      const tall = high + 5
      solid.push([block(0.42, tall, 0.42, px + w + 0.5, tall / 2, pz - d - 0.4), '#f2b632'])
      const arm = new THREE.Group()
      arm.add(new THREE.Mesh(painted([[block(9, 0.3, 0.3, 3, 0, 0), '#f2b632'], [block(1.1, 0.7, 0.8, -1.4, -0.2, 0), '#59626f'], [block(0.6, 0.7, 0.6, 0, -0.3, 0.3), '#e9edf2'], [block(0.04, 3, 0.04, 6.2, -1.6, 0), '#22262d'], [block(1.4, 0.24, 0.5, 6.2, -3.1, 0), '#c0522f']]), matt()))
      arm.position.set(px + w + 0.5, tall, pz - d - 0.4)
      arm.traverse((o) => { o.castShadow = true })
      scene.add(arm)
      cranes.push({ arm, k: rnd() * 6, spark: [px, high * 0.6, pz + d, w] })
      tops[id] = high + 0.6
    }
  }
  // Windows want an instanced box of any size; each group of colours is drawn once.
  add(copies(block(1, 1, 1, 0, 0.5, 0), facade(new THREE.MeshStandardMaterial({ roughness: 0.6 }), noise, { lit: night ? 1.15 : 0.22 }), walls))
  add(new THREE.Mesh(painted(solid), matt()))
  if (lit.length) { const m = add(new THREE.Mesh(painted(lit), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })), false, false); m.material.color.setScalar(night ? 2.6 : 1.5) }
  for (const [x, y, z, w] of signs) {
    const t = canvasTexture(1024, 160, (q, W, H) => { q.fillStyle = night ? '#0b0e14' : color; q.fillRect(0, 0, W, H); q.fillStyle = night ? color : ink2; q.textAlign = 'center'; q.textBaseline = 'middle'; let s = 130; do q.font = `850 ${s}px 'Archivo Variable', system-ui, sans-serif`; while (q.measureText(name.toUpperCase()).width > W - 30 && (s -= 4) > 40); q.fillText(name.toUpperCase(), W / 2, H / 2 + 6) })
    const m = add(new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 160) / 1024).translate(x, y + (w * 80) / 1024, z), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide })), false, false)
    m.material.color.setScalar(night ? 2.4 : 1)
  }
  const blades = fans.map(([x, y, z, r]) => {
    const m = add(new THREE.Mesh(painted([[new THREE.SphereGeometry(r * 0.2, 14, 10), '#2c333e'], ...Array.from({ length: 7 }, (_, k) => [new THREE.BoxGeometry(0.06, r * 0.78, r * 0.3).rotateY(0.5).translate(0, r * 0.56, 0).rotateX((k / 7) * Math.PI * 2), k ? '#59626f' : color])]), matt()))
    m.position.set(x, y, z)
    return m
  })
  const cloth = new THREE.PlaneGeometry(1.15, 0.72, 10, 2).translate(0.6, -0.36, 0)
  const banner = alive(new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.8 }), 'transformed.z += sin(position.x * 5.0 - clock * 6.0 + ph * 3.0) * 0.13 * position.x;')
  add(copies(cloth, banner, flags.map(([x, z, h]) => ({ x, y: h, z }))))
  add(copies(new THREE.CylinderGeometry(0.035, 0.045, 1, 8).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#e9edf2', metalness: 0.5, roughness: 0.4 }), flags.map(([x, z, h]) => ({ x, y: 0, z, sy: h + 0.08 }))))

  // Trees wherever there is room, thickest round the edge, and long grass by the water.
  const open = (x, z, r) => lake(x, z) > 1.25 && Object.values(PLOTS).every(([a, b, w, d]) => Math.abs(x - a) > w / 2 + r || Math.abs(z - b) > d / 2 + r) && !(Math.abs(z + 1.2) < 1 + r && Math.abs(x) < 32) && !(Math.abs(x + 1.6) < 5.6 + r && z > 3.6 && z < 9.6) && [-20.2, 6, 19.5, -7, 0].every((v) => Math.abs(x - v) > 0.8 + r || z > 10 || z < -14)
  const track = Array.from({ length: 160 }, (_, k) => LOOP.getPointAt(k / 160))
  const clear = (x, z, r) => track.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > (1.5 + r) ** 2)
  const wood = []
  for (let k = 0; k < 5200 && wood.length < (level > 1 ? 420 : 190); k++) {
    const [x, z] = [(rnd() - 0.5) * 170, 34 - rnd() * 120]
    const out = Math.max(Math.abs(x) / 42, (z < 0 ? -z : 0) / 22, z > 13 ? 2 : 0)
    if (out < 1 ? rnd() > 0.1 : rnd() > 0.55) continue
    if (z > 30 && Math.abs(x) < 34) continue // never between the camera and the campus
    if (!open(x, z, 0.9) || !clear(x, z, 0.9)) continue
    const s = out < 1 ? 0.5 + rnd() * 0.18 : 0.95 + rnd() * 0.6
    const far = Math.max(0, Math.hypot(x * 0.8, z) - 52)
    const y = far > 0 && z < 20 ? (1 - Math.cos(Math.min(1, far / 110) * Math.PI)) * (6 + 5 * Math.sin(x * 0.035) + 3 * Math.sin(z * 0.05 + x * 0.02)) : 0
    wood.push({ x, y: y - 0.1, z, sx: s, ry: rnd() * 6.3, color: ['#6a9c46', '#588c3f', '#7aa94f', '#8aa84c', '#6a9c46', '#588c3f', '#c09a3f'][Math.floor(rnd() * 7)] })
  }
  const { m: leaf, dress } = leafy('round', sky.sunDir)
  add(copies(crown('round', level > 1 ? 0.42 : 0.22), dress(alive(leaf, 'transformed.x += sin(clock * 1.3 + ph * 7.0) * 0.03 * position.y;')), wood))
  add(copies(new THREE.CylinderGeometry(0.09, 0.19, 2.6, 7).translate(0, 1.3, 0), new THREE.MeshLambertMaterial({ color: '#6d4f36' }), wood.map((w) => ({ ...w, color: null }))))
  if (level > 0) {
    const reeds = []
    for (let k = 0; k < 9000 && reeds.length < (level > 1 ? 2600 : 900); k++) { const [x, z] = [(rnd() - 0.5) * 66, 11 + rnd() * 21]; const d = lake(x, z); if (d > 1.06 && d < 1.7 && clear(x, z, 0.4)) reeds.push({ x, y: 0, z, sx: 0.5 + rnd() * 0.5, ry: rnd() * 6, color: ['#86a955', '#9cb765', '#6f9447'][Math.floor(rnd() * 3)] }) }
    const { m, dress: d } = leafy(bladePicture(), sky.sunDir)
    add(copies(tuft(), d(alive(m, 'transformed.x += sin(clock * 2.1 + ph * 5.0) * 0.1 * position.y;')), reeds), false)
  }

  // People on the paths, a few more as the team grows.
  const walks = [[[-30, -1.2], [30, -1.2]], [[0, 9], [0, -2.4]], [[-7, -1.2], [-7, -13]], [[6, -1.2], [6, -13]], [[-20.2, 3.8], [-20.2, -9.8]], [[19.5, 4], [19.5, -12]]]
  const folk = Array.from({ length: Math.round(Math.min(46, 12 + staff / 12)) }, () => { const w = walks[Math.floor(rnd() * rnd() * walks.length)]; return { w, t: rnd(), v: (rnd() < 0.5 ? 1 : -1) * (0.45 + rnd() * 0.3), side: (rnd() - 0.5) * 1.1, long: Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]) } })
  const body = add(copies(painted([[new THREE.CapsuleGeometry(0.09, 0.2, 4, 8).translate(0, 0.38, 0), '#ffffff'], [new THREE.CapsuleGeometry(0.065, 0.16, 3, 8).translate(0, 0.15, 0), '#39404c']]), matt(), folk.map(() => ({ x: 0, z: 0, color: rnd() < 0.6 ? color : ['#e9edf2', '#30353d', accent][Math.floor(rnd() * 3)] }))))
  const heads = add(copies(new THREE.SphereGeometry(0.075, 10, 8).translate(0, 0.62, 0), new THREE.MeshLambertMaterial(), folk.map(() => ({ x: 0, z: 0, color: ['#f0c6a8', '#cc9268', '#8e5a3a', '#4f2f1e', '#e2ae88'][Math.floor(rnd() * 5)] }))))

  const car = buildCar({ ...dressed, tiers: { aero: 1, chassis: 1, tyreCare: 1, reliability: 1 } })
  car.group.scale.setScalar(0.5)
  scene.add(car.group)

  // Lamps along the paths by night.
  const lamps = []
  for (let k = 0; k < 13; k++) lamps.push({ x: -30 + k * 5, y: 1.5, z: -0.25 })
  for (let k = 0; k < 26; k++) { const p = LOOP.getPointAt(k / 26); const t = LOOP.getTangentAt(k / 26); lamps.push({ x: p.x + t.z * 1.7, y: 1.7, z: p.z - t.x * 1.7 }) }
  add(copies(new THREE.CylinderGeometry(0.03, 0.04, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#8b939f' }), lamps.map((l) => ({ x: l.x, y: 0, z: l.z, sy: l.y }))))
  const pool = new THREE.MeshBasicMaterial({ map: canvasTexture(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 1, 32, 32, 31); g.addColorStop(0, 'rgba(255,214,150,.6)'); g.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64) }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  if (night) add(copies(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2), pool, lamps.map((l) => ({ x: l.x, y: 0.1, z: l.z }))), false, false)
  const soft = buildDots(300)
  const bright = buildDots(400, { glow: true, power: level > 0 ? 2.2 : 1 })
  scene.add(soft.points, bright.points)

  // Drag to turn it a little; it sways by itself until then.
  let turn = 0
  let pull = null
  let idle = 1
  const down = (e) => { pull = { x: e.clientX, turn }; renderer.domElement.setPointerCapture?.(e.pointerId) }
  const drag = (e) => { if (pull) { turn = THREE.MathUtils.clamp(pull.turn - (e.clientX - pull.x) * 0.0032, -0.95, 0.95); idle = 0 } }
  const up = () => { pull = null }
  const on = [['pointerdown', down], ['pointermove', drag], ['pointerup', up], ['pointercancel', up]]
  for (const [k, f] of on) renderer.domElement.addEventListener(k, f)

  const o = new THREE.Object3D()
  const spot = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const middle = new THREE.Vector3()
  const long = LOOP.getLength()
  let f = 0.52
  shot.run((ms, dt) => {
    const s = still ? 0 : ms / 1000
    clock.value = s % 3600
    if (!pull) idle = Math.min(1, idle + dt * 0.12)
    const a = turn + (still ? 0 : 0.2 * Math.sin(s * 0.09) * idle)
    const wide = Math.max(1, 1.95 / shot.aspect) ** 0.86
    // On a narrow screen there is only room for part of it: dragging goes along it.
    const away = 82 * Math.min(1.12, wide)
    const slide = Math.max(0, wide - 1.12) * 34
    middle.set(THREE.MathUtils.clamp((a / 0.95) * slide * 1.6, -slide, slide), 0.4 + 2.2 / wide, 0.4)
    camera.position.set(Math.sin(slide ? a * 0.4 : a) * away, away * 0.4, Math.cos(slide ? a * 0.4 : a) * away).add(middle)
    camera.lookAt(middle)
    camera.updateMatrixWorld()
    blades.forEach((b) => { b.rotation.x = s * 5 })
    for (const { arm, k, spark } of cranes) {
      arm.rotation.y = 0.9 + Math.sin(s * 0.16 + k) * 1.25
      if (!still && (s * 1.7 + k) % 3 < 1.4 && Math.random() < 0.6) bright.put(spark[0] + Math.sin(k + Math.floor((s * 1.7 + k) / 3) * 2.3) * spark[3] * 0.8, spark[1], spark[2], 0.7 + Math.random() * 0.8, '#bfe0ff', 1)
    }
    if (!still) for (const [x, y, z] of steam) for (let k = 0; k < 9; k++) { const t = ((s * 0.17 + k / 9) % 1); soft.put(x + t * 2.6 + Math.sin(k * 3 + s) * 0.15, y + t * 2.6, z, 0.7 + t * 2.4, '#f3f5f7', 0.3 * (1 - t) * Math.min(1, t * 8)) }
    // Round the test track: quick on the straights, slower in the bends.
    const p = LOOP.getPointAt(f, spot)
    const way = LOOP.getTangentAt(f, ahead)
    const next = LOOP.getTangentAt((f + 3 / long) % 1, o.position)
    const bend = way.angleTo(next)
    if (!still) f = (f + ((22 - Math.min(13, bend * 34)) * dt) / long) % 1
    car.group.position.set(p.x, 0.07, p.z)
    car.group.rotation.set(0, Math.atan2(-way.z, way.x), 0)
    for (const w of car.wheels) w.rotation.z = -s * 40
    folk.forEach((q, i) => {
      if (!still) q.t += (q.v * dt) / q.long
      if (q.t > 1 || q.t < 0) { q.v *= -1; q.t = Math.min(1, Math.max(0, q.t)) }
      const [[x0, z0], [x1, z1]] = q.w
      const [dx, dz] = [(x1 - x0) / q.long, (z1 - z0) / q.long]
      o.position.set(x0 + (x1 - x0) * q.t - dz * q.side, 0.06 + Math.abs(Math.sin(s * 7 + i)) * 0.03, z0 + (z1 - z0) * q.t + dx * q.side)
      o.rotation.set(0, Math.atan2(dx * Math.sign(q.v), dz * Math.sign(q.v)), 0)
      o.scale.setScalar(1.15)
      o.updateMatrix()
      body.setMatrixAt(i, o.matrix)
      heads.setMatrixAt(i, o.matrix)
    })
    body.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true
    if (night) for (const l of lamps) bright.put(l.x, l.y, l.z, 1.1, '#ffd9a0', 0.75)
    const zoom = renderer.domElement.height / 2 / Math.tan((camera.fov * Math.PI) / 360)
    soft.done(zoom)
    bright.done(zoom)
    // A model on a table: sharp in the middle, soft towards the front and back.
    shot.lens.u.model.value = 0.0055
    shot.lens.u.focus.value = 0.5
    for (const id of PLACES) {
      const [x, z] = PLOTS[id]
      spot.set(x, tops[id] + 0.4, z).project(camera)
      tag(id, spot.x / 2 + 0.5, 0.5 - spot.y / 2)
    }
    if (mirror && shot.lens.level > 1) mirror.draw(renderer, scene, camera, -0.22, [water, soft.points])
    shot.draw(ms)
  })
  return {
    dispose() {
      for (const [k, fn] of on) renderer.domElement.removeEventListener(k, fn)
      shot.dispose([mirror, around, sky, car.names, noise])
    },
  }
}
