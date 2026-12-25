// The camera's lens, for both 3D views: the scene is drawn in full brightness
// first, then bright things glow, shafts of light fall from the sun, the edges
// blur with speed, a view from high up is focused like a photograph of a model,
// rain sits on the glass, and the picture is graded like film.

import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'

const develop = /* glsl */`
  uniform sampler2D scene; uniform vec2 size; uniform float clock;
  uniform vec3 sun; uniform vec3 sunColor;          // where it is in the picture, and how strong
  uniform float speed, model, focus, rain, vignette, grain, saturation, contrast, fringe, flash;
  uniform vec3 shadows, lights;
  varying vec2 vUv;
  #include <tonemapping_pars_fragment>
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec2 hash2(vec2 p) { float n = hash(p); return vec2(n, hash(p + n)); }
  vec3 take(vec2 uv) { return min(texture2D(scene, clamp(uv, 0.001, 0.999)).rgb, vec3(40.0)); }
  // Drops on the glass: each bends the picture behind it, and some run down.
  vec2 drops(vec2 uv, float aspect) {
    vec2 bend = vec2(0.0);
    for (int i = 0; i < 2; i++) {
      float s = i == 0 ? 9.0 : 21.0;
      vec2 q = uv * vec2(aspect, 1.0) * s;
      if (i == 0) q.y += clock * 0.22 * (0.4 + hash(vec2(floor(q.x), 3.0)));
      vec2 cell = floor(q);
      vec2 h = hash2(cell + float(i) * 17.0);
      float on = step(i == 0 ? 0.68 : 0.62, h.x) * smoothstep(0.12, 0.5, length(uv - 0.5));
      vec2 d = fract(q) - 0.5 - (h - 0.5) * 0.5;
      d.y *= 0.8;
      float r = (0.1 + 0.2 * h.y);
      bend += d * on * smoothstep(r, r * 0.55, length(d)) / s * 1.5;
    }
    return bend;
  }
  void main() {
    vec2 uv = vUv;
    float aspect = size.x / size.y;
    vec2 mid = uv - 0.5;
    float out2 = dot(mid, mid);
    if (rain > 0.0) uv -= drops(uv, aspect) * rain;
    vec3 c;
    #ifdef RICH
      if (speed > 0.002) {
        // Streaks away from the middle, more of them towards the edges.
        float amount = speed * smoothstep(0.02, 0.42, out2 * 1.5);
        float j = hash(uv * size + clock);
        c = vec3(0.0);
        for (int i = 0; i < 9; i++) c += take(uv - mid * amount * (float(i) + j) / 9.0);
        c /= 9.0;
      } else if (model > 0.002) {
        // Sharp along one band, soft above and below it.
        float r = model * smoothstep(0.1, 0.52, abs(uv.y - focus));
        float a = hash(uv * size) * 6.283;
        c = vec3(0.0); float w = 0.0;
        for (int i = 0; i < 22; i++) {
          float k = sqrt((float(i) + 0.5) / 22.0);
          float t = a + float(i) * 2.39996;
          vec3 s = take(uv + vec2(cos(t), sin(t) * aspect) * k * r);
          float g = 1.0 + 0.6 * max(max(s.r, s.g), s.b);
          c += s * g; w += g;
        }
        c /= w;
      } else c = take(uv);
      if (fringe > 0.0) {
        vec2 d = mid * out2 * fringe * 0.25;
        c.r = mix(c.r, take(uv - d).r, 0.8);
        c.b = mix(c.b, take(uv + d).b, 0.8);
      }
      if (sun.z > 0.001) {
        // Light falling towards the lens wherever nothing stands in its way.
        vec2 stride = (sun.xy - uv) / 20.0;
        vec2 at = uv + stride * hash(uv * size + clock);
        vec3 shaft = vec3(0.0); float fade = 1.0;
        for (int i = 0; i < 20; i++) { vec3 s = take(at); shaft += max(s - 1.35, 0.0) * fade; fade *= 0.95; at += stride; }
        c += min(shaft / 26.0, vec3(0.42)) * sunColor * sun.z;
      }
    #else
      c = take(uv);
    #endif
    c *= 1.0 - vignette * smoothstep(0.12, 0.62, out2 * (0.75 + 0.25 * aspect));
    c = ACESFilmicToneMapping(c);
    // The grade: shadows and lights each lean to a colour, then contrast and colour.
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= mix(shadows, lights, smoothstep(0.0, 0.7, l));
    c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, saturation);
    c = clamp(c, 0.0, 1.0);
    c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
    c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
    c += (hash(uv * size + fract(clock) * 91.7) - 0.5) * grain;
    c = mix(c, vec3(1.0), flash);
    gl_FragColor = vec4(c, 1.0);
  }`

// `level`: 2 for everything, 1 for the glow and the grade alone, 0 for a plain
// picture straight to the screen.
export function buildLens(renderer, level = 2, { exposure = 1, glow = 0.5, spread = 0.6, from = 1, shadows = '#ffffff', lights = '#ffffff', saturation = 1.08, contrast = 0.35, vignette = 0.32, grain = 0.022 } = {}) {
  let now = level
  const target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true })
  const bloom = new UnrealBloomPass(new THREE.Vector2(8, 8), glow, spread, from)
  const u = {
    scene: { value: target.texture }, size: { value: new THREE.Vector2(8, 8) }, clock: { value: 0 }, sun: { value: new THREE.Vector3() }, sunColor: { value: new THREE.Color('#ffffff') },
    speed: { value: 0 }, model: { value: 0 }, focus: { value: 0.5 }, rain: { value: 0 }, vignette: { value: vignette }, grain: { value: grain }, saturation: { value: saturation }, contrast: { value: contrast }, fringe: { value: 0 }, flash: { value: 0 },
    shadows: { value: new THREE.Color(shadows) }, lights: { value: new THREE.Color(lights) }, toneMappingExposure: { value: exposure },
  }
  const print = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: develop, depthTest: false, depthWrite: false, toneMapped: false, defines: level > 1 ? { RICH: '' } : {} })
  const quad = new FullScreenQuad(print)
  renderer.toneMappingExposure = exposure
  const spot = new THREE.Vector3()
  const facing = new THREE.Vector3()
  return {
    u, bloom,
    get level() { return now },
    set(next) {
      now = next
      print.defines = next > 1 ? { RICH: '' } : {}
      print.needsUpdate = true
      if (next < 2 && target.samples) { target.samples = 0; target.dispose() }
    },
    resize(w, h, ratio) {
      const [x, y] = [Math.max(2, Math.round(w * ratio)), Math.max(2, Math.round(h * ratio))]
      if (now > 0) { target.setSize(x, y); bloom.setSize(x / 2, y / 2) }
      u.size.value.set(x, y)
    },
    // Puts the sun in the picture: `dir` points at it, `strong` how much falls in.
    light(camera, dir, color, strong) {
      camera.getWorldDirection(facing)
      const towards = facing.dot(dir)
      if (towards < 0.05 || !strong) { u.sun.value.z = 0; return }
      spot.copy(camera.position).addScaledVector(dir, 1000).project(camera)
      const off = Math.max(Math.abs(spot.x), Math.abs(spot.y))
      u.sun.value.set(spot.x / 2 + 0.5, spot.y / 2 + 0.5, strong * Math.max(0, 1 - Math.max(0, off - 0.9) / 0.8))
      u.sunColor.value.copy(color)
    },
    render(scene, camera, ms = 0) {
      if (now === 0) { renderer.setRenderTarget(null); renderer.render(scene, camera); return }
      u.clock.value = (ms / 1000) % 100
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
      bloom.render(renderer, null, target, 0, false)
      renderer.setRenderTarget(null)
      quad.render(renderer)
    },
    dispose() { target.dispose(); bloom.dispose(); print.dispose(); quad.dispose() },
  }
}
