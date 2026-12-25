import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { newGame, startSeason, simulateRound, endSeason, prepareTargets, backToPreseason, year, playerPosition, overall, PLAYER, SAVE_VERSION, migrateSave } from './engine/game.js'
import { forecast } from './engine/economy.js'
import { plannedSpendPerRound, tighteningPlan, AREAS } from './engine/development.js'
import NewGame, { LiveryPicker } from './ui/NewGame.jsx'
import WeekendReport from './ui/Weekend.jsx'
import { Standings, Results, Grid } from './ui/Tables.jsx'
import CarTab from './ui/CarTab.jsx'
import HqTab from './ui/HqTab.jsx'
import { FinanceTab, OverdraftNotice } from './ui/MoneyTabs.jsx'
import CommercialTab from './ui/SponsorsTab.jsx'
import TeamTab from './ui/PowerTab.jsx'
import { DecisionPanel, DecisionLog, TargetPicker, TargetReport, TargetsTab } from './ui/M3Ui.jsx'
import DriversTab, { Approaches, MarketStatus } from './ui/Drivers.jsx'
import HonoursTab from './ui/Honours.jsx'
import LiveWeekend, { Debrief } from './ui/LiveWeekend.jsx'
import { CalendarStrip, NextRace, RivalCard, GapChart, Promises } from './ui/PitWall.jsx'
import { beginWeekend, weekendActive } from './engine/live.js'
import { download } from './ui/download.js'
import { PLAYER_COLORS } from './engine/data/teams.js'
import { MomentContext, MomentLayer, useMoments } from './ui/Moments.jsx'
import { resultMoments, deciderMoment, titleFightMoment, ownerMoment, redMoment, crisisMoment, signedMoment, leftMoment, sponsorMoment } from './ui/raceMoments.js'
import { titleDecider, titleFight } from './engine/highlights.js'
import { deferredIncident } from './engine/decisions.js'
import { seatsReady } from './engine/people.js'
import { ordinal, money, onColor } from './ui/format.js'
import { Icon, ProfileContext } from './ui/parts.jsx'
import Profile from './ui/Profile.jsx'
import { Awards, News, PaddockStories, SeasonReview } from './ui/Paddock.jsx'
import Todo from './ui/Todo.jsx'
import Badge from './ui/Badge.jsx'
import { livery } from './ui/livery.js'
import { sound } from './ui/sound.js'
import DriveButton, { DriveContext } from './ui/DriveButton.jsx'
import { LOOKS } from './ui/looks.js'
import { hasWebGL } from './ui/webgl.js'
import { useSound } from './ui/SoundButton.jsx'
import { Seg } from './ui/weekendParts.jsx'

const Drive = lazy(() => import('./ui/Drive.jsx'))
const PitStop = lazy(() => import('./ui/PitStop.jsx'))

const KEY = 'uf1-save'

// The saved game, or `unreadable`: the text of a save that this version cannot open.
function loadSave() {
  let raw = null
  try {
    raw = localStorage.getItem(KEY)
    const g = raw ? JSON.parse(raw) : null
    if (g?.version === SAVE_VERSION) return { game: migrateSave(g), unreadable: null }
  } catch { /* storage turned off, or a damaged save */ }
  return { game: null, unreadable: raw }
}

// Whether the game was saved: storage can be full, or turned off.
function writeSave(g) {
  try { localStorage.setItem(KEY, JSON.stringify(g)); return true } catch { return false }
}

function LastSeason({ game }) {
  const r = game.seasonReport
  const w = game.winterReport
  if (!r || !w) return null
  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>{r.year} in review</h3>
      <p>
        Finished <b>{ordinal(r.playerPos)}</b> with {r.playerPoints} points{r.playerBest ? `, best result ${ordinal(r.playerBest)}` : ''}.
        Reputation {r.reputationChange >= 0 ? 'up' : 'down'} {Math.abs(r.reputationChange).toFixed(1)}. Cash at season end {money(r.cashEnd)}.
        Champions: {r.constructors[0].name} and {r.drivers[0].name}.
      </p>
      {r.sponsors.length > 0 && (
        <table>
          <thead><tr><th>Sponsor</th><th>Target</th><th>Result</th><th className="n">Bonus</th><th>Next</th></tr></thead>
          <tbody>{r.sponsors.map((x, i) => <tr key={i}><td>{x.name}</td><td>{x.target ?? '—'}</td><td>{x.hit === null ? '—' : x.hit ? 'Met' : 'Missed'}</td><td className="n">{x.bonus ? money(x.bonus, 2) : '—'}</td><td>{x.outcome}</td></tr>)}</tbody>
        </table>
      )}
      <TargetReport report={r.targets} />
      {r.targets && <p>Owner confidence is now <b>{r.confidence.toFixed(0)}</b>.</p>}
      {game.history.at(-1)?.awards?.length > 0 && <><h3>The {r.year} awards</h3><Awards game={game} awards={game.history.at(-1).awards} /></>}
      <h3>Winter rule change: {AREAS[w.hard].label} hit hardest</h3>
      <table>
        <thead><tr><th>Rating</th><th className="n">End of season</th><th className="n">After the rule change</th><th className="n">With banked work</th></tr></thead>
        <tbody>
          {Object.entries(AREAS).map(([id, a]) => <tr key={id}><td>{a.label}</td><td className="n">{w.before[id].toFixed(1)}</td><td className="n">{w.afterLoss[id].toFixed(1)}</td><td className="n">{w.after[id].toFixed(1)}</td></tr>)}
        </tbody>
      </table>
      <p className="muted">Banked work used: {w.banked.aero.toFixed(1)} aero units and {w.banked.mech.toFixed(1)} mechanical units. Every rival's car went through the same rule change.</p>
    </div>
  )
}

function Home({ game, act, last, setTab }) {
  const moments = useMoments()
  if (game.phase === 'preseason') {
    const expired = game.teams[PLAYER].drivers.map((id) => game.drivers[id]).filter((d) => d.contract?.expired)
    return (
      <div>
        <h2>{year(game)} pre-season</h2>
        <p>{game.calendar.length} rounds. Get the team as you want it, then set the season's targets. The driver market closes at that point, and drivers and power unit are fixed for the season; upgrades, staff, buildings and sponsors can change at any time.</p>
        {expired.length > 0 && <div className="err">Out of contract: {expired.map((d) => d.name).join(' and ')}. Re-sign them on the <button onClick={() => setTab('drivers')}>Drivers</button> tab or they leave when the market closes.</div>}
        {!seatsReady(game) && expired.length === 0 && <div className="err">A race seat is empty. Sign a driver on the <button onClick={() => setTab('drivers')}>Drivers</button> tab.</div>}
        {game.finance.cash < 0 && <OverdraftNotice game={game} />}
        <Todo game={game} setTab={setTab} />
        <MarketStatus game={game} act={act} />
        <Approaches game={game} act={act} />
        <button className="primary" onClick={() => act((g) => (g.options.targets ? prepareTargets(g) : startSeason(g)))}>{game.options.targets ? 'Set season targets' : 'Start the season'}</button>
        <News game={game} />
        <LastSeason game={game} />
      </div>
    )
  }
  if (game.phase === 'targets') {
    return <TargetPicker game={game} onStart={(picks) => act((g) => startSeason(g, picks))} onBack={() => act((g) => backToPreseason(g))} />
  }
  if (game.phase === 'seasonEnd') {
    return (
      <div>
        <SeasonReview game={game}><button className="primary" onClick={() => act((g) => endSeason(g))}>Go to the {year(game) + 1} pre-season</button></SeasonReview>
        <PaddockStories game={game} />
        {last && <Debrief game={game} result={last} />}
        <News game={game} />
        {last && <WeekendReport game={game} result={last} />}
        <Standings game={game} />
      </div>
    )
  }
  if (weekendActive(game)) return <LiveWeekend game={game} act={act} />
  // A race-weekend card waits for the live weekend, where it comes up as an incident.
  const deferred = deferredIncident(game)
  const waiting = !!game.decision && !game.decision.resolved && !deferred
  const live = game.settings.involvement === 'live'
  // Before the weekend: the title decider at the last round, or once a
  // season with a few rounds to go, a title fight.
  const decider = titleDecider(game)
  const fight = !decider && game.titleFightShown !== game.season ? titleFight(game) : null
  const markFight = (g) => { if (fight) g.titleFightShown = g.season }
  const startLive = () => {
    act((g) => { markFight(g); beginWeekend(g) })
    if (decider) moments.show(deciderMoment(decider))
    if (fight) moments.show(titleFightMoment(fight))
  }
  const quickSim = () => {
    // Quick-simming instead: the card is put to the player now, as before.
    if (deferred) { act((g) => { g.decision.reveal = true }); return }
    if (fight) moments.show(titleFightMoment(fight))
    const res = act((g) => { markFight(g); return simulateRound(g) })
    if (res) for (const m of resultMoments(game, res)) moments.show(m)
  }
  const goLive = <button className={live ? 'primary' : ''} disabled={waiting} onClick={startLive}>{live ? 'Go to the race weekend' : 'Run this one live'}</button>
  const goQuick = <button className={live ? 'ghost' : 'primary'} disabled={waiting} onClick={quickSim}>{live ? 'Quick sim this one' : 'Simulate the weekend'}</button>
  return (
    <div>
      {game.finance.cash < 0 && <OverdraftNotice game={game} />}
      <div className="dash">
      <div className="dash-main">
      <NextRace game={game}>
        {!live && (
          <p>
            <label>Race approach{' '}
              <select value={game.settings.approach} onChange={(e) => act((g) => { g.settings.approach = e.target.value })}>
                <option value="conservative">Conservative: fewer swings, fewer errors</option>
                <option value="balanced">Balanced</option>
                <option value="aggressive">Aggressive: bigger strategy swings, more errors</option>
              </select>
            </label>
            <label>Driver priority{' '}
              <select value={game.settings.priority} onChange={(e) => act((g) => { g.settings.priority = e.target.value })}>
                <option value="equal">Equal</option>
                <option value="driver1">Favour {game.drivers[game.teams[PLAYER].drivers[0]].name}</option>
                <option value="driver2">Favour {game.drivers[game.teams[PLAYER].drivers[1]].name}</option>
              </select>
            </label>
          </p>
        )}
        {game.tighteningKnown && <p>Next winter's rule change will hit <b>{AREAS[tighteningPlan(game)].label}</b> hardest.</p>}
        <div className="actions">{live ? <>{goLive}{goQuick}</> : <>{goQuick}{goLive}</>}<DriveButton trackId={game.calendar[game.round]} className="ghost" /></div>
        {waiting && <p className="muted">Make this round's decision first.</p>}
      </NextRace>
      {!deferred && <DecisionPanel game={game} act={act} />}
      <div className="cols">
        <RivalCard game={game} />
        <GapChart game={game} />
      </div>
      <PaddockStories game={game} />
      </div>
      <div className="dash-side">
        {last && <Debrief game={game} result={last} />}
        <Todo game={game} setTab={setTab} />
        <Promises game={game} setTab={setTab} />
        <News game={game} />
      </div>
      </div>
      <CalendarStrip game={game} />
      {last && <WeekendReport game={game} result={last} />}
    </div>
  )
}

function SettingsTab({ game, act, theme, setTheme }) {
  const [looks, setLooks] = useState(() => { try { return localStorage.getItem('uf1-graphics') ?? 'auto' } catch { return 'auto' } })
  const pickLooks = (v) => { setLooks(v); try { localStorage.setItem('uf1-graphics', v) } catch { /* not kept: fine */ } }
  const heard = useSound()
  return (
    <div>
      <h2>Settings</h2>
      <div className="panel">
        <div className="kicker">Race weekends</div>
        <div style={{ margin: '8px 0' }}><Seg value={game.settings.involvement} options={[['live', 'On the pit wall'], ['quick', 'Quick sim']]} onPick={(v) => act((g) => { g.settings.involvement = v })} /></div>
        <p className="muted">On the pit wall you run the weekend: practice, qualifying and the race, making the calls as it plays out. Quick sim plays the weekend in one click. Either can be overridden for a single weekend from the Race screen.</p>
        {game.settings.involvement === 'live' && <>
          <div className="setrow"><span>Practice</span><Seg value={game.settings.practice !== false} options={[[true, 'I run it'], [false, 'The engineers do']]} onPick={(v) => act((g) => { g.settings.practice = v })} /></div>
          <div className="setrow"><span>Qualifying</span><Seg value={game.settings.quali !== 'strategist'} options={[[true, 'I run it'], [false, 'The strategist does']]} onPick={(v) => act((g) => { g.settings.quali = v ? 'live' : 'strategist' })} /></div>
          <p className="muted">Either can also be skipped for a single weekend. The race is always yours to run, though the strategist can take the calls.</p>
        </>}
      </div>
      <div className="panel">
        <div className="kicker">Sound</div>
        <div className="setrow"><span>Sound</span><Seg value={heard.on} options={[[true, 'On'], [false, 'Off']]} onPick={(on) => { sound.set({ on }); if (on) sound.cue('good', 0.1) }} /></div>
        <label className="setrow"><span>Volume</span><input type="range" min="0.05" max="1" step="0.05" value={heard.volume} disabled={!heard.on} onChange={(e) => sound.set({ volume: +e.target.value })} onPointerUp={() => sound.cue('radio')} /></label>
      </div>
      <div className="panel">
        <div className="kicker">Look</div>
        <div style={{ margin: '8px 0' }}><Seg value={theme} options={[['dark', 'Dark'], ['light', 'Light']]} onPick={setTheme} /></div>
        {hasWebGL() && <>
          <div className="setrow"><span>3D graphics</span><Seg value={looks} options={LOOKS} onPick={pickLooks} /></div>
          <p className="muted">Auto starts as high as the device should manage and steps down if it cannot keep up. The others stay as you set them. A change shows the next time a 3D view opens.</p>
        </>}
        <p>Team colour</p>
        <div className="swatches">
          {PLAYER_COLORS.map((c) => <button key={c} aria-label={`Team colour ${c}`} className={game.teams[PLAYER].color === c ? 'on' : ''} style={{ background: c }} onClick={() => act((g) => { g.teams[PLAYER].color = c })} />)}
        </div>
        <LiveryPicker team={game.teams[PLAYER]} onPick={(l) => act((g) => { g.teams[PLAYER].livery = { ...livery(g.teams[PLAYER]), ...l } })} />
      </div>
    </div>
  )
}

function SaveTab({ game, setGame, save }) {
  const file = useRef(null)
  const [msg, setMsg] = useState('')
  const exportSave = () => download(JSON.stringify(game), `uf1-${game.teams[PLAYER].name.replace(/\W+/g, '-')}-${year(game)}.json`)
  const importSave = async (e) => {
    const f = e.target.files[0]
    // Cleared, so that picking the same file again counts as a change.
    e.target.value = ''
    if (!f) return
    try {
      const g = JSON.parse(await f.text())
      if (g.version !== SAVE_VERSION || !g.teams || !g.drivers) throw new Error('Not a save from this version')
      migrateSave(g)
      setGame(g)
      save(g)
      setMsg('Save loaded.')
    } catch (err) {
      setMsg(`Could not load that file: ${err.message}`)
    }
  }
  return (
    <div>
      <h2>Save</h2>
      <p>The game saves in this browser after every action. Seed: {game.seed}.</p>
      <p><button onClick={exportSave}>Export save to a file</button> <button onClick={() => file.current.click()}>Import a save file</button>
        <input ref={file} type="file" accept="application/json" style={{ display: 'none' }} onChange={importSave} /></p>
      <p><button onClick={() => { if (window.confirm('Delete this save and start again?')) { localStorage.removeItem(KEY); setGame(null) } }}>Delete save and start a new team</button></p>
      {msg && <p>{msg}</p>}
    </div>
  )
}

function Stat({ label, bad, wide, children }) {
  return <div className={`stat${wide ? ' wide' : ''}`}><span>{label}</span><b className={bad ? 'bad' : ''}>{children}</b></div>
}

// Five sections, each with its own tabs (RACE_WEEKEND.md, W2). On a wide
// screen the sidebar lists them all; on a phone save and settings sit behind the menu button.
const SECTIONS = [
  { id: 'race', label: 'Race', tabs: [['home', 'Pit wall'], ['decisions', 'Decisions']] },
  { id: 'car', label: 'Car', tabs: [['car', 'Car']] },
  { id: 'team', label: 'Team', tabs: [['drivers', 'Drivers'], ['hq', 'Staff and HQ'], ['team', 'Power unit']] },
  { id: 'business', label: 'Business', tabs: [['commercial', 'Sponsors'], ['finance', 'Finance'], ['targets', 'Targets']] },
  { id: 'season', label: 'Season', tabs: [['standings', 'Standings'], ['results', 'Results'], ['grid', 'Grid'], ['honours', 'Honours']] },
  { id: 'menu', label: 'Menu', tabs: [['settings', 'Settings'], ['save', 'Save']], hidden: true },
]
const sectionOf = (tab) => SECTIONS.find((s) => s.tabs.some(([id]) => id === tab))

const THEME_KEY = 'uf1-theme'
function loadTheme() {
  try { return localStorage.getItem(THEME_KEY) || 'dark' } catch { return 'dark' }
}

export default function App() {
  const [loaded] = useState(loadSave)
  const [game, setGame] = useState(loaded.game)
  const [unreadable, setUnreadable] = useState(loaded.unreadable)
  const [tab, setTab] = useState('home')
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState(false)
  const save = (g) => setUnsaved(!writeSave(g))
  const [theme, setThemeState] = useState(loadTheme)
  const setTheme = (t) => { setThemeState(t); try { localStorage.setItem(THEME_KEY, t) } catch { /* not saved: fine */ } }
  const accent = game?.teams[PLAYER].color ?? '#ff5a36'
  const second = game ? livery(game.teams[PLAYER]).accent : '#ffffff'
  const racing = !!game && weekendActive(game) && tab === 'home'
  // Moments queue up and play one at a time over whatever screen is showing.
  const [moments, setMoments] = useState([])
  // Drivers' and teams' pages, opened by their names and from one another.
  const [trail, setTrail] = useState([])
  const openProfile = useCallback((what) => setTrail((q) => (q.at(-1)?.driver === what.driver && q.at(-1)?.team === what.team ? q : [...q, what])), [])
  const [driving, setDriving] = useState(null) // the circuit being driven, or 'pit' for a pit stop
  const stopDriving = useCallback(() => setDriving(null), [])
  const show = useCallback((m) => setMoments((q) => (q.some((x) => x.key === m.key) ? q : [...q, m])), [])
  const momentDone = useCallback(() => setMoments((q) => q.slice(1)), [])
  const momentApi = useMemo(() => ({ show, active: moments[0] ?? null }), [show, moments])
  // Moments off the track: into the red, a crisis, the owner's verdict, the
  // driver market, a new title sponsor.
  const before = useRef(null)
  useEffect(() => {
    if (!game) { before.current = null; return }
    const now = { seed: game.seed, cash: game.finance.cash, crises: game.finance.crises, drivers: [...game.teams[PLAYER].drivers], deals: game.sponsors.deals.map((d) => d.id), conf: game.confidence }
    const prev = before.current
    before.current = now
    if (!prev || prev.seed !== now.seed) return
    if (now.crises > prev.crises) show(crisisMoment(game))
    else {
      if (now.cash < 0 && prev.cash >= 0) show(redMoment(now.cash))
      if (now.conf < 15 && prev.conf >= 15) show(ownerMoment('final', `${game.season}-${game.round}`))
      else if (now.conf < 30 && prev.conf >= 30) show(ownerMoment('low', `${game.season}-${game.round}`))
      else if (now.conf >= 80 && prev.conf < 80) show(ownerMoment('high', `${game.season}-${game.round}`))
    }
    for (const id of now.drivers) if (!prev.drivers.includes(id) && game.drivers[id]) show(signedMoment(game, game.drivers[id], overall(game.drivers[id]) >= 91))
    for (const id of prev.drivers) if (!now.drivers.includes(id) && game.drivers[id]) show(leftMoment(game, game.drivers[id]))
    for (const d of game.sponsors.deals) if (d.tier === 'title' && !prev.deals.includes(d.id)) show(sponsorMoment(d))
  }, [game, show])
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.style.setProperty('--accent', accent)
    root.style.setProperty('--on-accent', onColor(accent))
    root.style.setProperty('--accent-2', second)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', accent)
    document.body.classList.toggle('racing', racing)
  }, [theme, accent, second, racing])

  // Each screen, and each day of a race weekend, starts at its top.
  const day = game?.weekend?.phase
  useEffect(() => { window.scrollTo(0, 0) }, [tab, day])

  if (!game) {
    return (
      <>
        {error && <div className="app"><div className="err">{error}</div></div>}
        {unreadable && <div className="app"><div className="err">The save in this browser could not be opened: it is damaged, or from another version of the game. Starting a new team replaces it. <button onClick={() => download(unreadable, 'uf1-unreadable-save.json')}>Download a copy</button></div></div>}
        <NewGame onStart={(opts) => {
          if (unreadable && !window.confirm('Start a new team and replace the save that could not be opened?')) return
          try {
            const g = newGame(opts)
            if (opts.livery) g.teams[PLAYER].livery = opts.livery
            setGame(g)
            save(g)
            setUnreadable(null)
            setError('')
            setTab('home')
          } catch (err) { setError(err.message) }
        }} />
      </>
    )
  }

  // Engine functions change the state in place, so each action works on a copy.
  // Returns what the engine function returned, or undefined if it failed.
  const act = (fn) => {
    try {
      const next = JSON.parse(JSON.stringify(game))
      const out = fn(next)
      setGame(next)
      save(next)
      setError('')
      return out
    } catch (err) { setError(err.message) }
  }
  const last = game.results[game.results.length - 1]
  const team = game.teams[PLAYER]
  const endCash = forecast(game, plannedSpendPerRound(game))
  const section = sectionOf(tab) ?? SECTIONS[0]
  const alert = weekendActive(game) || (!!game.decision && !game.decision.resolved && !deferredIncident(game))

  return (
    <MomentContext.Provider value={momentApi}>
    <ProfileContext.Provider value={openProfile}>
    <DriveContext.Provider value={setDriving}>
    <MomentLayer queue={moments} onDone={momentDone} />
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <Badge team={team} size={44} />
          <h1>{team.name}</h1>
          <button className="menu" aria-label="Settings and save" onClick={() => setTab('settings')}><Icon name="menu" size={20} /></button>
        </div>
        <nav className="nav" aria-label="Main">
          {SECTIONS.map((s) => (
            <div key={s.id} className={`nav-group${s.hidden ? ' nav-extra' : ''}`}>
              <button className={`nav-sec${section.id === s.id ? ' on' : ''}${s.tabs.length > 1 ? '' : ' alone'}`} onClick={() => setTab(s.tabs[0][0])}>
                <Icon name={s.id} size={20} />{s.label}{s.id === 'race' && alert && <span className="dot" />}
              </button>
              {s.tabs.length > 1 && <div className="nav-tabs">{s.tabs.map(([id, label]) => <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}</button>)}</div>}
            </div>
          ))}
          <DriveButton trackId={game.calendar[Math.min(game.round, game.calendar.length - 1)]} className="nav-drive" />
        </nav>
      </aside>
      <main className="app">
      <div className="top">
        <Stat label="Season">{year(game)}</Stat>
        <Stat label="Round">{game.phase === 'season' ? <>{game.round + 1}<small> / {game.calendar.length}</small></> : game.phase === 'seasonEnd' ? 'Complete' : 'Pre-season'}</Stat>
        <Stat label="Championship">{game.results.length ? ordinal(playerPosition(game)) : '—'}</Stat>
        <Stat label="Cash" bad={game.finance.cash < 0}>{money(game.finance.cash)}</Stat>
        <Stat label="At season end" bad={endCash < 0} wide>{money(endCash)}</Stat>
        <Stat label="Reputation" wide>{game.reputation.toFixed(0)}</Stat>
        <Stat label="Owner">{game.confidence.toFixed(0)}<small> / 100</small></Stat>
      </div>
      {section.tabs.length > 1 && (
        <div className="subtabs">{section.tabs.map(([id, label]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>)}</div>
      )}
      {error && <div className="err">{error}</div>}
      {unsaved && <div className="err">This browser is not saving the game: its storage is full or turned off. <button onClick={() => setTab('save')}>Export the save</button> to keep your progress.</div>}
      <div className="screen" key={tab}>
      {tab === 'home' && <Home game={game} act={act} last={last} setTab={setTab} />}
      {tab === 'car' && <CarTab game={game} act={act} />}
      {tab === 'hq' && <HqTab game={game} act={act} />}
      {tab === 'drivers' && <DriversTab game={game} act={act} />}
      {tab === 'commercial' && <CommercialTab game={game} act={act} />}
      {tab === 'finance' && <FinanceTab game={game} />}
      {tab === 'team' && <TeamTab game={game} act={act} />}
      {tab === 'targets' && <TargetsTab game={game} />}
      {tab === 'decisions' && <DecisionLog game={game} />}
      {tab === 'standings' && <Standings game={game} />}
      {tab === 'results' && <Results game={game} />}
      {tab === 'grid' && <Grid game={game} />}
      {tab === 'honours' && <HonoursTab game={game} />}
      {tab === 'save' && <SaveTab game={game} setGame={setGame} save={save} />}
      {tab === 'settings' && <SettingsTab game={game} act={act} theme={theme} setTheme={setTheme} />}
      </div>
        </main>
    </div>
    <Profile game={game} trail={trail} setTrail={setTrail} />
    {driving && <Suspense fallback={<div className="drive"><div className="tv-wait">Warming the tyres…</div></div>}>{driving === 'pit' ? <PitStop game={game} onClose={stopDriving} /> : <Drive game={game} trackId={driving} onClose={stopDriving} onPit={() => setDriving('pit')} />}</Suspense>}
    </DriveContext.Provider>
    </ProfileContext.Provider>
    </MomentContext.Provider>
  )
}
