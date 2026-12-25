# Ultimate F1 Manager

A Formula 1 team-management game that runs in the browser. You run the 12th and newest team on the grid: build the car, hire the people, find the money, and run every race weekend from the pit wall, from Friday practice through live qualifying to the race, lap by lap.

## Running it

You need Node.js 20.19 or later, or 22.12 or later.

```
npm install
npm run dev      # play: opens on http://localhost:5180
npm run build    # a production build in dist/
```

The game saves in the browser's local storage.

## Checking it

```
npm run test:fast     # everyday: smaller samples, about a minute
npm test              # everything, full samples: about 4 minutes; run before merging
npm run test:weekend  # just the race-weekend checks
```

The checks run side by side, one per processor core (`tests/run.js`); `node tests/run.js w6-check m2-check` runs only those, and each can also be run on its own with `node tests/<name>.js`. The fast run uses smaller samples (`FAST=1`) and leaves out the pit-wall measure, so its calibration numbers are only a rough guide.

| Check | What it covers |
|---|---|
| `m1-check` | The race simulation: structure, determinism and calibration against real-world rates |
| `m2-check` | Money, development, HQ, sponsors, rivals and the season |
| `m3-check` | The A/B decision deck and season targets |
| `m4-check` | Drivers, the winter market, the academy and rival reviews |
| `w2-check` | The live race weekend |
| `w3-check` | Knockout qualifying |
| `w4-check` | Friday practice |
| `w5-check` | Weekend incidents from the decision deck |
| `w55-check` | Incident outcomes, practice crashes, wet Fridays, lapped cars, double-stacking |
| `w6-check` | The race lap by lap, qualifying as it happens, and old saves |
| `w5-strategist` | What the pit wall is worth: an expert, the strategist and a random player on the same races |
| `v1-check` | Drivers' faces: fixed looks, every trait combination drawn, variety |
| `v2-check` | Faces in place: moods from contract interest and race ratings, faces in moments |
| `v3-check` | The car on the Car tab: each rating's upgrades in design, in the factory, new or a dud; detail by rating, sponsors' names, a rival to compare |
| `advice-check` | The home screen's "Worth a look" list, the track outlook and what the next level of a facility changes |
| `v5-check` | Circuit outlines, the cash filed after each race, the livery and badge |
| `v6-check` | The circuits in 3D: every circuit can be built, the right cars are shown, nothing in the game changes |
| `v7-check` | The race report fits the result, the highlights show what happened, the engine note |
| `v8-check` | Every circuit is built whole in the wet and dry, with nothing on the road; the cars' tyres and colours |
| `v9-check` | What the game remembers: careers add up, the paddock's stories and the awards are true, older saves still work |
| `v10-check` | What the workshop, staff and sponsor screens say about what lies ahead: parts arrive when promised, targets end the way they are said to be going |
| `v11-check` | The drive: every circuit can be driven, the times to beat are near the game's own, races run without cars passing through each other |
| `v12-check` | The pit stop: braking at the line stops the car on its marks, mistakes cost what they should, the medals can be won |

`npm run test:m5` runs the balance harness (scripted managers over many seasons).

## Where things are

- `DESIGN.md`: how the game works, and the numbers behind it.
- `RACE_WEEKEND.md`: how the race weekend was built, step by step, and what is still to do.
- `VISUALS.md`: the plan for the game's pictures (faces, the 3D car, charts, the circuits in 3D), step by step.
- `src/engine/`: the game itself, with no UI. `weekend.js` is the race simulation (with `qualifying.js`), `live.js` the race weekend played live, `game.js` the season, `advice.js` what the home screen points out, `outlook.js` what lies ahead (when parts arrive, what they are worth, how promises are going), `paddock.js` what the game remembers and says (careers, circuits, stories, awards), `util.js` small shared helpers.
- `src/ui/`: the React screens. The race weekend is `LiveWeekend.jsx`, which shows `BriefingScreen.jsx`, `PracticeScreen.jsx`, `QualiScreen.jsx`, `GridScreen.jsx` or `RaceScreen.jsx` (shared pieces in `weekendParts.jsx`); `circuit.js` works out where every car is, for the flat map (`RaceMap.jsx`, `speedProfile.js`) and the 3D view (`TrackView.jsx`, `Track3D.jsx`, `trackScene.js`, with the line a circuit is built on in `trackLine.js`, the cars in `raceCar.js`, light and sky in `sky.js`, trees, grass, crowd and ground in `nature.js`, jets and fireworks in `show.js`, spray and sparks in `particles.js`, shared shapes in `shapes.js` and each circuit's surroundings in `data/scenery.js`; `stage.js` sets all of it up, `lens.js` finishes the picture like film, `mirror.js` is the wet road's reflection and `looks.js` how much a device is asked to draw); the drive you do yourself is `Drive.jsx` and `driveStage.js`, with how the car behaves in `drive.js` and your best laps in `drives.js`; `replay.js` picks the highlights, `story.js` and `RaceReport.jsx` make the race report, and `sound.js` makes every sound; `faces.js` and `Face.jsx` draw drivers' faces, with real drivers' looks in `data/looks.js`. Add `?faces` to the game's address to see every face. The 3D car on the Car tab is `CarView.jsx`, `Car3D.jsx` and `carModel.js`, built from the car every view shares in `f1Car.js` (three.js, loaded only when something in 3D is shown), with what it shows in `carParts.js`. `Charts.jsx` draws the championship and cash charts, `HqBuilding.jsx` the headquarters, `TrackOutline.jsx` circuit outlines and `Badge.jsx` the team badge (`livery.js`). `Profile.jsx` is a driver's or a team's page and `Paddock.jsx` the stories, the awards and the season review. `parts.jsx` has the icons and the names used everywhere, which open those pages; the colours and type are set at the top of `src/styles.css`.
- `tests/`: the checks above.

Circuit outlines are from [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), used under the MIT licence.
