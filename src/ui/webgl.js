// Whether this browser can draw in 3D. Asked once.
let able
export function hasWebGL() {
  if (able === undefined) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2')
      able = !!gl
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch { able = false }
  }
  return able
}
