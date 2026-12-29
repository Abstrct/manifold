import { lcd } from './orders/protocol'
import { readPlayer, type Player, type Struct } from './network'

export type FinishFrame = (
  id: string,
  structId: string,
  signal: AbortSignal,
  stillAuthorized: () => boolean,
) => Promise<{
  status: 'pending' | 'rejected' | 'confirmed' | 'busy'
  height?: number
  message?: string
}>
type Opening = {
  category: string
  objectId: string
  planetId?: string
  status: string
  proofVersion: number
  startHeight: string
  firstLegalHeight: string
  height: string
}
type Evidence = {
  Struct: {
    id: string
    type: string
    owner: string
    slot: string
    operatingAmbit: string
    locationType: string
    locationId: string
    buildOpening?: { startHeight: string }
  }
  structAttributes: { isBuilt: boolean; isDestroyed: boolean; blockStartBuild?: string }
}
export type FrameCheck = {
  unit: Struct
  start?: number
  ready?: number
  checking?: boolean
  attempted?: boolean
  hold?: string
  next: number
  errors: number
}

export function unfinished(p: Player): FrameCheck[] {
  return p.structs
    .filter(
      (u) =>
        u.built === false &&
        /^5-[1-9]\d{0,18}$/.test(u.id) &&
        (([14, 15].includes(u.type) && u.locationId === p.planetId) ||
          (u.type === 8 && u.locationId === p.fleetId)),
    )
    .sort((a, b) => a.type - b.type)
    .map((unit) => ({ unit: { ...unit }, next: 0, errors: 0 }))
}
function same(u: Struct | undefined, prior: Struct) {
  return (
    u?.id === prior.id &&
    u.type === prior.type &&
    u.locationId === prior.locationId &&
    u.slot === prior.slot &&
    u.ambit === prior.ambit
  )
}
export function currentFrame(p: Player, f: FrameCheck) {
  const u = p.structs.find((u) => u.id === f.unit.id)
  return same(u, f.unit) && u?.built === false
}

export function frameText(p: Player, frames: FrameCheck[]) {
  return frames
    .filter((f) => currentFrame(p, f))
    .map((f) => {
      const left = (f.ready || 0) - p.height
      return (
        f.unit.name +
        ' · ' +
        (f.hold ||
          (f.attempted
            ? 'checking completion'
            : !f.ready
              ? 'reading opening'
              : left <= 0
                ? 'ready to finish'
                : left + ' cycles'))
      )
    })
}

function timing(o: Opening, p: Player, f: FrameCheck) {
  const start = Number(o.startHeight),
    first = Number(o.firstLegalHeight)
  if (
    o.category !== 'build' ||
    o.objectId !== f.unit.id ||
    (o.planetId && o.planetId !== p.planetId) ||
    !Number.isSafeInteger(start) ||
    start < 1 ||
    !Number.isSafeInteger(first) ||
    first <= start ||
    !['waiting', 'eligible'].includes(o.status)
  )
    return
  return { start, ready: first + 30 }
}
const opening = (f: FrameCheck) => lcd<Opening>('/structs/work/build/' + f.unit.id)

// Waiting for an opening never takes a duty, patrol or completion slot.
export async function discover(p: Player, f: FrameCheck) {
  const result = timing(await opening(f), p, f)
  if (!result) f.hold = 'opening unclear'
  else Object.assign(f, result)
}
export function controlsFrame(p: Player, f: FrameCheck, permissions: string, buffer: number) {
  if (!/^\d{1,20}$/.test(permissions) || !(BigInt(permissions) & (1n << 20n))) return false
  const extra = f.unit.type === 8 ? Math.max(0, 75 - f.unit.draw) : 0
  return (
    currentFrame(p, f) &&
    p.powerVerified === true &&
    p.capacity - p.load >= buffer + extra &&
    p.fleetStatus === 'onStation' &&
    p.fleetLocation === p.planetId &&
    !p.visitor
  )
}
export function canFinish(p: Player, f: FrameCheck, permissions: string, buffer: number) {
  return !!f.ready && p.height >= f.ready && !f.attempted && !f.hold && controlsFrame(p, f, permissions, buffer)
}

export async function verifyFrame(p: Player, f: FrameCheck) {
  const [o, raw, actor] = await Promise.all([
    opening(f),
    lcd<Evidence>('/structs/struct/' + f.unit.id),
    readPlayer(p.id),
  ])
  const t = timing(o, p, f),
    unit = f.unit,
    s = raw.Struct,
    a = raw.structAttributes
  if (
    !t ||
    t.start !== f.start ||
    t.ready !== f.ready ||
    o.status !== 'eligible' ||
    o.proofVersion !== 1 ||
    !Number.isSafeInteger(Number(o.height)) ||
    Number(o.height) < t.ready ||
    Math.abs(actor.height - Number(o.height)) > 6 ||
    s.id !== unit.id ||
    s.owner !== p.id ||
    Number(s.type) !== unit.type ||
    s.locationId !== unit.locationId ||
    s.locationType !== (unit.type === 8 ? 'fleet' : 'planet') ||
    s.operatingAmbit !== unit.ambit ||
    Number(s.slot) !== unit.slot ||
    Number(s.buildOpening?.startHeight || a.blockStartBuild) !== f.start ||
    a.isDestroyed !== false ||
    a.isBuilt !== false ||
    actor.id !== p.id ||
    actor.planetId !== p.planetId ||
    actor.fleetId !== p.fleetId ||
    !actor.observedAt ||
    Date.now() - actor.observedAt > 15000
  )
    return
  return actor
}
export async function built(p: Player, f: FrameCheck, height: number) {
  const after = await readPlayer(p.id),
    u = after.structs.find((u) => u.id === f.unit.id)
  return (
    Number.isSafeInteger(height) &&
    height > 0 &&
    after.height >= height &&
    after.id === p.id &&
    after.planetId === p.planetId &&
    after.fleetId === p.fleetId &&
    same(u, f.unit) &&
    u?.built === true
  )
}
