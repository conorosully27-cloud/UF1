// What grows and stands round a circuit in the 3D view: trees with leaves,
// tufts of grass, people, and the shading that gives the ground, the road and
// the buildings their grain. Shapes and pictures are made in code.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { canvasTexture } from './shapes.js'
import { dice } from './trackLine.js'

// Smooth noise that tiles, in shades of grey: cloudy in red, finer in green, specks in blue.
export function noiseTexture(size = 256) {
  const rnd = dice('noise')
  const data = new Uint8Array(size * size * 4)
  const layer = (cells, sizes) => {
    const grids = Array.from({ length: sizes }, (_, o) => { const n = cells * 2 ** o; return { n, v: Float32Array.from({ length: n * n }, () => rnd()) } })
    return (x, y) => {
      let s = 0, k = 0.5
      for (const { n, v } of grids) {
        const px = (x / size) * n, py = (y / size) * n
        const i = Math.floor(px), j = Math.floor(py)
        let a = px - i, b = py - j
        a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b)
        const g = (p, q) => v[(q % n) * n + (p % n)]
        s += ((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b) * k
        k /= 2
      }
      return s
    }
  }
  const [cloudy, fine] = [layer(4, 5), layer(24, 3)]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const put = (v) => Math.max(0, Math.min(255, (v - 0.5) * 2.1 * 128 + 128))
    data.set([put(cloudy(x, y)), put(fine(x, y) * 1.12), rnd() * 255, 255], (y * size + x) * 4)
  }
  const t = new THREE.DataTexture(data, size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

// Adds to a material's own shading: `head` declares, `color`, `rough` and `last` run
// after the colour, the roughness and the light. `at` is where a point is in the world.
function extend(material, { uniforms = {}, head = '', color = '', rough = '', bump = '', last = '', vertexHead = '', vertex = '', id }) {
  const was = material.onBeforeCompile
  material.onBeforeCompile = (s, r) => {
    was?.call(material, s, r)
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 at;\n${vertexHead}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 q = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          q = instanceMatrix * q;
        #endif
        at = (modelMatrix * q).xyz; }
        ${vertex}`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 at;\n${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${bump}`)
      .replace('#include <opaque_fragment>', `${last}\n#include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => id
  return material
}

// Grass, sand and hillsides: patches of light and dark at every size, and mown stripes.
export const grounded = (material, noise, { mown = 0, rough = 1 } = {}) => extend(material, {
  id: `ground-${mown}-${rough}`,
  uniforms: { noise: { value: noise } },
  head: 'uniform sampler2D noise;',
  color: /* glsl */`{
    float far = distance(cameraPosition, at);
    float big = texture2D(noise, at.xz / 190.0).r, mid = texture2D(noise, at.zx / 47.0).r, small = texture2D(noise, at.xz / 11.0).g;
    float tiny = texture2D(noise, at.xz / 2.6).g;
    float v = 1.0 + (big - 0.5) * 0.55 + (mid - 0.5) * 0.5 + ((small - 0.5) * 0.5 + (tiny - 0.5) * 0.7 * smoothstep(70.0, 12.0, far)) * ${rough.toFixed(2)};
    diffuseColor.rgb *= v;
    // Dry patches turn a little yellow, lush ones a little blue.
    diffuseColor.rgb *= mix(vec3(0.9, 1.0, 0.95), vec3(1.14, 1.03, 0.82), smoothstep(0.3, 0.72, mid * 0.6 + big * 0.4));
    ${mown ? `diffuseColor.rgb *= 1.0 + ${mown.toFixed(2)} * (smoothstep(0.47, 0.53, abs(fract((at.x + at.z * 0.35) / 15.0) * 2.0 - 1.0)) - 0.5);` : ''}
  }`,
})

// Tarmac: stones in it, worn patches, and in the wet a film of water with
// puddles that hold a picture of what stands above (`mirror`, mirror.js).
// `shine` is how much of that shows on a road that is not under water.
export const tarmac = (material, noise, { wet = false, mirror = null, shine = 0 } = {}) => extend(material, {
  id: `road-${wet}-${!!mirror}`,
  uniforms: { noise: { value: noise }, shine: { value: shine }, ...(mirror?.uniforms ?? {}) },
  head: `uniform sampler2D noise; uniform float shine; float gPool; vec3 gTilt;
    ${mirror ? 'uniform sampler2D mirror; uniform mat4 mirrorAt;' : ''}`,
  color: /* glsl */`{
    float far = distance(cameraPosition, at);
    float close = smoothstep(60.0, 6.0, far);
    float stone = texture2D(noise, at.xz / 1.9).b, grit = texture2D(noise, at.xz / 3.7).g, worn = texture2D(noise, at.xz / 29.0).r, big = texture2D(noise, at.zx / 83.0).r;
    diffuseColor.rgb *= 1.0 + (stone - 0.5) * 0.34 * close + (grit - 0.5) * 0.3 * close + (worn - 0.5) * 0.42 + (big - 0.5) * 0.25;
    gPool = ${wet ? 'smoothstep(0.47, 0.6, worn * 0.66 + big * 0.34)' : '0.0'};
    gTilt = vec3((texture2D(noise, at.xz / 2.3).g - 0.5), 0.0, (texture2D(noise, at.zx / 2.3 + 0.37).g - 0.5));
    ${wet ? 'diffuseColor.rgb *= mix(0.62, 0.4, gPool);' : ''}
  }`,
  rough: wet ? 'roughnessFactor = mix(0.26, 0.03, gPool);' : 'roughnessFactor *= 0.92 + 0.16 * texture2D(noise, at.xz / 3.7).g;',
  bump: `normal = normalize(normal + (viewMatrix * vec4(gTilt * ${wet ? '(0.24 * (1.0 - gPool) + 0.015)' : '0.2 * smoothstep(50.0, 8.0, distance(cameraPosition, at))'}, 0.0)).xyz);`,
  last: mirror ? /* glsl */`{
    vec3 eye = normalize(cameraPosition - at);
    float slant = pow(1.0 - clamp(eye.y, 0.0, 1.0), 2.6);
    vec4 q = mirrorAt * vec4(at, 1.0);
    vec2 uv = q.xy / q.w + gTilt.xz * vec2(0.035, 0.11) * (1.0 - 0.9 * gPool);
    vec3 above = texture2D(mirror, uv, ${wet ? '(1.0 - gPool) * 2.4' : '3.2'}).rgb;
    float much = ${wet ? 'mix(0.1 + 0.5 * slant, 0.22 + 0.78 * slant, gPool)' : 'shine * slant'} * smoothstep(1.2, 0.4, at.y);
    outgoingLight = outgoingLight * (1.0 - much * 0.6) + min(above, vec3(5.0)) * much;
  }` : '',
})

// Walls of windows at their real size on a building of any size: glass that
// catches the sky by day, rooms with the lights on by night.
export const facade = (material, noise, { lit = 0 } = {}) => extend(material, {
  id: `facade-${lit > 0}`,
  uniforms: { noise: { value: noise }, lit: { value: lit } },
  vertexHead: 'varying vec3 inside; varying vec3 side; varying float who;',
  vertex: `
    #ifdef USE_INSTANCING
      vec3 big = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      inside = position * big; side = normal; who = fract(instanceMatrix[3][0] * 0.137 + instanceMatrix[3][2] * 0.311);
    #endif`,
  head: 'uniform sampler2D noise; uniform float lit; varying vec3 inside; varying vec3 side; varying float who; float gPane; float gRoom; vec2 gAt; float hashed(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  color: /* glsl */`{
    float wall = 1.0 - step(0.5, abs(side.y));
    float along = abs(side.x) > 0.5 ? inside.z : inside.x;
    // Some have rows of windows, some have bands of glass.
    float bands = step(0.62, who);
    vec2 cell = vec2(mix(0.92, 1.9, bands), mix(1.05, 1.2, step(0.5, fract(who * 7.0))));
    vec2 q = vec2(along, inside.y) / cell; gAt = floor(q); vec2 f = fract(q);
    vec2 w = fwidth(q) + 1e-4;
    vec2 a = vec2(mix(0.2, 0.03, bands), 0.24);
    vec2 on = smoothstep(a - w, a + w, f) * (1.0 - smoothstep(1.0 - a * vec2(1.0, 0.75) - w, 1.0 - a * vec2(1.0, 0.75) + w, f));
    float blur = smoothstep(0.35, 0.9, max(w.x, w.y));
    gPane = wall * mix(on.x * on.y, 0.4, blur) * step(0.7, inside.y);
    float h = hashed(gAt + floor(who * 91.0) + side.xz * 7.0);
    gRoom = mix(step(0.52, h), 0.45, blur) * gPane;
    float stain = texture2D(noise, vec2(along, inside.y) / 9.0).r;
    diffuseColor.rgb *= 0.86 + 0.3 * stain;
    diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 2.6, inside.y)); // darker at the foot
    diffuseColor.rgb *= 1.0 - 0.16 * wall * smoothstep(0.9, 0.98, f.y) * (1.0 - blur);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.07, 0.095) * (0.7 + 0.8 * h), gPane * 0.92);
  }`,
  rough: 'roughnessFactor = mix(roughnessFactor, 0.09, gPane);',
  last: 'if (lit > 0.0) { float h = hashed(gAt * 1.7 + who); vec3 lamp = h < 0.5 ? vec3(1.0, 0.72, 0.38) : h < 0.8 ? vec3(1.0, 0.88, 0.66) : vec3(0.55, 0.78, 1.0); outgoingLight += lamp * gRoom * lit * (0.35 + 1.3 * hashed(gAt + 9.0)); }',
})

// ---- Trees ----

const leafPicture = (kind) => {
  const rnd = dice(`leaf-${kind}`)
  const t = canvasTexture(256, 256, (x, w) => {
    x.clearRect(0, 0, w, w)
    const leaf = (cx, cy, l, wide, a, v) => {
      x.save()
      x.translate(cx, cy)
      x.rotate(a)
      x.fillStyle = `rgb(${v},${v},${Math.round(v * 0.86)})`
      x.beginPath()
      x.moveTo(-l / 2, 0)
      x.quadraticCurveTo(0, -wide, l / 2, 0)
      x.quadraticCurveTo(0, wide, -l / 2, 0)
      x.fill()
      x.restore()
    }
    if (kind === 'round') for (let k = 0; k < 330; k++) {
      const a = rnd() * 6.283
      const r = Math.sqrt(rnd()) * 112 * (0.86 + 0.14 * Math.sin(a * 5))
      leaf(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 24 + rnd() * 16, 8 + rnd() * 5, rnd() * 6.283, 120 + (k / 330) * 110 + rnd() * 25)
    }
    if (kind === 'pine') for (let k = 0; k < 420; k++) {
      // A bough from the left edge to the right, with needles hanging off it.
      const u = rnd()
      const s = rnd() < 0.5 ? -1 : 1
      const long = (1 - u * 0.82) * 92 * (0.6 + rnd() * 0.5)
      x.strokeStyle = `rgb(${110 + rnd() * 130},${120 + rnd() * 130},${100 + rnd() * 90})`
      x.lineWidth = 3 + rnd() * 3
      x.beginPath()
      x.moveTo(4 + u * 236, 128)
      x.quadraticCurveTo(14 + u * 236, 128 + s * long * 0.5, 26 + u * 222, 128 + s * long)
      x.stroke()
    }
    if (kind === 'palm') {
      x.strokeStyle = 'rgb(190,180,130)'
      x.lineWidth = 7
      x.beginPath(); x.moveTo(0, 128); x.lineTo(250, 128); x.stroke()
      for (let k = 0; k < 74; k++) for (const s of [-1, 1]) {
        const u = k / 74
        const long = Math.sin(Math.min(1, u * 1.5 + 0.22) * Math.PI * 0.62) * 112 * (1 - u * 0.35)
        const v = 140 + rnd() * 100
        x.strokeStyle = `rgb(${v},${v},${v * 0.8})`
        x.lineWidth = 4.5
        x.beginPath(); x.moveTo(u * 244, 128); x.quadraticCurveTo(u * 244 + 16, 128 + s * long * 0.6, Math.min(254, u * 244 + 34), 128 + s * long); x.stroke()
      }
    }
  })
  t.anisotropy = 4
  return t
}

// A leafy card: a square of the picture, facing `out`, turned by `roll`.
function card(at, out, size, roll, shade, normal, stretch = 1) {
  const g = new THREE.PlaneGeometry(size * stretch, size).rotateZ(roll).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out)).translate(at.x, at.y, at.z).toNonIndexed()
  const n = g.attributes.position.count
  for (let i = 0; i < n; i++) g.attributes.normal.setXYZ(i, normal.x, normal.y, normal.z)
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(shade), 3))
  return g
}

// The top of a tree. `many` is how thick with leaves it is.
export function crown(kind, many = 1) {
  const rnd = dice(`crown-${kind}`)
  const list = []
  if (kind === 'palm') {
    const fronds = Math.round(13 * Math.max(0.55, many))
    for (let k = 0; k < fronds; k++) {
      const droop = 0.8 + (k % 3) * 0.32
      const long = 2.7 - (k % 3) * 0.12
      const g = new THREE.PlaneGeometry(long, 1.25, many < 0.6 ? 4 : 5, 2).rotateX(-Math.PI / 2).translate(long / 2, 0, 0).toNonIndexed()
      const p = g.attributes.position
      const shades = []
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / long
        p.setY(i, 0.95 * u - droop * 1.75 * u * u - Math.abs(p.getZ(i)) * 0.42)
        p.setX(i, p.getX(i) * (1 - 0.2 * u * droop))
        const v = 0.62 + 0.45 * u - (k % 3) * 0.1
        shades.push(v, v, v)
        g.attributes.normal.setXYZ(i, 0.45 * u, 0.9, 0)
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
      list.push(g.rotateY((k / fronds) * Math.PI * 2 + (k % 3) * 0.23).translate(0, 4.42, 0))
    }
  } else if (kind === 'pine') {
    const tiers = 8
    for (let t = 0; t < tiers; t++) {
      const u = t / (tiers - 1)
      const long = 1.75 * (1 - u) ** 0.85 + 0.28
      const boughs = Math.max(3, Math.round((7 - 3.5 * u) * many))
      for (let k = 0; k < boughs; k++) {
        const a = (k / boughs) * Math.PI * 2 + t * 0.77 + rnd() * 0.3
        const g = new THREE.PlaneGeometry(long, long * 0.95, 1, 2).rotateX(-Math.PI / 2).translate(long / 2, 0, 0).toNonIndexed()
        const p = g.attributes.position
        const shades = []
        for (let i = 0; i < p.count; i++) {
          const r = p.getX(i) / long
          p.setY(i, -r * r * long * 0.42 + r * 0.1 - Math.abs(p.getZ(i)) * 0.38)
          const v = (0.42 + 0.62 * r) * (0.78 + 0.3 * u)
          shades.push(v, v, v)
          g.attributes.normal.setXYZ(i, 0.62, 0.78, 0)
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
        list.push(g.rotateY(a).translate(0, 1.0 + u * 4.1, 0))
      }
    }
  } else {
    // Leaves over a few round masses, darker inside and underneath.
    const mass = [[0, 3.0, 0, 1.5], [1.05, 2.45, 0.4, 1.1], [-0.95, 2.35, -0.6, 1.1], [-0.4, 2.45, 1.05, 1.0], [0.35, 2.5, -1.1, 1.0], [0.1, 3.95, 0.1, 0.95]]
    const middle = new THREE.Vector3(0, 2.75, 0)
    const leaves = Math.round(64 * many)
    for (let k = 0; k < leaves; k++) {
      const [x, y, z, r] = mass[k % mass.length]
      const up = 1 - 2 * ((k * 0.618034 + 0.12) % 1) * 0.86
      const a = k * 2.39996
      const flat = Math.sqrt(Math.max(0, 1 - up * up))
      const out = new THREE.Vector3(Math.cos(a) * flat, up, Math.sin(a) * flat)
      const at = new THREE.Vector3(x, y, z).addScaledVector(out, r * 0.8)
      const normal = at.clone().sub(middle).normalize().multiplyScalar(0.75).addScaledVector(out, 0.35).normalize()
      const shade = 0.42 + 0.34 * Math.max(0, Math.min(1, (at.y - 1.6) / 2.8)) + 0.32 * Math.min(1, at.distanceTo(middle) / 1.7)
      out.x += (rnd() - 0.5) * 0.9; out.y += (rnd() - 0.5) * 0.9; out.z += (rnd() - 0.5) * 0.9
      list.push(card(at, out.normalize(), 1.4 + rnd() * 0.55, rnd() * 6.28, shade, normal))
    }
  }
  return mergeGeometries(list)
}

// Leaves: cut out of their picture, lit all the way round, and glowing when the
// sun is behind them.
export function leafy(kind, sun) {
  const m = new THREE.MeshLambertMaterial({ map: typeof kind === 'string' ? leafPicture(kind) : kind, vertexColors: typeof kind === 'string', alphaTest: 0.42, side: THREE.DoubleSide })
  m.alphaToCoverage = true
  return { m, dress: (alive) => {
    const was = alive.onBeforeCompile
    alive.onBeforeCompile = (s, r) => {
      was(s, r)
      s.uniforms.sunAt = { value: sun }
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 leafAt;').replace('#include <project_vertex>', '#include <project_vertex>\n leafAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 leafAt; uniform vec3 sunAt;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <opaque_fragment>', `
          float through = pow(max(0.0, dot(normalize(leafAt - cameraPosition), sunAt)), 3.0);
          outgoingLight += diffuseColor.rgb * vec3(1.25, 1.15, 0.45) * through * 1.5;
          #include <opaque_fragment>`)
    }
    const key = alive.customProgramCacheKey()
    alive.customProgramCacheKey = () => `leaf-${key}`
    return alive
  } }
}

// A tuft of grass: two crossed cards of blades.
export function tuft() {
  const g = mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(1.0, 0.5).translate(0, 0.24, 0).rotateX(-0.55).translate(0, 0, 0.1).rotateY(k * 2.1)))
  const n = g.attributes.normal
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
  return g
}
export function bladePicture() {
  const rnd = dice('blades')
  return canvasTexture(256, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h)
    for (let k = 0; k < 90; k++) {
      const at = 10 + rnd() * (w - 20)
      const tall = h * (0.35 + rnd() * 0.6)
      const lean = (rnd() - 0.5) * 46
      const v = 120 + (k / 90) * 120
      const g = x.createLinearGradient(0, h, 0, h - tall)
      g.addColorStop(0, `rgb(${v * 0.5},${v * 0.55},${v * 0.45})`)
      g.addColorStop(1, `rgb(${v},${v},${v * 0.82})`)
      x.fillStyle = g
      x.beginPath()
      x.moveTo(at - 3.5, h)
      x.quadraticCurveTo(at + lean * 0.3, h - tall * 0.6, at + lean, h - tall)
      x.quadraticCurveTo(at + lean * 0.3 + 5, h - tall * 0.5, at + 3.5, h)
      x.fill()
    }
  })
}

// ---- People ----

// Eight people, sitting still in the top row and on their feet in the bottom
// one. Red is what they wear on top, green is skin, blue is hair and trousers.
const peoplePicture = () => canvasTexture(512, 256, (x) => {
  x.clearRect(0, 0, 512, 256)
  for (let k = 0; k < 8; k++) for (const up of [0, 1]) {
    const [ox, oy] = [k * 64 + 32, up * 128]
    const [shirt, skin, dark] = [`rgb(${235 - (k % 3) * 18},0,0)`, `rgb(0,${235 - (k % 2) * 25},0)`, 'rgb(0,0,220)']
    const limb = (from, to, wide, color) => { x.strokeStyle = color; x.lineWidth = wide; x.lineCap = 'round'; x.beginPath(); x.moveTo(ox + from[0], oy + from[1]); x.lineTo(ox + to[0], oy + to[1]); x.stroke() }
    limb([-6, 92], [-7, 124], 11, dark)
    limb([6, 92], [7, 124], 11, dark)
    x.fillStyle = shirt
    x.beginPath()
    x.moveTo(ox - 15, oy + 52); x.quadraticCurveTo(ox, oy + 44, ox + 15, oy + 52); x.lineTo(ox + 13, oy + 96); x.lineTo(ox - 13, oy + 96)
    x.fill()
    for (const s of [-1, 1]) {
      const raised = up && (s < 0 || k % 3 !== 1)
      const hand = raised ? [s * (17 + (k % 4) * 2), 16 + (k % 3) * 6] : [s * 17, 84]
      const elbow = raised ? [s * 20, 40] : [s * 19, 68]
      limb([s * 13, 56], elbow, 8, shirt)
      limb(elbow, hand, 7, skin)
    }
    x.fillStyle = skin
    x.beginPath(); x.ellipse(ox, oy + 34, 9.5, 12, 0, 0, 7); x.fill()
    x.fillStyle = k % 4 === 0 ? shirt : dark // a cap, or hair
    x.beginPath(); x.ellipse(ox, oy + 28, 10.5, 9.5, 0, Math.PI, 0); x.fill()
    if (k % 4 === 0) x.fillRect(ox - 2, oy + 26, 15, 4)
    if (k % 5 === 3) { x.fillRect(ox - 11, oy + 28, 6, 22); x.fillRect(ox + 5, oy + 28, 6, 22) } // long hair
  }
})

// A crowd as flat figures that turn to face the camera. `list` gives where each
// one stands and what colour they wear; `clock` and `joy` (0 to 1) get them on their feet.
export function buildCrowd(list, clock, joy, { dim = 1, size = 1.02 } = {}) {
  const g = new THREE.PlaneGeometry(0.56, 1).translate(0, 0.5, 0)
  const picture = peoplePicture()
  picture.colorSpace = THREE.NoColorSpace
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { dim: { value: dim } }]),
    vertexShader: /* glsl */`
      uniform float clock, joy; varying vec2 vUv; varying vec3 vWear; varying float vWho; varying float vLight;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec3 c = instanceMatrix[3].xyz;
        float who = fract(c.x * 1.37 + c.z * 2.61 + c.y * 0.7);
        float keen = fract(who * 7.31);
        // Some cheer all the time, most when there is something to cheer about.
        float cheer = step(keen, 0.12 + joy * 0.85);
        float beat = sin(clock * (5.0 + 3.0 * who) + who * 40.0);
        float up = cheer * step(0.0, beat);
        float hop = cheer * max(0.0, beat) * 0.16;
        vec2 d = normalize(cameraPosition.xz - c.xz);
        float s = instanceMatrix[1][1];
        vec3 p = c + vec3(d.y, 0.0, -d.x) * position.x * s + vec3(0.0, position.y * s + hop, 0.0);
        vUv = vec2((floor(who * 8.0) + uv.x) / 8.0, (uv.y + 1.0 - up) / 2.0);
        #ifdef USE_INSTANCING_COLOR
          vWear = instanceColor.rgb;
        #else
          vWear = vec3(1.0);
        #endif
        vWho = who; vLight = 0.72 + 0.38 * position.y;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D people; uniform float dim; varying vec2 vUv; varying vec3 vWear; varying float vWho; varying float vLight;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 t = texture2D(people, vUv);
        if (t.a < 0.45) discard;
        float tone = fract(vWho * 13.7);
        vec3 skin = mix(vec3(0.78, 0.5, 0.36), vec3(0.2, 0.1, 0.06), tone * tone);
        vec3 dark = mix(vec3(0.03, 0.03, 0.045), vec3(0.2, 0.12, 0.06), fract(vWho * 5.3));
        vec3 c = (vWear * t.r + skin * t.g + dark * t.b) * vLight * dim;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true, side: THREE.DoubleSide,
  })
  Object.assign(m.uniforms, { people: { value: picture }, clock, joy })
  const mesh = new THREE.InstancedMesh(g, m, Math.max(1, list.length))
  mesh.count = list.length
  const at = new THREE.Matrix4()
  const c = new THREE.Color()
  list.forEach((p, i) => { at.makeScale(size, size * (p.tall ?? 1), size).setPosition(p.x, p.y, p.z); mesh.setMatrixAt(i, at); mesh.setColorAt(i, c.set(p.color)) })
  mesh.frustumCulled = false
  mesh.userData.picture = picture
  return mesh
}
