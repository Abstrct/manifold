import './accord-inbox'
import DreamDoor from './dream-door'
import {
  lazy,
  Suspense,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  type PropsWithChildren,
} from 'react'
import { createRoot } from 'react-dom/client'
import {
  Moon,
  Fingerprint,
  Hand,
  Headphones,
  Orbit,
  Waypoints,
  Settings2,
  Maximize,
  Minimize,
  AudioLines,
  X,
  CircleHelp,
  Terminal,
  Activity,
} from 'lucide-react'
import { Awakening } from './awakening'
import { ManifoldBrand } from './brand'
import { Consciousness } from './mind'
import { Dust, Wave } from './senses'
import { useMemories } from './use-memories'
import { pages, type Page, type Mind, MindContext, read, write, num, useMind } from './model'
import { Address, usePresence, SavedHands } from './presence'
import { useCampaign } from './campaign'
import { useActivities } from './activities'
import { assemblyGuard } from './formation'
import { sound, defaults, type Mix } from './hearing'
import { isInnerRoom, isBecoming } from './model'
const Becoming = lazy(() => import('./becoming'))
const FirstShape = lazy(() => import('./first-shape'))
import { useFirstLight } from './first-light'
import { useEclipseCapture } from './eclipse-capture'
import { useFirstGram } from './first-gram-track'
import { useOreMemory } from './ore-track'
const Second = lazy(() => import('./second'))
import { Watch } from './reach-expect'
import { slotFor } from './perception'
import { useHearing } from './listener'
import { useStudy, useStudyActive } from './baseline'
import { useShadow } from './reflex'
import { useDuties } from './energy'
import { usePledges } from './collective'
import { useContinuity } from './continuity'
import { useDaylight } from './daylight'
import { useConductor } from './conductor'
import { useAfterTurn } from './after-turn'
import { AfterTurnStatus } from './after-turn-status'
import { useSortie } from './sortie-view'
const Dream = lazy(() => import('./dream'))
const Reach = lazy(() => import('./reach'))
const Continuum = lazy(() => import('./continuum'))
const Listening = lazy(() => import('./listening').then((v) => ({ default: v.Listening })))
import { World } from './world'
import { Panel } from './panels'
import './style.css'
import './world.css'
import './field.css'

import './listening.css'
import './continuum.css'
const nav = Object.keys(pages) as Page[]
const syncText = {
  connecting: 'Acquiring signal',
  offline: 'Recorded signal',
  stale: 'Signal fading',
  live: 'Synchronized',
}
function App({ replay, listen, muted }: { replay: () => void; listen: boolean; muted: boolean }) {
  const [waking, wake] = useState(listen)
  const [page, setPage] = useState<Page>('Mind')
  const [message, setMessage] = useState('')
  const [focused, setFocus] = useState(false)
  const [full, setFull] = useState(false)
  const [quiet, setQuiet] = useState(() => read('quiet', matchMedia('(prefers-reduced-motion: reduce)').matches))
  const [mix, setMix] = useState<Mix>(() => ({ ...defaults, ...read('sound', defaults), active: false }))
  const timer = useRef(0)

  const notify = useCallback((text: string) => {
    window.clearTimeout(timer.current)
    setMessage(text)
    timer.current = window.setTimeout(() => setMessage(''), 4700)
  }, [])
  const { memories, save, protection } = useMemories(notify)
  const selectPage = useCallback((target: Page) => {
    setFocus(false)
    setPage(target)
  }, [])
  const { mind, request, waiting, roster } = usePresence(notify, selectPage)
  const { panel } = request
  const starting = panel === 'identity' && location.hash === '#life' && !mind.identities.length && !mind.preview
  // Only an in-session room can be returned to. A fresh #life link, the
  // command menu and the ordinary identity panel still close into Mind.
  const beforeLife = useRef<typeof panel>(null)
  useLayoutEffect(() => {
    if (!starting)
      beforeLife.current =
        isBecoming(panel) || isInnerRoom(panel) || panel === 'dream' || panel === 'reach' ? panel : null
  }, [panel, starting])
  const inner = isInnerRoom(panel)
  const extended =
    panel === 'chorus' ||
    panel === 'continuum' ||
    panel === 'chronicle' ||
    panel === 'season' ||
    panel === 'collective' ||
    panel === 'energy'
  const { go, state, identity, assembly, open, distributed, bodies, refresh } = mind
  const dismiss = useCallback(() => open(starting ? beforeLife.current : null), [open, starting])
  useEffect(() => {
    const changeFull = () => setFull(!!document.fullscreenElement)
    const click = (e: MouseEvent) => {
      if (
        (e.target as Element).closest('button') &&
        !(e.target as Element).closest(
          '.becoming,.life-dialog,.dream,.brand,.second-dialog,.reach-dialog,.listening-dialog,.continuum-dialog, .audio-button, .listen-link',
        )
      )
        sound.play('touch', 0)
    }
    document.addEventListener('click', click)
    document.addEventListener('fullscreenchange', changeFull)
    return () => {
      document.removeEventListener('click', click)
      document.removeEventListener('fullscreenchange', changeFull)
    }
  }, [])
  useEffect(() => {
    if (
      starting ||
      isBecoming(panel) ||
      panel === 'dream' ||
      panel === 'hunger' ||
      panel === 'other' ||
      panel === 'drift'
    )
      return
    if (state.status === 'live' || (panel === 'reach' && Object.values(state.bodyStatus).includes('live')))
      sound.play('beat', 0)
  }, [state.height, state.status])
  const mixRef = useRef(mix)
  const [silenced, silence] = useState(() => muted || !mix.level)
  const patchMix = useCallback(
    (v: Partial<Mix>) => {
      if (v.active !== undefined) silence(!v.active)
      const next = (mixRef.current = { ...mixRef.current, ...v })
      setMix(next)
      write('sound', next)
      const balance = page === 'Chassis' ? Math.min(1, next.balance + 0.25) : next.balance
      sound.mix({ ...next, balance }).catch(() => {
        if (!mixRef.current.active) return
        notify('I can’t hear the sound field.')
        const silent = (mixRef.current = { ...mixRef.current, active: false })
        setMix(silent)
        void sound.mix(silent).catch(() => {})
      })
    },
    [page, notify],
  )
  useEffect(() => {
    if (mixRef.current.active) patchMix({})
  }, [patchMix])
  useEffect(() => {
    write('quiet', quiet)
  }, [quiet])
  const toggleSound = useCallback(
    () => patchMix({ active: !mixRef.current.active, level: mixRef.current.level || 0.55 }),
    [patchMix],
  )
  const base = { ...mind, save, notify }
  const currentMind = useRef<Mind | null>(null)
  const {
    tasks: rawTasks,
    issue,
    execute,
    produce,
    finish,
    care,
    stopAll: halt,
  } = useActivities(base, (frame) => assemblyGuard(frame, () => currentMind.current))
  const sortie = useSortie({ ...base, tasks: rawTasks, memories, protection })
  const { tasks } = sortie
  const task = tasks[state.player.id] ?? null
  const campaign = useCampaign({ ...base, tasks, memories, protection }, execute)
  const duties = useDuties({ ...base, tasks, campaign }, produce)
  const pledges = usePledges()
  const chronicle = useContinuity({ ...base, tasks, campaign, duties, memories }, pledges)
  const conductor = useConductor({ ...base, tasks, campaign, duties, chronicle, memories }, finish, care)
  const afterTurn = useAfterTurn({ ...base, tasks, campaign, duties, chronicle, memories, conductor, sortie })
  const instinctEnd = conductor.instinct && conductor.active ? conductor.until : undefined
  useEffect(() => {
    if (!instinctEnd) return
    mind.watchUntil(instinctEnd, 'instinct')
    return () => mind.watchUntil(0, 'instinct')
  }, [instinctEnd, mind.watchUntil])
  function stopAll() {
    window.dispatchEvent(new Event('manifold-rest'))
    afterTurn.stop()
    sortie.stop()
    conductor.stop()
    campaign.stopAll()
    duties.stopAll()
    halt()
    assembly.clear()
    notify('All unsent work stopped. Orders already in motion may still arrive.')
  }
  const shadow = useShadow({ ...base, tasks, campaign })
  const [watch] = useState(() => new Watch())
  const [imagined, rememberHand] = useState<string[] | null>(null)
  const hearing = useHearing(
    { ...base, tasks, memories, campaign },
    mix,
    patchMix,
    panel === 'reach' ? watch : undefined,
    starting ||
      (isBecoming(panel) && !['autonomy', 'predation', 'metabolism', 'inhabit'].includes(panel)) ||
      panel === 'dream' ||
      conductor.shift.active ||
      panel === 'birth' ||
      panel === 'hunger' ||
      panel === 'other' ||
      panel === 'drift',
    conductor.shift.wake,
  )
  useEffect(() => {
    if (!waking || (!starting && panel !== 'inhabit')) return
    wake(false)
    if (!silenced && !document.hidden) hearing.enable()
  }, [waking, starting, panel, silenced, hearing.enable])
  useEffect(() => {
    if (panel === 'birth' && imagined) return rememberHand(null)
    if (!imagined) return
    if (!base.identities.length || imagined.some((id) => !base.identities.some((i) => i.playerId === id)))
      return rememberHand(null)
    const first = base.identities.find((i) => !imagined.includes(i.playerId))
    if (
      !first ||
      state.bodyStatus[first.playerId] !== 'live' ||
      state.bodies[first.playerId]?.id !== first.playerId
    )
      return
    rememberHand(null)
    sound.reachEvent('arrival', slotFor(base, first.playerId))
    notify('The empty beat answers. ' + (state.bodies[first.playerId]?.planetName || 'A new hand') + ' is here.')
  }, [imagined, base.identities, state, panel])
  const studying = useStudyActive()
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.repeat || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return
      if (starting && e.isComposing) return
      if (panel === 'dream') return
      if (e.key === 'Escape') {
        if (isBecoming(panel) && panel !== 'become') return open('become')
        if (panel) {
          if (starting) e.preventDefault()
          dismiss()
        } else if (focused) setFocus(false)
        else go('Mind')
        return
      }
      if (
        e.shiftKey &&
        e.key.toLowerCase() === 'x' &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLInputElement && ['text', 'search'].includes(e.target.type))
      )
        return stopAll()
      if (
        (e.target instanceof HTMLInputElement && !['radio', 'checkbox', 'range'].includes(e.target.type)) ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      const key = e.key.toLowerCase()
      if (key === 'i' && (!panel || panel === 'other' || panel === 'reach' || isBecoming(panel)))
        return open(panel === 'inhabit' ? 'become' : 'inhabit')
      if (key === 'y' && (!panel || extended || panel === 'reach' || inner || isBecoming(panel)))
        return open(panel === 'become' ? null : 'become')
      if (key === 'z' && (!panel || extended || panel === 'reach' || inner || isBecoming(panel)))
        return open('dream')
      if (key === 'd' && (!panel || extended || panel === 'reach' || inner))
        return open(panel === 'drift' ? 'other' : 'drift')
      if (key === 'o' && (!panel || extended || panel === 'reach' || inner))
        return open(panel === 'other' ? 'hunger' : 'other')
      if (key === 'u' && (!panel || extended || panel === 'reach' || inner))
        return open(panel === 'hunger' ? 'reach' : 'hunger')
      if (key === 'b' && (!panel || extended || panel === 'reach' || inner))
        return open(panel === 'birth' ? 'reach' : 'birth')
      if (key === 'g' && (!panel || extended || panel === 'reach' || inner))
        return open(panel === 'reach' ? null : 'reach')
      if (key === 'c' && (!panel || extended)) return open(panel ? null : 'continuum')
      if (key === 'j' && (!panel || extended || panel === 'reach' || inner))
        return open(panel === 'chorus' ? null : 'chorus')
      if (key === 'm') return toggleSound()
      if (key === 'h' && (!panel || panel === 'listen')) return open(panel ? null : 'listen')
      if (waiting) return
      if (key === 'l') return e.shiftKey ? hearing.scanAll() : hearing.scan()
      if (panel) return
      if (nav[Number(e.key) - 1]) go(nav[Number(e.key) - 1])
      if (e.key === '/') {
        e.preventDefault()
        open('command')
      }
      if (e.key.toLowerCase() === 'r') open(identity ? 'replicate' : 'identity')
      if (e.key.toLowerCase() === 't') open('strategy')
      if (e.key === '?') open('help')
      if (e.key.toLowerCase() === 'f' && page === 'Mind') setFocus((v) => !v)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [page, panel, focused, go, toggleSound, identity, waiting, open, hearing.scan, starting, dismiss])
  const patrolling = Object.values(campaign.fleets).filter((f) => f.enabled).length
  const daylight = useDaylight(mind, chronicle.records)
  const ctx: Mind = {
    ...base,
    daylight,
    conductor,
    afterTurn,
    sortie,
    duties,
    chronicle,
    stopAll,
    shadow,
    hearing,
    campaign,
    issue: (order, desc, id, onReturn, stillAuthorized) => {
      const allowed = stillAuthorized
        ? () => !!currentMind.current && stillAuthorized(currentMind.current)
        : undefined
      if (allowed && !allowed()) {
        onReturn?.('busy')
        return notify('Something changed. I held this command.')
      }
      if (distributed && !id) {
        onReturn?.('busy')
        return notify('I need a destination for that order.')
      }
      const owner = id ?? state.player.id
      if (sortie.activeId === owner) {
        onReturn?.('busy')
        return notify('Stop this sortie before giving that body another order.')
      }
      conductor.release(owner)
      if (campaign.fleets[owner]?.enabled && ['move', 'completeRaid', 'explore'].includes(order.kind))
        campaign.stop(owner)
      if (
        duties.plans[owner]?.enabled &&
        ['move', 'explore', 'mine', 'refine', 'activate', 'deactivate', 'build'].includes(order.kind)
      )
        duties.stop(owner)
      if (order.kind === 'explore' && state.bodies[owner]?.planetId) chronicle.preserve(owner)
      const issued = issue(order, desc, id, panel === 'birth' || panel === 'other' || isBecoming(panel), allowed)
      if (onReturn) {
        if (!issued) onReturn('busy')
        else
          void issued.then(
            (r) => onReturn(r.status),
            () => onReturn('pending'),
          )
      }
    },
    memories,
    protection,
    task,
    tasks,
  }
  const light = useFirstLight(ctx, panel === 'birth')
  useOreMemory(ctx)
  useFirstGram(ctx)
  useEclipseCapture(ctx)
  const observed = useStudy(ctx)
  useLayoutEffect(() => {
    currentMind.current = observed
    return () => {
      currentMind.current = null
    }
  }, [observed])
  if (isBecoming(panel))
    return (
      <MindContext.Provider value={observed}>
        <AfterTurnStatus watch={afterTurn} />
        <SavedHands roster={roster} />
        <Suspense fallback={<div className="space" />}>
          <Becoming
            key={(ctx.preview ? 'public' : 'linked') + '/' + (ctx.identities[0]?.playerId || 'waiting')}
            room={panel}
            quiet={quiet}
            message={message}
            toggleSound={toggleSound}
          />
        </Suspense>
      </MindContext.Provider>
    )
  if (panel === 'dream')
    return (
      <MindContext.Provider value={observed}>
        <AfterTurnStatus watch={afterTurn} />
        <SavedHands roster={roster} />
        <Suspense fallback={<div className="space" />}>
          <Dream
            key={(ctx.preview ? 'public' : 'linked') + '/' + ctx.identities.map((i) => i.playerId).join('/')}
            muted={silenced}
            quiet={quiet}
            message={message}
          />
        </Suspense>
      </MindContext.Provider>
    )
  const otherJobs = Object.keys(tasks).length + assembly.frames.length
  function fullscreen() {
    const action = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.()
    if (!action) return setFocus((v) => !v)
    action.catch(() => notify('Full screen is unavailable here.'))
  }
  return (
    <MindContext.Provider value={observed}>
      <AfterTurnStatus watch={afterTurn} />
      {!panel && <SavedHands roster={roster} />}
      <div className={'app' + (quiet ? ' quiet-motion' : '') + (focused ? ' focus-mode' : '')}>
        <div className="space" />
        <Dust quiet={starting || quiet || inner || extended || panel === 'reach'} />
        <header>
          <ManifoldBrand onAwaken={replay} />
          <nav aria-label="Senses">
            {nav.map((name, i) => {
              const Icon = pages[name]
              return (
                <button
                  key={name}
                  aria-current={page === name ? 'page' : undefined}
                  onClick={() => go(name)}
                  title={name + ' [' + (i + 1) + ']'}
                >
                  <Icon size={17} />
                  {name}
                </button>
              )
            })}
          </nav>
          <div className="utilities row">
            <button
              aria-label="Continuum"
              className={'open-ct row' + (chronicle.returns.length ? ' returned' : '')}
              title="Continuum [C]"
              onClick={() => open('continuum')}
            >
              <Orbit size={19} />
              <span>{chronicle.returns.length ? 'Return' : 'Continuum'}</span>
            </button>
            <button
              aria-label="Settings"
              title="Settings"
              className="icon-button"
              onClick={() => open('settings')}
            >
              <Settings2 size={20} />
            </button>
            {identity && (
              <button
                className="icon-button"
                title="My bodies"
                aria-label="My bodies"
                onClick={() => open('identity')}
              >
                <Fingerprint size={20} />
              </button>
            )}
            <button
              className="awaken row"
              disabled={waiting}
              onClick={() => open(identity ? 'replicate' : 'identity')}
            >
              {identity ? <Waypoints size={18} /> : <Fingerprint size={18} />}
              {identity ? 'Replicate' : 'Awaken'}
            </button>
          </div>
        </header>
        <main key={page}>
          {waiting ? (
            <section className="waiting">
              <Wave />
              <h2>Reaching my bodies</h2>
              <p className="quiet">Listening for the first signals…</p>
              {mind.identities.length > 0 && (
                <>
                  <button className="text-link" onClick={() => refresh()}>
                    Listen again
                  </button>
                  <button className="text-link" onClick={() => mind.engage(null)}>
                    Observe quietly
                  </button>
                </>
              )}
            </section>
          ) : page === 'Mind' ? (
            <Consciousness focused={focused} onFocus={() => setFocus((v) => !v)} />
          ) : (
            <World page={page} />
          )}
        </main>
        <footer className="row">
          <button
            className="connection row"
            title="Synchronize senses"
            onClick={() => {
              refresh()
              notify('Refreshing my senses.')
            }}
          >
            <i className={'dot ' + state.status} />
            {distributed && state.status === 'live' ? bodies.length + ' in sync' : syncText[state.status]}
            <span className="divider" />
            Cycle <b>{num(state.height)}</b>
          </button>
          {conductor.active ? (
            <button
              className="process-indicator row"
              onClick={() => open(conductor.instinct ? 'autonomy' : 'chorus')}
            >
              <AudioLines size={15} /> {conductor.instinct ? 'Instinct' : 'Chorus'} · {duties.active} working ·{' '}
              {patrolling} patrolling
            </button>
          ) : duties.active ? (
            <button className="process-indicator row" onClick={() => open('energy')}>
              <Activity size={14} /> {duties.active} on duty
            </button>
          ) : patrolling ? (
            <button className="process-indicator row" onClick={() => open('strategy')}>
              <Activity size={14} /> {patrolling} on patrol
            </button>
          ) : otherJobs > 0 && (distributed || !task) ? (
            <button className="process-indicator row" onClick={() => go('Processes')}>
              <Activity size={14} />
              {otherJobs} in progress
            </button>
          ) : task ? (
            <button className="process-indicator row" onClick={() => go('Processes')}>
              <Activity size={14} />
              {task.name}
            </button>
          ) : page === 'Mind' ? (
            !panel && <DreamDoor place="mind" />
          ) : (
            <button className="process-indicator row" onClick={() => open('command')}>
              <Terminal size={15} />
              Issue a command <kbd>/</kbd>
            </button>
          )}
          <div className="utilities row">
            <button
              className="listen-link row"
              aria-label="Becoming"
              title="Becoming [Y]"
              onClick={() => open('become')}
            >
              <Orbit size={16} />
              <span>Becoming</span>
            </button>
            <button
              className="listen-link row"
              aria-label="Reach"
              title="Reach with every hand [G]"
              onClick={() => open('reach')}
            >
              <Hand size={16} />
              <span>Reach</span>
            </button>
            <button
              className={'listen-link row' + (studying ? ' collecting' : '')}
              aria-label="Listening room"
              title="Listening room [H] · Hear all bodies [L]"
              onClick={() => open('listen')}
            >
              <Headphones size={16} />
              <span>{studying ? 'Study on' : 'Listen'}</span>
            </button>
            <button
              className={'audio-button row' + (mix.active ? ' active' : '')}
              aria-pressed={mix.active}
              onClick={toggleSound}
              title="Toggle sound [M]"
            >
              <Wave mini />
              <span>Sound {mix.active ? 'on' : 'off'}</span>
            </button>
            <span className="divider" />
            <button className="icon-button" aria-label="Help" title="Help [?]" onClick={() => open('help')}>
              <CircleHelp size={17} />
            </button>
            <button className="icon-button fullscreen" aria-label="Full screen" onClick={fullscreen}>
              {full ? <Minimize size={17} /> : <Maximize size={17} />}
            </button>
          </div>
        </footer>
        {!panel && !waiting && mix.captions && hearing.caption && (
          <div className="hearing-caption" role="status">
            <AudioLines size={17} />
            <b>{hearing.caption.name}</b> {hearing.caption.detail}
          </div>
        )}
        {message && !panel && (
          <div className="flash" role="status">
            {message}
          </div>
        )}
        {panel && (
          <Popup
            key={JSON.stringify(request)}
            dismiss={dismiss}
            starting={starting}
            wide={panel === 'strategy'}
            listening={panel === 'listen'}
            reaching={panel === 'reach'}
            inner={inner}
            extended={extended}
          >
            <Suspense fallback={<p className="notice">Gathering my thoughts…</p>}>
              {extended ? <Continuum panel={panel} /> : null}
              {starting ? (
                <FirstShape quiet={quiet} toggle={toggleSound} />
              ) : isInnerRoom(panel) ? (
                <Second
                  light={light}
                  room={panel}
                  waking={waking && panel === 'other' ? () => wake(false) : undefined}
                  quiet={quiet}
                  setQuiet={setQuiet}
                  muted={silenced}
                  message={message}
                />
              ) : panel === 'reach' ? (
                <Reach
                  muted={silenced}
                  rememberHand={rememberHand}
                  quiet={quiet}
                  setQuiet={setQuiet}
                  message={message}
                />
              ) : extended ? null : panel === 'listen' ? (
                <Listening waiting={waiting} />
              ) : panel === 'settings' ? (
                <>
                  <h2>Perception</h2>
                  <div className="row setting">
                    <AudioLines size={18} />
                    Sound field
                    <button className="secondary" onClick={toggleSound}>
                      {mix.active ? 'On' : 'Off'}
                    </button>
                  </div>
                  <label className="setting">
                    Volume <span>{Math.round(mix.level * 100)}%</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      value={mix.level}
                      onChange={(e) => patchMix({ active: +e.target.value > 0, level: +e.target.value })}
                    />
                  </label>
                  <label className="setting">
                    Harmonics <span>Machinery</span>
                    <input
                      aria-label="Machinery mix"
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      value={mix.balance}
                      onChange={(e) => patchMix({ active: true, balance: +e.target.value })}
                    />
                  </label>
                  <button className="text-link" onClick={() => open('become')}>
                    <Orbit size={16} /> Becoming · Y
                  </button>
                  <button className="text-link" onClick={() => open('dream')}>
                    <Moon size={16} /> Dreaming · Z
                  </button>
                  <button className="text-link" onClick={() => open('listen')}>
                    <Headphones size={16} /> Listening room
                  </button>
                  <p className="notice">
                    I hear a pulse with every cycle. Each world sounds from its place around me. In my chassis,
                    the motors rise above the music.
                  </p>
                  <div className="row setting">
                    Reduce motion
                    <button className="secondary" onClick={() => setQuiet(!quiet)}>
                      {quiet ? 'On' : 'Off'}
                    </button>
                  </div>
                  <button className="text-link" onClick={() => open('help')}>
                    Field guide & controls
                  </button>
                </>
              ) : (
                <Address request={request}>
                  <Panel panel={panel} />
                </Address>
              )}
            </Suspense>
            {extended && message && (
              <div className="modal-feedback" aria-live="polite">
                {message}
              </div>
            )}
          </Popup>
        )}
      </div>
    </MindContext.Provider>
  )
}

function Popup({
  children,
  dismiss,
  starting,
  wide,
  listening,
  reaching,
  inner,
  extended,
}: PropsWithChildren<{
  dismiss: () => void
  starting: boolean
  inner: boolean
  reaching: boolean
  wide: boolean
  listening: boolean
  extended: boolean
}>) {
  const { distributed } = useMind()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    const prompt = node.querySelector<HTMLInputElement>('input[type="search"]')
    prompt?.focus()
    return () => node.close()
  }, [])
  return (
    <dialog
      aria-label={starting ? 'First life' : 'Mind interface'}
      className={
        starting
          ? 'life-dialog'
          : inner
            ? 'second-dialog'
            : reaching
              ? 'reach-dialog'
              : extended
                ? 'continuum-dialog'
                : listening
                  ? 'listening-dialog'
                  : wide
                    ? 'strategy-dialog'
                    : distributed
                      ? 'shared-dialog'
                      : undefined
      }
      ref={dialog}
      onClick={(e) => {
        if (e.target === dialog.current) dismiss()
      }}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
    >
      <section className="popup">
        <button className="icon-button close" aria-label="Close" onClick={dismiss}>
          <X size={20} />
        </button>
        {children}
      </section>
    </dialog>
  )
}
// A fresh title has no network, signer or gameplay effects. A replay keeps
// the existing tree intact, including the active page and any ongoing work.
function Manifold() {
  const [mounted, mount] = useState(() => !!location.hash && location.hash !== '#awaken')
  const [opening, show] = useState(() => !mounted)
  const [listen, carry] = useState(false)
  const [muted, mute] = useState(false)
  const prior = useRef(location.hash)
  useEffect(() => {
    function change() {
      if (location.hash === '#awaken') show(true)
      else if (location.hash) {
        prior.current = location.hash
        show(false)
        mount(true)
      }
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  function enter(heard: boolean, mutedOpening: boolean) {
    if (!mounted) {
      // A first visit belongs to one hand. Only an existing link should
      // enter the field without deliberately choosing to observe it.
      prior.current = read('active', '') ? '#inhabit' : '#life'
      carry(heard)
      mute(mutedOpening)
      mount(true)
    } else if (location.hash !== '#awaken') prior.current = location.hash
    history.replaceState(null, '', location.pathname + location.search + prior.current)
    show(false)
  }
  return (
    <>
      {mounted && <App replay={() => show(true)} listen={listen} muted={muted} />}
      {opening && <Awakening replay={mounted} finish={enter} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Manifold />)
