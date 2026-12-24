// Light and sky for the 3D view: the time of day a circuit is raced at, a
// painted sky with clouds, the sun, and what shiny things reflect.

import * as THREE from 'three'
import { canvasTexture } from './shapes.js'
import { clamp, dice, smooth } from './trackLine.js'

// top, mid, low   the sky from overhead down to the horizon
// sun             where the sun is (right, up, towards the viewer), its colour and strength
// fill            the light from the sky and from the ground, and its strength
// clouds          how much of the sky they cover, and their lit and shaded sides
// haze            where the distance starts to fade and where it is gone
const DAYS = {
  day: { top: '#2f78c8', mid: '#6fabe0', low: '#cfe3f0', sun: [-0.62, 0.78, 0.42], light: '#fff3dc', power: 3.3, fill: ['#cfe4ff', '#73775c', 1.25], clouds: [0.42, '#ffffff', '#b9c8da'], haze: [340, 1150], shade: 0.45, reflect: 0.6 },
  gold: { top: '#3f74b4', mid: '#93b4d2', low: '#f6d9ae', sun: [-0.86, 0.42, 0.36], light: '#ffd39a', power: 3.7, fill: ['#c4d6f2', '#8a7456', 1.15], clouds: [0.4, '#fff0d8', '#c0a9ac'], haze: [300, 1050], shade: 0.42, reflect: 0.6 },
  cloud: { top: '#6f93b8', mid: '#9db8cf', low: '#d9e2e8', sun: [-0.5, 0.8, 0.45], light: '#fff6e8', power: 2.5, fill: ['#dbe6f2', '#6f7560', 1.6], clouds: [0.68, '#ffffff', '#98a6b6'], haze: [300, 1000], shade: 0.34, reflect: 0.6 },
  dusk: { top: '#1d2a5c', mid: '#7d5a8c', low: '#ff9d5c', sun: [-0.88, 0.34, 0.3], light: '#ffb27a', power: 1.5, fill: ['#93a0d8', '#4c4038', 1.35], clouds: [0.4, '#ffb58a', '#5f4a78'], haze: [300, 1000], shade: 0.3, reflect: 0.7 },
  night: { top: '#04060f', mid: '#0a1024', low: '#27304a', sun: [-0.4, 0.86, 0.32], light: '#cfdcff', power: 1.15, fill: ['#8b9bc8', '#2b2c30', 0.95], clouds: [0.22, '#2a3350', '#11172a'], haze: [260, 1000], shade: 0.4, reflect: 0.8 },
  wet: { top: '#55626f', mid: '#77848f', low: '#a6afb6', sun: [-0.4, 0.88, 0.3], light: '#e6edf4', power: 1.0, fill: ['#cdd8e2', '#565c55', 1.9], clouds: [0.95, '#a4afb9', '#5b6772'], haze: [130, 720], shade: 0.16, reflect: 0.9 },
  wetnight: { top: '#05070e', mid: '#0d121e', low: '#262d3b', sun: [-0.4, 0.86, 0.32], light: '#cfdcff', power: 0.9, fill: ['#8494b8', '#26272b', 1.0], clouds: [0.9, '#232a3a', '#0c101a'], haze: [130, 720], shade: 0.25, reflect: 1 },
}

// Smooth random hills, for clouds: about 0 to 1, five sizes of bump added up.
function bumps(rnd) {
  const N = 64
  const grid = Float32Array.from({ length: N * N }, () => rnd())
  const at = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y)
    const u = x - i, v = y - j
    const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
    const g = (p, q) => grid[(((q % N) + N) % N) * N + (((p % N) + N) % N)]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
  }
  return (x, y) => { let s = 0, k = 0.5; for (let o = 0; o < 5; o++) { s += at(x, y) * k; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; k /= 2 } return s / 0.97 }
}

// The sky as a picture: all the way round, and from the horizon to overhead.
function paintSky(look, dark, seed) {
  const W = 800, H = 200
  const rnd = dice(seed)
  const cloud = bumps(rnd)
  const [top, mid, low, lit, dim, light] = [look.top, look.mid, look.low, look.clouds[1], look.clouds[2], look.light].map((c) => { const k = parseInt(c.slice(1), 16); return [k >> 16, (k >> 8) & 255, k & 255] })
  const sun = new THREE.Vector3(...look.sun).normalize()
  return canvasTexture(W, H, (x) => {
    const img = x.createImageData(W, H)
    for (let j = 0; j < H; j++) {
      const up = Math.sin((1 - (j + 0.5) / H) * (Math.PI / 2))
      const flat = Math.sqrt(1 - up * up)
      const a = smooth(up / 0.32)
      const b = smooth((up - 0.2) / 0.75)
      for (let i = 0; i < W; i++) {
        const turn = (i / W) * Math.PI * 2
        const dx = Math.cos(turn) * flat, dz = Math.sin(turn) * flat
        const near = Math.max(0, dx * sun.x + up * sun.y + dz * sun.z)
        const glow = dark ? 0 : near ** 6 * 0.28 + near ** 90 * 0.5 + (near > 0.9985 ? 1 : 0)
        // Clouds on a flat layer overhead, crowding together towards the horizon.
        const k = 1.5 / (up + 0.16)
        const h = cloud(dx * k + 20, dz * k + 20)
        const edge = 1 - look.clouds[0] * 0.62
        const cover = smooth((h - edge) / 0.16) * smooth((up - 0.015) / 0.12)
        const shade = clamp((h - cloud(dx * k + 20 + sun.x * 0.22, dz * k + 20 + sun.z * 0.22)) * 3.2 + 0.62, 0, 1)
        for (let c = 0; c < 3; c++) {
          let v = (low[c] * (1 - a) + mid[c] * a) * (1 - b) + top[c] * b
          v += (light[c] - v) * Math.min(1, glow)
          v += (dim[c] + (lit[c] - dim[c]) * shade + (255 - lit[c]) * near ** 8 * 0.4 - v) * cover * 0.92
          img.data[(j * W + i) * 4 + c] = v
        }
        img.data[(j * W + i) * 4 + 3] = 255
      }
    }
    x.putImageData(img, 0, 0)
    if (dark && look.clouds[0] < 0.5) for (let k = 0; k < 420; k++) { x.fillStyle = `rgba(235,240,255,${0.25 + rnd() * 0.65})`; const s = rnd() < 0.07 ? 1.8 : 1; x.fillRect(rnd() * W, rnd() ** 1.4 * H * 0.8, s, s) }
  })
}

export function buildSky(kind, wet, seed) {
  const dark = kind === 'night'
  const look = wet ? DAYS[dark ? 'wetnight' : 'wet'] : DAYS[kind]
  const group = new THREE.Group()
  const picture = paintSky(look, dark, seed)
  picture.wrapS = THREE.RepeatWrapping
  const dome = new THREE.SphereGeometry(1500, 48, 24)
  const p = dome.attributes.position
  for (let i = 0; i < p.count; i++) dome.attributes.uv.setXY(i, dome.attributes.uv.getX(i), Math.max(0.004, Math.asin(clamp(p.getY(i) / 1500, -1, 1)) / (Math.PI / 2)))
  // The sphere's own picture runs the other way round from the angle used above.
  dome.scale(-1, 1, 1)
  const heaven = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ map: picture, side: THREE.DoubleSide, fog: false, depthWrite: false }))
  heaven.renderOrder = -1
  heaven.frustumCulled = false
  const sunDir = new THREE.Vector3(...look.sun).normalize()
  const sun = new THREE.DirectionalLight(look.light, look.power)
  sun.position.copy(sunDir).multiplyScalar(420)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -270, right: 270, top: 230, bottom: -230, near: 20, far: 900 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.35
  const fill = new THREE.HemisphereLight(...look.fill)
  group.add(heaven, sun, sun.target, fill)

  // What bodywork, water and a wet road reflect: this sky, over dark ground.
  const reflection = (renderer) => {
    const small = new THREE.Scene()
    const floor = new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI / 2).translate(0, -40, 0), new THREE.MeshBasicMaterial({ color: dark ? '#0c0e13' : '#4c5046' }))
    const copy = new THREE.Mesh(dome, heaven.material)
    small.add(copy, floor)
    // At night the lamps round the circuit show in the paintwork.
    if (dark) for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; const m = new THREE.Mesh(new THREE.BoxGeometry(90, 26, 90).translate(Math.cos(a) * 420, 190, Math.sin(a) * 420), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.7, 4.1) })); small.add(m) }
    const maker = new THREE.PMREMGenerator(renderer)
    const target = maker.fromScene(small, 0, 1, 3000)
    maker.dispose()
    small.traverse((o) => { if (o !== copy && o.geometry) { o.geometry.dispose(); o.material.dispose() } })
    return target
  }
  return { group, sun, sunDir, dark, shade: look.shade, reflect: look.reflect, reflection, fog: new THREE.Fog(look.low, ...look.haze) }
}
