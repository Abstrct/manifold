import { createContext, useContext, type ReactNode } from 'react'
import {
  Aperture,
  Box,
  Binary,
  Waypoints,
  Layers,
  Activity,
  Atom,
  Boxes,
  Crosshair,
  Orbit,
  Shield,
  Zap,
  Radio,
  Factory,
  Flag,
  ArrowUpRight,
  Check,
  CircleDot,
  type LucideIcon,
} from 'lucide-react'
import type { NetworkEvent, NetworkState, Player, Struct } from './network'
import type { Task, Tasks } from './activities'
import type { useAssembly } from './assembly'
import type { Identity, Order } from './orders'

export const pages = { Mind: Aperture, Chassis: Box, Processes: Activity, Network: Waypoints, Memory: Layers }
export type Page = keyof typeof pages
export const furtherRooms = ['hunger', 'skin', 'rival', 'hunt', 'war'] as const
export const contactRooms = ['other', 'accounts', 'gesture', 'weather', 'weave'] as const
export const legacyRooms = ['drift', 'lineage', 'last-ore', 'eclipse', 'chair'] as const
export const innerRooms = [
  ...legacyRooms,
  ...contactRooms,
  ...furtherRooms,
  'birth',
  'instinct',
  'ore',
  'doubt',
  'shifts',
] as const
export type InnerRoom = (typeof innerRooms)[number]
export function isInnerRoom(room: unknown): room is InnerRoom {
  return typeof room === 'string' && innerRooms.some((v) => v === room)
}
export const becomingRooms = [
  'become',
  'metabolism',
  'autonomy',
  'inheritance',
  'temperament',
  'predation',
  'accord',
  'undertone',
  'vast',
  'continuity',
  'purpose',
] as const
export type BecomingRoom = (typeof becomingRooms)[number] | 'inhabit'
export function isBecoming(room: unknown): room is BecomingRoom {
  return room === 'inhabit' || (typeof room === 'string' && becomingRooms.some((v) => v === room))
}
export type Overlay =
  | InnerRoom
  | BecomingRoom
  | 'dream'
  | 'reach'
  | 'continuum'
  | 'chorus'
  | 'season'
  | 'energy'
  | 'collective'
  | 'chronicle'
  | 'listen'
  | 'strategy'
  | 'identity'
  | 'body'
  | { trace: string }
  | 'replicate'
  | 'recon'
  | 'settings'
  | 'command'
  | 'scout'
  | 'build'
  | 'transmissions'
  | 'help'
  | 'vitals'
  | 'tasks'
  | 'route'
  | { build: number }
  | { unit: Struct }
  | { signal: NetworkEvent }
  | { planet: string }
  | { guild: string }
  | null

export interface Mind {
  daylight: ReturnType<typeof import('./daylight').useDaylight>
  sortie: ReturnType<typeof import('./sortie-view').useSortie>
  conductor: ReturnType<typeof import('./conductor').useConductor>
  afterTurn: ReturnType<typeof import('./after-turn').useAfterTurn>
  duties: ReturnType<typeof import('./energy').useDuties>
  chronicle: ReturnType<typeof import('./continuity').useContinuity>
  stopAll: () => void
  shadow: ReturnType<typeof import('./reflex').useShadow>
  hearing: ReturnType<typeof import('./listener').useHearing>
  campaign: import('./campaign').Campaign
  state: NetworkState
  identity: Identity | null
  own: boolean
  identities: Identity[]
  bodies: Player[]
  distributed: boolean
  preview: boolean
  sample: (enabled: boolean) => void
  scoped?: string
  direct: (playerId: string, panel: Overlay) => void
  engage: (identity: Identity | Identity[] | null, stay?: 'birth' | 'become') => void
  open: (panel: Overlay) => void
  go: (page: Page) => void
  issue: (
    order: Order,
    description: string,
    playerId?: string,
    onReturn?: (result: 'busy' | 'confirmed' | 'rejected' | 'pending') => void,
    stillAuthorized?: (latest: Mind) => boolean,
  ) => void
  watch: (id: string) => void
  notify: (message: string) => void
  watchUntil: (until: number, source?: 'dream' | 'instinct') => void
  refresh: (id?: string) => void
  save: (event: NetworkEvent) => void
  memories: NetworkEvent[]
  protection?: () => NetworkEvent[] | undefined
  assembly: ReturnType<typeof useAssembly>
  tasks: Tasks
  task: Task | null
}

export const MindContext = createContext<Mind>(null!)
export const useMind = () => useContext(MindContext)
// The same body always has the same spectral signature across all senses.
const spectrum = ['#c4a0fa', '#b9dc7a', '#ff9957', '#75dbed', '#ff8189', '#efcc6a']
export function bodyColor(id: string) {
  return spectrum[(Number(id.split('-')[1]) || 0) % spectrum.length]
}
export function place(p: Player) {
  return p.planetName && p.planetName !== p.planetId ? p.planetName : p.planetId || 'Unbound'
}
export const num = (n: number, digits = 0) => n.toLocaleString('en-US', { maximumFractionDigits: digits })
export const formatTime = (time: string) =>
  time ? new Date(time).toLocaleTimeString('en-GB', { hour12: false }) : '—'
export const status = (s: Struct) => (!s.built ? 'Forming' : s.online ? 'Online' : 'Dormant')
export function read<T>(key: string, initial: T): T {
  try {
    const value = localStorage.getItem('echo.' + key)
    return value ? JSON.parse(value) : initial
  } catch {
    return initial
  }
}
export function write(key: string, value: unknown) {
  try {
    localStorage.setItem('echo.' + key, JSON.stringify(value))
  } catch {
    /* session only */
  }
}
export function Label({
  children,
  icon: Icon,
  className = '',
}: {
  children: ReactNode
  icon?: LucideIcon
  className?: string
}) {
  return (
    <div className={'section-label ' + className}>
      {Icon && <Icon size={16} />}
      {children}
      <i />
    </div>
  )
}
export function Meter({ progress, warn = false }: { progress: number; warn?: boolean }) {
  return (
    <span className={'meter' + (warn ? ' warning' : '')}>
      <i style={{ width: Math.max(0, Math.min(100, progress * 100)) + '%' }} />
    </span>
  )
}
export function Readout({ name, value, icon: Icon }: { name: string; value: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="row readout">
      {Icon && <Icon size={18} />}
      <span>{name}</span>
      <b>{value}</b>
    </div>
  )
}
export function Row({
  title,
  detail,
  action,
  icon: Icon = CircleDot,
  children,
  disabled = false,
}: {
  title: string
  detail?: ReactNode
  action: () => void
  icon?: LucideIcon
  children?: ReactNode
  disabled?: boolean
}) {
  return (
    <button className="select-row row" disabled={disabled} onClick={action}>
      <Icon size={19} />
      <span>
        <b className="row-title">{title}</b>
        {detail && <small>{detail}</small>}
      </span>
      {children ?? <ArrowUpRight className="tail" size={16} />}
    </button>
  )
}
export function classify(e: NetworkEvent): [string, LucideIcon, string] {
  const t = e.label.toLowerCase()
  if (e.id.startsWith('recon.')) return ['Recon', Orbit, 'aqua']
  if (e.id.startsWith('born.')) return ['Identity', Aperture, 'gold']
  if (/raid|fire|lost|hull|damage|weapon|attack/.test(t)) return ['Combat', Crosshair, 'red']
  if (/shield|guard/.test(t)) return ['Defense', Shield, 'aqua']
  if (/depart|arriv|move|fleet/.test(t)) return ['Fleet', Flag, 'aqua']
  if (/planet|world/.test(t)) return ['Space', Orbit, 'aqua']
  if (/power|charge/.test(t)) return ['Power', Zap, 'gold']
  if (/mining|refining|build/.test(t)) return ['Industry', Factory, 'gold']
  if (/struct/.test(t)) return ['Structs', Boxes, 'gold']
  if (/order/.test(t)) return /complete/.test(t) ? ['Orders', Check, 'gold'] : ['Orders', Activity, 'aqua']
  if (/thought/.test(t)) return ['Mind', Atom, 'aqua']
  if (/scan/.test(t)) return ['Signal', Radio, 'aqua']
  return ['Logs', Binary, '']
}
export function Signal({ event: e }: { event: NetworkEvent }) {
  const { open } = useMind()
  const [, Icon, color] = classify(e)
  return (
    <button className={'signal ' + color} onClick={() => open({ signal: e })}>
      <span className="signal-icon">
        <Icon size={16} />
      </span>
      <span className="signal-text">
        <span>
          {e.label}
          <time>{formatTime(e.time)}</time>
        </span>
        <small>{e.detail}</small>
      </span>
    </button>
  )
}
export function NeedIdentity() {
  const { identity, open } = useMind()
  return identity ? (
    <Row
      title="Sense all my bodies"
      detail="I can only direct my own Structs."
      action={() => open('identity')}
      icon={CircleDot}
    />
  ) : (
    <Row
      title="Awaken a mind"
      detail="I can observe now. I need a body to give orders."
      action={() => open('identity')}
      icon={Aperture}
    />
  )
}
