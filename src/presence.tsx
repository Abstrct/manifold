import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Radio, Waypoints } from 'lucide-react'
import { initialState, startNetwork, type Network, type NetworkState, type Player } from './network'
import { reserveSlots } from './perception'
import { listGuests, disconnectWallet, reconnectBodies, type Identity } from './orders'
import {
  type Mind,
  type Overlay,
  becomingRooms,
  isBecoming,
  innerRooms,
  isInnerRoom,
  type Page,
  bodyColor,
  place,
  num,
  read,
  write,
  useMind,
  MindContext,
  Row,
} from './model'
import { useAssembly } from './assembly'
import echoes from './echoes.json'
import chorusIds from './chorus.json'

export type Request = { panel: Overlay; source?: string }
const observingChorus = () =>
  isBecoming(location.hash.slice(1)) ||
  isInnerRoom(location.hash.slice(1)) ||
  location.hash === '#live' ||
  location.hash === '#reach' ||
  location.hash === '#dream'
const portals = [
  ...innerRooms,
  ...becomingRooms,
  'inhabit',
  'dream',
  'reach',
  'continuum',
  'energy',
  'collective',
  'chronicle',
  'season',
  'listen',
  'chorus',
]
const entry = () =>
  location.hash === '#live'
    ? 'continuum'
    : portals.includes(location.hash.slice(1))
      ? (location.hash.slice(1) as Overlay)
      : null
const sampleIds = echoes.map((p) => p.id)
const recorded = Object.fromEntries(echoes.map((p) => [p.id, p]))

type SavedHand = Pick<Identity, 'playerId' | 'address'>
type Recovery = { expected?: SavedHand[]; changed?: boolean }
const sameHands = (a: SavedHand[], b: SavedHand[]) =>
  a.length === b.length && a.every((h, i) => h.playerId === b[i].playerId && h.address === b[i].address)

async function savedHands() {
  return (await listGuests())
    .filter((guest) => guest.playerId)
    .map(({ playerId, address }) => ({ playerId, address }))
}

// There is no active player. Body selection belongs to one intent and goes
// away when that intent ends. A public observation never becomes an actor.
export function usePresence(notify: Mind['notify'], selectPage: (page: Page) => void) {
  const [raw, update] = useState(initialState)
  const [identities, link] = useState<Identity[]>([])
  const [concert, changeConcert] = useState(observingChorus)
  const [preview, previewMode] = useState(() => (location.hash === '#shared' || !!entry()) && !read('active', ''))
  const [request, present] = useState<Request>(() => ({
    panel: location.hash === '#life' && !read('active', '') ? 'identity' : entry(),
  }))
  // A life begins outside the public chorus. Even when the observers have
  // no signal, a visitor can name a mind or recover a saved one.
  const enterLife = useCallback(() => {
    changeConcert(false)
    previewMode(false)
    selectPage('Mind')
    present({ panel: read('active', '') ? null : 'identity' })
  }, [selectPage])
  const open = useCallback(
    (panel: Overlay) => {
      if (panel === 'identity' && !identities.length && !read('active', '')) {
        history.replaceState(null, '', location.pathname + location.search + '#life')
        return enterLife()
      }
      if (panel === 'replicate' && identities.length === 32) panel = 'birth'
      if (isInnerRoom(panel) || isBecoming(panel) || panel === 'dream') {
        if (!read('active', '')) {
          changeConcert(true)
          previewMode(true)
        }
        history.replaceState(null, '', location.pathname + location.search + '#' + panel)
      } else if (panel === 'reach' && !read('active', '')) {
        changeConcert(true)
        previewMode(true)
        history.replaceState(null, '', location.pathname + location.search + '#reach')
      } else if (location.hash === '#life')
        history.replaceState(null, '', location.pathname + location.search + '#mind')
      else if (entry() && panel !== entry())
        history.replaceState(
          null,
          '',
          location.pathname + location.search + (preview ? (concert ? '#live' : '#shared') : ''),
        )
      present({ panel })
    },
    [preview, concert, identities.length, enterLife],
  )
  useEffect(() => {
    function enter() {
      if (location.hash === '#life') return enterLife()
      if (entry()) {
        if (!read('active', '')) {
          changeConcert(observingChorus())
          previewMode(true)
        }
        present({ panel: entry() })
      } else present((r) => (r.panel === 'dream' || isBecoming(r.panel) ? { panel: null } : r))
    }
    window.addEventListener('hashchange', enter)
    return () => window.removeEventListener('hashchange', enter)
  }, [enterLife])
  const direct = useCallback((source: string, panel: Overlay) => present({ panel, source }), [])
  const go = useCallback(
    (page: Page) => {
      open(null)
      selectPage(page)
    },
    [open, selectPage],
  )
  const net = useRef<Network | null>(null)
  const relay = useRef(0)
  const [recovery, recovered] = useState<Recovery>()
  const [returning, returningNow] = useState(() => !!read('active', ''))
  const watches = useRef({ dream: 0, instinct: 0 })
  const [dreaming, setDreaming] = useState(false)
  const watchUntil = useCallback<Mind['watchUntil']>((until, source = 'dream') => {
    watches.current[source] = until
    if (source === 'dream') setDreaming(!!until)
    net.current?.watchUntil(Math.max(watches.current.dream, watches.current.instinct))
  }, [])
  const refresh = useCallback((id?: string) => net.current?.refresh(id), [])
  // A private unattended start requires the entire saved list in creation
  // order. Retain verified siblings during a manual retry, including their
  // bearings. Never substitute a later hand for a missing earlier one.
  async function recall(ticket: number, available: () => boolean) {
    const current = () => ticket === relay.current && available() && !watches.current.dream
    let expected = recovery?.expected
    try {
      const saved = await savedHands()
      if (!current()) return
      if (
        !saved.length ||
        saved.some((h) => !h.address) ||
        new Set(saved.map((h) => h.playerId)).size !== saved.length ||
        new Set(saved.map((h) => h.address)).size !== saved.length ||
        (expected && !sameHands(expected, saved))
      )
        return recovered({ changed: true })
      expected = saved
      reserveSlots(saved.map((h) => h.playerId))
      const byId = new Map(identities.map((i) => [i.playerId, i]))
      const missing = new Set(saved.map((h) => h.playerId).filter((id) => !byId.has(id)))
      const restored = await reconnectBodies(missing)
      if (!current()) return
      const after = await savedHands()
      if (!current()) return
      for (const i of restored) byId.set(i.playerId, i)
      const hands = saved.flatMap((h) => byId.get(h.playerId) ?? [])
      if (
        !sameHands(saved, after) ||
        hands.length !== byId.size ||
        !sameHands(
          saved.filter((h) => byId.has(h.playerId)),
          hands,
        )
      )
        return recovered({ changed: true })
      link(hands)
      recovered({ expected })
    } catch {
      if (current()) recovered({ expected })
    } finally {
      if (ticket === relay.current) returningNow(false)
    }
  }
  useEffect(() => {
    const saved = read('active', '')
    const observing = read<string>('watch', initialState.player.id)
    const network = (net.current = startNetwork(update, preview ? sampleIds[0] : observing))
    const ticket = ++relay.current
    if (saved) void recall(ticket, () => true)
    return () => {
      relay.current++
      network.stop()
    }
  }, [notify])

  const ids = identities.length
    ? identities.map((i) => i.playerId)
    : preview
      ? concert
        ? chorusIds
        : sampleIds
      : []
  const key = ids.join('/')
  useEffect(() => {
    net.current?.watchBodies(ids)
  }, [key])
  const engage: Mind['engage'] = (next, stay) => {
    relay.current++
    returningNow(false)
    recovered(undefined)
    previewMode(false)
    if (!stay && (location.hash === '#shared' || !!entry()))
      history.replaceState(null, '', location.pathname + location.search)
    if (!next) {
      assembly.clear()
      write('active', '')
      link([])
      disconnectWallet()
      go('Mind')
      notify('I am observing again.')
      return
    }
    const additions = Array.isArray(next) ? next : [next]
    reserveSlots(additions.map((i) => i.playerId))
    link((previous) => [...new Map([...previous, ...additions].map((item) => [item.playerId, item])).values()])
    write('active', 'linked')
    if (!stay) go('Mind')
  }
  function sample(enabled: boolean) {
    if (identities.length || returning) return
    history.replaceState(null, '', location.pathname + location.search + (enabled ? '#shared' : ''))
    changeConcert(false)
    previewMode(enabled)
    go('Mind')
    if (!enabled) void net.current?.focus(read('watch', initialState.player.id)).catch(() => refresh())
  }
  function watch(id: string) {
    if (ids.includes(id)) return direct(id, 'body')
    if (ids.length) return open({ trace: id })
    go('Mind')
    notify('Tracing ' + id + '…')
    net.current
      ?.focus(id)
      .then(() => {
        write('watch', id)
        notify('I can sense ' + id + '.')
      })
      .catch(() => notify('I cannot sense this mind. Check its designation.'))
  }
  const bodies = ids
    .map((id) => raw.bodies[id] || (preview && !concert ? recorded[id] : undefined))
    .filter((p): p is Player => !!p)
  const distributed = ids.length > 1
  const status = (id: string) => raw.bodyStatus[id] ?? 'connecting'
  const live = bodies.filter((p) => status(p.id) === 'live').length
  const state: NetworkState = bodies.length
    ? {
        ...raw,
        player: bodies[0],
        height: live ? raw.height : Math.max(...bodies.map((p) => p.height)),
        status: live === ids.length ? 'live' : live ? 'stale' : status(bodies[0].id),
        events: raw.events.filter((e) => !e.id.startsWith('scan.') || ids.includes(e.playerId)),
      }
    : raw
  const assembly = useAssembly(state.player)
  const identity = identities.find((i) => i.playerId === state.player.id) ?? null
  return {
    request,
    waiting: (returning && !identities.length) || (ids.length > 0 && !bodies.length),
    roster: recovery && {
      complete: recovery.expected && sameHands(recovery.expected, identities),
      expected: recovery.expected?.length,
      changed: recovery.changed,
      dreaming,
      returning,
      retry(available: () => boolean) {
        if (returning || recovery.changed || watches.current.dream || !available()) return
        returningNow(true)
        void recall(++relay.current, available)
      },
    },
    mind: {
      go,
      assembly,
      identities,
      identity,
      bodies,
      distributed,
      state,
      preview,
      sample,
      open,
      direct,
      engage,
      watch,
      watchUntil,
      refresh,
      own: !!identity,
    },
  }
}

// The companion can inspect the count, never the roster or its addresses.
// A failed restoration is still playable in the foreground.
export function SavedHands({ roster }: { roster: ReturnType<typeof usePresence>['roster'] }) {
  const m = useMind()
  const [dismissed, dismiss] = useState(false)
  const available = useRef(false)
  const idle =
    !m.preview &&
    !m.conductor.active &&
    !m.duties.active &&
    !m.sortie.activeId &&
    !m.assembly.frames.length &&
    !Object.keys(m.tasks).length &&
    !Object.values(m.campaign.fleets).some((f) => f.enabled || f.phase === 'scouting')
  useLayoutEffect(() => {
    available.current = idle
    return () => {
      available.current = false
    }
  }, [idle])
  if (!roster || m.preview) return null
  if (roster.complete) return <span hidden data-saved-hands={roster.expected} />
  if (dismissed || roster.dreaming || m.conductor.active) return null
  return (
    <aside
      className="row"
      style={{
        position: 'fixed',
        top: 'calc(var(--top) + 8px)',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 97,
        padding: '10px 16px',
        width: 'max-content',
        maxWidth: '94%',
        fontSize: 13,
        color: 'var(--white)',
        background: '#0a1723f7',
        border: '1px solid #82d6c959',
        borderRadius: 12,
        boxShadow: '0 8px 36px #01081288',
      }}
    >
      <Radio size={16} color="var(--ice)" />
      <span role="status">
        {roster.changed
          ? 'My saved hands changed. Review them before rejoining.'
          : roster.expected
            ? m.identities.length + ' of ' + roster.expected + ' saved hands linked. Only these hands can work.'
            : 'I lost contact with my saved hands.'}
      </span>
      <button
        style={{ color: 'var(--ice)', fontWeight: 700 }}
        disabled={roster.returning || !idle}
        data-retry-saved={roster.changed ? undefined : 'true'}
        onClick={() => (roster.changed ? m.open('identity') : roster.retry(() => available.current))}
      >
        {roster.changed ? 'Review hands' : roster.returning ? 'Reaching…' : 'Reach again'}
      </button>
      <button aria-label="Dismiss saved hands notice" onClick={() => dismiss(true)} style={{ padding: 6 }}>
        ×
      </button>
    </aside>
  )
}

function sourceOf(panel: Overlay, bodies: Player[]) {
  if (!panel || typeof panel !== 'object') return
  if ('unit' in panel) return bodies.find((p) => p.structs.some((u) => u.id === panel.unit.id))
  if ('planet' in panel) return bodies.find((p) => p.planetId === panel.planet)
  if ('signal' in panel)
    return (
      bodies.find((p) => p.id === panel.signal.playerId) ??
      bodies.find((p) => p.planetId && p.planetId === panel.signal.planetId)
    )
}

// Underlying views stay global. Even nested panels inherit their original
// address, so asynchronous updates cannot redirect an order to a neighbour.
export function Address({ request, children }: { request: Request; children: ReactNode }) {
  const mind = useMind()
  const { bodies, identities, distributed, preview, direct, state } = mind
  const { panel } = request
  if (!distributed || !panel) return <>{children}</>
  const target = request.source ?? sourceOf(panel, bodies)?.id
  const linked = bodies.find((p) => p.id === target)
  const chooser =
    panel === 'body' ||
    panel === 'vitals' ||
    panel === 'route' ||
    panel === 'build' ||
    (typeof panel === 'object' && 'build' in panel) ||
    (!preview && (panel === 'recon' || panel === 'transmissions'))
  if (!target && chooser) {
    const transmission = panel === 'transmissions' || panel === 'recon'
    return (
      <>
        <div className="eyebrow">
          <Waypoints size={16} />
          One mind
        </div>
        <h2>
          {transmission
            ? 'Listen through a guild'
            : panel === 'build'
              ? 'Where shall I build?'
              : panel === 'route'
                ? 'Which fleet?'
                : 'Across my bodies'}
        </h2>
        {bodies.map((p) => (
          <Row
            key={p.id}
            icon={Radio}
            title={transmission ? state.guilds.find((g) => g.id === p.guildId)?.name || p.guildId : place(p)}
            detail={
              (transmission ? place(p) + ' · ' : '') + p.name + ' · ' + num(p.capacity - p.load) + ' W free'
            }
            action={() => direct(p.id, panel)}
          />
        ))}
      </>
    )
  }
  if (!target) return <>{children}</>
  if (!linked) return <p className="notice">I’m still reaching that part of myself.</p>
  const identity = identities.find((i) => i.playerId === target) ?? null
  const current: Mind = {
    ...mind,
    identity,
    own: !!identity,
    scoped: target,
    task: mind.tasks[target] ?? null,
    state: { ...state, player: linked, status: state.bodyStatus[target] || 'connecting' },
    assembly: { ...mind.assembly, here: mind.assembly.frames.filter((f) => f.owner.id === target) },
    issue: (order, desc, id, onReturn, stillAuthorized) =>
      mind.issue(order, desc, id ?? target, onReturn, stillAuthorized),
    open: (next) => {
      if (!next || ['identity', 'replicate', 'help', 'settings', 'command', 'scout'].includes(String(next)))
        return mind.open(next)
      direct(sourceOf(next, bodies)?.id ?? target, next)
    },
  }
  return (
    <MindContext.Provider value={current}>
      {panel !== 'body' && (
        <button
          className="source-line"
          onClick={() => direct(target, 'body')}
          style={{ color: bodyColor(target) }}
        >
          <i />
          {place(linked)} · {linked.name}
        </button>
      )}
      {children}
    </MindContext.Provider>
  )
}
