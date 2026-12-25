// How much a device is asked to draw: the player's choice in Settings, or `auto`.
//   2 everything   1 plainer light and scenery   0 no camera effects
export const LOOKS = [['auto', 'Auto'], ['2', 'Showpiece'], ['1', 'Balanced'], ['0', 'Light']]
export function lookLevel() {
  let set = 'auto'
  try { set = localStorage.getItem('uf1-graphics') ?? 'auto' } catch { /* private window */ }
  if (LOOKS.some(([k]) => k === set) && set !== 'auto') return { level: +set, fixed: true }
  const small = window.matchMedia?.('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) < 4
  return { level: small ? 1 : 2, fixed: false }
}
// Sharp enough for the screen, without more dots than there is any point in drawing.
export const sharpness = (w, h, level) => Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt([2.4e6, 2.2e6, 3.2e6][level] / Math.max(1, w * h))))
