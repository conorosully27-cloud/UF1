// What flies about in the 3D view: spray, smoke, dust, sparks, rain, and the
// glow of lamps and lights. Soft dots, each with its own size and colour.

import * as THREE from 'three'
import { dice } from './trackLine.js'

// Up to `max` soft dots, written afresh every frame: `put` each, then `done`.
export function buildDots(max, { glow = false, power = 1 } = {}) {
  const g = new THREE.BufferGeometry()
  const pos = new Float32Array(max * 3)
  const col = new Float32Array(max * 4)
  const size = new Float32Array(max)
  const c = new THREE.Color()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('tint', new THREE.BufferAttribute(col, 4))
  g.setAttribute('size', new THREE.BufferAttribute(size, 1))
  const material = new THREE.ShaderMaterial({
    uniforms: { zoom: { value: 1 }, power: { value: power } },
    vertexShader: `
      attribute vec4 tint; attribute float size; uniform float zoom; varying vec4 vTint;
      void main() {
        vTint = tint;
        vec4 at = modelViewMatrix * vec4(position, 1.0);
        float d = max(0.5, -at.z);
        vTint.a *= smoothstep(2.0, 9.0, d); // nothing blooms right in front of the lens
        gl_PointSize = size * zoom / d;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `
      varying vec4 vTint; uniform float power;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = 1.0 - smoothstep(0.0, 1.0, r);
        ${glow ? 'a = a * a + 0.6 * smoothstep(0.25, 0.0, r);' : ''}
        gl_FragColor = vec4(vTint.rgb * power, vTint.a * a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const points = new THREE.Points(g, material)
  points.frustumCulled = false
  points.renderOrder = glow ? 5 : 4
  let n = 0
  return {
    points,
    put(x, y, z, wide, color, alpha) {
      if (n >= max) return
      c.set(color)
      pos.set([x, y, z], n * 3)
      col.set([c.r, c.g, c.b, alpha], n * 4)
      size[n++] = wide
    },
    // `zoom`: how many pixels a metre is, a metre away.
    done(zoom) {
      material.uniforms.zoom.value = zoom
      g.setDrawRange(0, n)
      for (const a of Object.values(g.attributes)) a.needsUpdate = true
      n = 0
    },
  }
}

// Loose things that live for a moment: `throwOut` one, and `step` moves them all
// on and draws them into the dots.
export function buildPuffs(max) {
  const list = Array.from({ length: max }, () => ({ left: 0 }))
  let next = 0
  return {
    throwOut(p) { Object.assign(list[next], { vx: 0, vy: 0, vz: 0, fall: 0, drag: 0, grow: 0, glow: false }, p, { left: p.life }); next = (next + 1) % max },
    step(dt, soft, bright) {
      for (const p of list) {
        if (p.left <= 0) continue
        p.left -= dt
        if (p.left <= 0) continue
        const slow = Math.exp(-p.drag * dt)
        p.vx *= slow
        p.vz *= slow
        p.vy = p.vy * slow - p.fall * dt
        p.x += p.vx * dt
        p.y = Math.max(0.25, p.y + p.vy * dt)
        p.z += p.vz * dt
        const t = 1 - p.left / p.life
        ;(p.glow ? bright : soft).put(p.x, p.y, p.z, Math.max(0.05, p.size + p.grow * t), p.color, p.alpha * Math.min(1, t * 8) * (1 - t))
      }
    },
  }
}

export function buildRain(count = 1400) {
  const g = new THREE.BufferGeometry()
  const p = new Float32Array(count * 6)
  const rnd = dice('rain')
  const drops = Array.from({ length: count }, () => [rnd() - 0.5, rnd(), rnd() - 0.5, 0.75 + rnd() * 0.5])
  g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#dfe9f3', transparent: true, opacity: 0.26, fog: false, toneMapped: false }))
  lines.frustumCulled = false
  return {
    lines,
    // Falls in a box `w` wide around the point looked at.
    fall(ms, at, w) {
      for (let i = 0; i < count; i++) {
        const [x, y, z, quick] = drops[i]
        const h = (((y - ms * 0.0015 * quick) % 1) + 1) % 1
        const px = at.x + x * w, py = h * w * 0.6, pz = at.z + z * w
        const l = w * 0.022 * quick
        p[i * 6] = px; p[i * 6 + 1] = py; p[i * 6 + 2] = pz
        p[i * 6 + 3] = px + l * 0.16; p[i * 6 + 4] = py + l; p[i * 6 + 5] = pz
      }
      g.attributes.position.needsUpdate = true
    },
  }
}
