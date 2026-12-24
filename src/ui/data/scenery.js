// What each circuit looks like in the 3D view (trackScene.js). Circuit maps are
// turned to fit their box, so sides are the map's: n is the top, s the bottom.
//
// ground  the land's two colours
// town    how built-up it is, 0 to 1  trees   how wooded, and of what kind
// water   sides with open water       lake    water in the infield
// walls   a street circuit: walls in place of gravel
// night   raced under lights          hills   hills on the horizon
// light   the time of day (sky.js): day unless it says gold, cloud or dusk
// runoff  painted tarmac beside corners, in these colours, in place of gravel
// kerb    the kerbs' colour beside white, if not red
// landmark  something to know it by

const GRASS = ['#6f9f4d', '#5d8c41']
const DRY = ['#bdb478', '#a3aa66']
const CITY = ['#8f938f', '#7f847f']
const SAND = ['#d3bd8c', '#c4ab77']

export const SCENERY = {
  melbourne: { light: 'gold', ground: GRASS, trees: 0.6, kind: 'round', town: 0.15, lake: true },
  suzuka: { ground: GRASS, trees: 0.7, kind: 'pine', town: 0.05, hills: true, landmark: 'wheel' },
  miami: { runoff: ['#1c9aa6', '#e8edf0', '#e4579b', '#e8edf0'], kerb: '#1c9aa6', ground: ['#8fae62', '#9d9f90'], trees: 0.45, kind: 'palm', town: 0.25, landmark: 'stadium' },
  monaco: { ground: ['#a39f8e', '#8c9276'], trees: 0.15, kind: 'palm', town: 0.95, water: ['s'], boats: true, walls: true, hills: true },
  montreal: { ground: GRASS, trees: 0.7, kind: 'round', town: 0.05, water: ['n', 's'], landmark: 'dome' },
  barcelona: { ground: DRY, trees: 0.35, kind: 'round', town: 0.1, hills: true },
  spielberg: { ground: ['#79ad4c', '#659a3f'], trees: 0.75, kind: 'pine', town: 0.03, hills: true },
  silverstone: { light: 'cloud', ground: ['#86ad58', '#739b49'], trees: 0.3, kind: 'round', town: 0.05 },
  spa: { light: 'cloud', ground: ['#5f8f45', '#4d7a3a'], trees: 1, kind: 'pine', town: 0.03, hills: true },
  budapest: { ground: ['#a3a75f', '#8b9550'], trees: 0.4, kind: 'round', town: 0.05, hills: true },
  monza: { light: 'gold', ground: GRASS, trees: 1, kind: 'round', town: 0.05 },
  baku: { light: 'gold', ground: CITY, trees: 0.1, kind: 'round', town: 0.9, water: ['s'], walls: true, landmark: 'flames' },
  singapore: { ground: CITY, trees: 0.35, kind: 'palm', town: 0.9, water: ['s'], walls: true, night: true, landmark: 'wheel' },
  austin: { light: 'gold', runoff: ['#b3302c', '#e9ecf0', '#24508f', '#e9ecf0'], kerb: '#24508f', ground: DRY, trees: 0.3, kind: 'round', town: 0.03, landmark: 'tower' },
  saopaulo: { light: 'cloud', ground: ['#77a350', '#668f45'], trees: 0.45, kind: 'round', town: 0.5, lake: true, hills: true },
  abudhabi: { light: 'dusk', runoff: ['#2d6fb0', '#5f97c9', '#dfe7ee'], kerb: '#2d6fb0', ground: SAND, trees: 0.25, kind: 'palm', town: 0.3, lake: true, boats: true, landmark: 'tower' },
}
