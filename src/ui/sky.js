// Light and sky for the 3D view: the time of day a circuit is raced at, a sky
// with clouds worked out once by the graphics card, the sun, and what shiny
// things reflect.

import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { dice } from './trackLine.js'

// top, mid, low   the sky from overhead down to the horizon
// sun             where the sun is (right, up, towards the viewer), its colour and strength
// fill            the light from the sky and from the ground, and its strength
// clouds          how much of the sky they cover, and their lit and shaded sides
// haze            its colour, and where the distance starts to fade and where it is gone
// shafts          how much light falls into the lens
// film            the grade of the picture (lens.js)
const DAYS = {
  day: { top: '#1f64b8', mid: '#5aa0e0', low: '#c4dff2', sun: [-0.62, 0.62, 0.42], light: '#fff0d6', power: 4.4, fill: ['#b8d6ff', '#6d7350', 1.05], clouds: [0.46, '#ffffff', '#8ea6c4'], haze: ['#a9cbe8', 420, 1900], shade: 0.55, reflect: 0.75, shafts: 0.28, film: { shadows: '#eef4ff', lights: '#fffaf0', saturation: 1.07, contrast: 0.34, glow: 0.38, from: 1.25, exposure: 1.1 } },
  gold: { top: '#2f66ad', mid: '#8fb0d0', low: '#ffd9a0', sun: [-0.86, 0.42, 0.36], light: '#ffc27a', power: 5.4, fill: ['#a9c4ee', '#7d6644', 0.92], clouds: [0.44, '#ffe6c2', '#a08a9c'], haze: ['#ecc596', 340, 1700], shade: 0.5, reflect: 0.75, shafts: 0.5, film: { shadows: '#e6ecff', lights: '#fff2de', saturation: 1.07, contrast: 0.34, glow: 0.38, from: 1.25, exposure: 1.1 } },
  cloud: { top: '#5f87b4', mid: '#93b3d0', low: '#dfe8ee', sun: [-0.5, 0.66, 0.45], light: '#fff4e2', power: 3.4, fill: ['#d3e2f4', '#6a7158', 1.4], clouds: [0.66, '#ffffff', '#7f91a8'], haze: ['#c3d3df', 380, 1700], shade: 0.42, reflect: 0.7, shafts: 0.3, film: { shadows: '#eef3fb', lights: '#fffaf2', saturation: 1.07, contrast: 0.34, glow: 0.38, from: 1.25, exposure: 1.1 } },
  dusk: { top: '#141d4e', mid: '#7a4a8e', low: '#ff8a4a', sun: [-0.92, 0.2, 0.26], light: '#ff9a5e', power: 2.6, fill: ['#8894de', '#4a3a38', 1.2], clouds: [0.42, '#ff9e74', '#4b3a70'], haze: ['#c9708a', 220, 1200], shade: 0.36, reflect: 0.95, shafts: 0.8, film: { shadows: '#e2e4ff', lights: '#fff0e4', saturation: 1.2, contrast: 0.34, glow: 0.55 } },
  night: { top: '#03050d', mid: '#0a1230', low: '#2b3563', sun: [-0.4, 0.86, 0.32], light: '#c9d8ff', power: 1.5, fill: ['#7f92d0', '#2a2b32', 0.8], clouds: [0.26, '#33406e', '#0d1328'], haze: ['#1a2246', 200, 1200], shade: 0.42, reflect: 1, shafts: 0, film: { shadows: '#dfe6ff', lights: '#fff8ee', saturation: 1.2, contrast: 0.36, glow: 0.55 } },
  wet: { top: '#48545f', mid: '#6d7a86', low: '#a9b4bc', sun: [-0.4, 0.88, 0.3], light: '#e6edf4', power: 1.3, fill: ['#c3d0dc', '#505750', 1.55], clouds: [0.95, '#a9b6c1', '#4a555f'], haze: ['#97a3ac', 90, 760], shade: 0.2, reflect: 1.1, shafts: 0, film: { shadows: '#e6f0ff', lights: '#f6fbff', saturation: 1.02, contrast: 0.4 } },
  wetnight: { top: '#04060c', mid: '#0b101e', low: '#232c44', sun: [-0.4, 0.86, 0.32], light: '#c9d8ff', power: 1.1, fill: ['#7c8fc0', '#26272b', 0.85], clouds: [0.9, '#26304a', '#0a0e18'], haze: ['#141b30', 100, 800], shade: 0.25, reflect: 1.2, shafts: 0, film: { shadows: '#dce6ff', lights: '#fff8ee', saturation: 1.16, contrast: 0.4, glow: 0.6 } },
}

const heavens = /* glsl */`
  varying vec2 vUv;
  uniform vec3 top, mid, low, lit, dim, light, sun; uniform float cover, dark, seed, stars;
  float hash(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  float bumps(vec2 p) { float s = 0.0, k = 0.5; for (int i = 0; i < 6; i++) { s += noise(p) * k; p = R * p * 2.03 + 7.1; k *= 0.5; } return s; }
  float thick(vec2 p) {
    vec2 w = vec2(bumps(p * 0.7 + seed), bumps(p * 0.7 + seed + 9.2));
    float h = bumps(p + (w - 0.5) * 1.1);
    h += (1.0 - abs(noise(p * 5.0 + w) * 2.0 - 1.0)) * 0.06;
    float edge = 0.74 - cover * 0.42;
    return smoothstep(edge, edge + 0.24, h);
  }
  void main() {
    float turn = vUv.x * 6.2831853;
    float rise = vUv.y * 1.5707963;
    vec3 d = vec3(cos(turn) * cos(rise), sin(rise), sin(turn) * cos(rise));
    float up = d.y;
    vec3 c = mix(mix(low, mid, smoothstep(0.0, 0.3, up)), top, smoothstep(0.15, 0.95, up));
    float near = max(0.0, dot(d, sun));
    float flat1 = max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sun.x, 0.0, sun.z))));
    if (dark < 0.5) {
      c += light * (pow(near, 5.0) * 0.22 + pow(near, 40.0) * 0.5 + pow(near, 600.0) * 5.0 + smoothstep(0.99975, 0.99985, near) * 60.0);
      c = mix(c, low * 1.12, exp(-up * 9.0) * pow(flat1, 3.0) * 0.7);
    }
    if (stars > 0.5) {
      vec2 q = vec2(turn * 60.0, rise * 60.0); vec2 id = floor(q);
      float h = hash(id + 3.0);
      vec2 at = fract(q) - 0.5 - (vec2(hash(id + 1.0), hash(id + 2.0)) - 0.5) * 0.7;
      c += vec3(0.85, 0.92, 1.0) * step(0.86, h) * smoothstep(0.13, 0.0, length(at * vec2(cos(rise), 1.0))) * (0.3 + 1.6 * pow(hash(id + 5.0), 5.0)) * smoothstep(0.05, 0.3, up);
      c += vec3(0.16, 0.18, 0.34) * pow(bumps(vec2(turn * 1.5 + rise, rise * 3.0 - turn)), 3.0) * exp(-pow((rise - 0.7 - 0.25 * sin(turn)) * 3.2, 2.0));
    }
    // Clouds on a flat layer overhead, crowding together towards the horizon.
    vec2 p = d.xz * (1.35 / (up + 0.13));
    float t = thick(p);
    if (t > 0.002) {
      vec2 to = normalize(sun.xz + 1e-4) * 0.09;
      float shut = 0.0;
      for (int i = 1; i <= 4; i++) shut += thick(p + to * float(i)) * 0.3;
      float open = exp(-shut * 1.5) * (0.65 + 0.35 * (1.0 - t));
      vec3 body = mix(dim, lit, open);
      body += light * pow(near, 7.0) * (1.0 - t * 0.75) * (dark > 0.5 ? 0.0 : 1.3);
      body = mix(body, low, exp(-up * 7.0) * 0.75);
      c = mix(c, body, t * smoothstep(0.01, 0.1, up) * 0.96);
    }
    gl_FragColor = vec4(c, 1.0);
  }`

export function buildSky(kind, wet, seed) {
  const dark = kind === 'night'
  const look = wet ? DAYS[dark ? 'wetnight' : 'wet'] : DAYS[kind]
  const group = new THREE.Group()
  const sunDir = new THREE.Vector3(...look.sun).normalize()
  const paper = new THREE.WebGLRenderTarget(16, 8, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, depthBuffer: false })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 64, 32), new THREE.ShaderMaterial({
    uniforms: { sky: { value: paper.texture }, low: { value: new THREE.Color(look.haze[0]) }, drift: { value: 0 } },
    vertexShader: 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D sky; uniform vec3 low; varying vec3 way;
      void main() {
        vec3 d = normalize(way);
        float turn = atan(d.z, d.x) / 6.2831853;
        vec2 uv = vec2(turn, max(asin(d.y) / 1.5707963, 0.002));
        // Read without a seam where the angle starts over.
        vec3 c = textureLod(sky, uv, 0.0).rgb;
        c = mix(low, c, smoothstep(-0.01, 0.075, d.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false,
  }))
  dome.renderOrder = -1
  dome.frustumCulled = false
  const sun = new THREE.DirectionalLight(look.light, look.power)
  sun.position.copy(sunDir).multiplyScalar(420)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -270, right: 270, top: 230, bottom: -230, near: 20, far: 900 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.35
  const fill = new THREE.HemisphereLight(...look.fill)
  group.add(dome, sun, sun.target, fill)

  return {
    group, dome, sun, sunDir, dark, shade: look.shade, reflect: look.reflect, shafts: look.shafts, beam: new THREE.Color(look.light), film: look.film, fog: new THREE.Fog(...look.haze),
    // Paints the sky, once there is a graphics card to do it, and works out what
    // bodywork, water and a wet road reflect: this sky, over dark ground.
    reflection(renderer, wide = 4096) {
      paper.setSize(wide, wide / 4)
      const rnd = dice(seed)
      const u = Object.fromEntries(['top', 'mid', 'low', 'light'].map((k) => [k, { value: new THREE.Color(look[k]) }]))
      const quad = new FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: { ...u, lit: { value: new THREE.Color(look.clouds[1]) }, dim: { value: new THREE.Color(look.clouds[2]) }, sun: { value: sunDir }, cover: { value: look.clouds[0] }, dark: { value: +(dark || wet) }, stars: { value: +(dark && !wet) }, seed: { value: rnd() * 60 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: heavens, depthTest: false, depthWrite: false, toneMapped: false,
      }))
      renderer.setRenderTarget(paper)
      quad.render(renderer)
      renderer.setRenderTarget(null)
      quad.material.dispose()
      quad.dispose()
      const small = new THREE.Scene()
      small.add(new THREE.Mesh(dome.geometry, dome.material), new THREE.Mesh(new THREE.CircleGeometry(1500, 24).rotateX(-Math.PI / 2).translate(0, -40, 0), new THREE.MeshBasicMaterial({ color: dark ? '#0c0e16' : '#3f4438' })))
      // At night the lamps round the circuit show in the paintwork.
      if (dark) for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; small.add(new THREE.Mesh(new THREE.BoxGeometry(110, 26, 110).translate(Math.cos(a) * 420, 190, Math.sin(a) * 420), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 7.4, 6.4) }))) }
      const maker = new THREE.PMREMGenerator(renderer)
      const target = maker.fromScene(small, 0, 1, 3000)
      maker.dispose()
      small.children.slice(1).forEach((o) => { o.geometry.dispose(); o.material.dispose() })
      return target
    },
    dispose() { paper.dispose() },
  }
}
