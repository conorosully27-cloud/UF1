// A level mirror: the scene drawn a second time from under the ground, for a
// wet road, a lit street and the studio floor. Whatever reflects it looks the
// picture up by where a point is in the world.

import * as THREE from 'three'

export function buildMirror(size = 768) {
  const target = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const eye = new THREE.PerspectiveCamera()
  const matrix = new THREE.Matrix4()
  const plane = new THREE.Plane()
  const clip = new THREE.Vector4()
  const q = new THREE.Vector4()
  const at = new THREE.Vector3()
  const to = new THREE.Vector3()
  return {
    uniforms: { mirror: { value: target.texture }, mirrorAt: { value: matrix } },
    resize(w, h, share = 0.5) { target.setSize(Math.max(2, Math.round(w * share)), Math.max(2, Math.round(h * share))) },
    // `height`: how high the mirror lies. `hide`: what is left out of it.
    draw(renderer, scene, camera, height, hide = []) {
      camera.updateMatrixWorld()
      at.setFromMatrixPosition(camera.matrixWorld)
      if (at.y <= height) return
      camera.getWorldDirection(to).add(at)
      eye.position.set(at.x, 2 * height - at.y, at.z)
      eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion)
      eye.up.y *= -1
      eye.lookAt(to.x, 2 * height - to.y, to.z)
      eye.far = camera.far
      eye.updateMatrixWorld()
      eye.projectionMatrix.copy(camera.projectionMatrix)
      matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse)
      // Leave out everything below the mirror: tilt the near plane to lie along it.
      plane.set(new THREE.Vector3(0, 1, 0), -height).applyMatrix4(eye.matrixWorldInverse)
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
      const e = eye.projectionMatrix.elements
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
      clip.multiplyScalar(2 / clip.dot(q))
      e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - 0.003; e[14] = clip.w
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
      const were = hide.map((o) => o.visible)
      for (const o of hide) o.visible = false
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, eye)
      renderer.setRenderTarget(null)
      hide.forEach((o, i) => { o.visible = were[i] })
    },
    dispose() { target.dispose() },
  }
}
