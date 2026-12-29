import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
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
  const [returning, returningNow] = useState(() => !!read('active', ''))
  const watches = useRef({ dream: 0, instinct: 0 })
  const watchUntil = useCallback<Mind['watchUntil']>((until, source = 'dream') => {
    watches.current[source] = until
    net.current?.watchUntil(Math.max(watches.current.dream, watches.current.instinct))
  }, [])
  const refresh = useCallback((id?: string) => net.current?.refresh(id), [])
  useEffect(() => {
    const saved = read('active', '')
    const observing = read<string>('watch', initialState.player.id)
    const network = (net.current = startNetwork(update, preview ? sampleIds[0] : observing))
    const ticket = ++relay.current
    if (saved)
      listGuests()
        .then((guests) => {
          if (ticket !== relay.current) return []
          reserveSlots(guests.map((g) => g.playerId))
          return reconnectBodies()
        })
        .then((all) => {
          if (ticket !== relay.current) return
          if (!all.length) throw Error()
          link(all)
        })
        .catch(() => {
          if (ticket === relay.current) notify('My link went quiet. Awaken to try again.')
        })
        .finally(() => {
          if (ticket === relay.current) returningNow(false)
        })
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
    waiting: returning || (ids.length > 0 && !bodies.length),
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
    issue: (order, desc, id) => mind.issue(order, desc, id ?? target),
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
