// Your laps in the drive, kept in this browser and not in the save: the best
// time and medal for each circuit, dry and wet, and the best finish in a race.

const KEY = 'uf1-drives'
const TRAILS = 5 // how many recorded laps are kept, newest first

export function readDrives() { try { return JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { return {} } }
export const driveKey = (trackId, wet) => `${trackId}${wet ? '|wet' : ''}`

function write(all) {
  // The laps themselves take the room: only the latest few are kept, so they
  // can never crowd out the save.
  const recorded = Object.entries(all).filter(([, d]) => d.trail).sort((a, b) => b[1].at - a[1].at)
  for (const [, d] of recorded.slice(TRAILS)) delete d.trail
  try { localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* no room: just this page */ }
  return all
}

const RANK = { gold: 3, silver: 2, bronze: 1 }
export function keepLap(key, { time, medal, trail }) {
  const all = readDrives()
  const was = all[key] ?? {}
  if (was.time && was.time <= time) return all
  all[key] = { ...was, time, at: Date.now(), medal: (RANK[medal] ?? 0) > (RANK[was.medal] ?? 0) ? medal : was.medal ?? null, trail: trail.map(([f, lat]) => [+f.toFixed(5), +lat.toFixed(2)]) }
  return write(all)
}
export function keepRace(key, place) {
  const all = readDrives()
  const was = all[key] ?? {}
  if (was.race && was.race <= place) return all
  all[key] = { ...was, race: place }
  return write(all)
}

// The quickest pit stop (PitStop.jsx), in seconds.
export const bestStop = () => readDrives().pit?.time ?? null
export function keepStop(time) {
  const all = readDrives()
  if (all.pit && all.pit.time <= time) return all.pit.time
  all.pit = { time }
  write(all)
  return time
}
