import { BinaryWriter } from 'cosmjs-types/binary'
import { id, uint, type Identity } from './protocol'
import type { Job } from './work'
import type { Relief } from '../accord-orbit'

const ambits = { water: 1, land: 2, air: 3, space: 4 }
// Local to the current gesture. The ordinary exploration message has no
// world field. Never send a first landing as a departure, or vice versa.
type Origin = {
  playerId: string
  guildId: string
  planetId: string
  fleetId: string
  survey: () => Promise<boolean>
}
export type Order =
  | { kind: 'explore'; origin?: Origin }
  | { kind: 'move'; planetId: string; relief?: Relief }
  | { kind: 'shift'; structId: string; ambit: keyof typeof ambits }
  | { kind: 'build'; typeId: number; ambit: keyof typeof ambits; slot: number }
  | { kind: 'infuse'; structId: string; microAlpha: string; verifySupply?: () => Promise<boolean> }
  | { kind: 'deactivate'; structId: string; verifySupply?: () => Promise<boolean> }
  | { kind: 'activate' | 'cloak' | 'uncloak' | 'clearDefense'; structId: string }
  | { kind: 'defend'; structId: string; targetId: string }
  | { kind: 'attack'; structId: string; targetId: string; weapon?: 'primary' | 'secondary' }
  | { kind: 'guildRequest'; guildId: string }
  | { kind: 'rename'; name: string }
  | Job

const hullOrders = {
  activate: 'StructActivate',
  deactivate: 'StructDeactivate',
  cloak: 'StructStealthActivate',
  uncloak: 'StructStealthDeactivate',
  clearDefense: 'StructDefenseClear',
}
const completion = {
  completeBuild: ['StructBuildComplete', 1n << 20n],
  mine: ['StructOreMinerComplete', 1n << 21n],
  refine: ['StructOreRefineryComplete', 1n << 22n],
  completeRaid: ['PlanetRaidComplete', 1n << 23n],
} as const

export function checkPermission(owner: Identity, order: Order) {
  // Planet moderation and guild requests are evaluated by the game's handler.
  if (order.kind === 'rename' || order.kind === 'guildRequest') return
  const mask = order.kind === 'infuse' ? 32n : (completion[order.kind as keyof typeof completion]?.[1] ?? 1n)
  if (!(uint(owner.permissions) & mask)) throw new Error('Control permission denied.')
}

export function fuelAmount(microAlpha: string): bigint {
  if (typeof microAlpha !== 'string' || !/^[1-9]\d{0,19}$/.test(microAlpha) || BigInt(microAlpha) >= 1n << 64n) {
    throw new Error('Invalid Alpha amount.')
  }
  return BigInt(microAlpha)
}

// v0.24.0 structs/structs/tx.proto. Only allowlisted messages reach the signer.
// Fields are numbered consecutively from 1 (creator), with default values omitted.
export function message(owner: Identity, order: Order, work?: { nonce: string; proof: string }) {
  function encode(type: string, ...fields: (string | number)[]) {
    const writer = BinaryWriter.create().uint32(10).string(owner.address)
    fields.forEach((value, index) => {
      const tag = (index + 2) << 3
      if (typeof value === 'string' && value.length) writer.uint32(tag | 2).string(value)
      if (typeof value === 'number' && value) writer.uint32(tag).uint64(value)
    })
    return { typeUrl: '/structs.structs.Msg' + type, value: writer.finish() }
  }
  switch (order.kind) {
    case 'explore': {
      const from = order.origin
      if (
        from
          ? owner.playerId !== from.playerId ||
            owner.guildId !== from.guildId ||
            owner.planetId !== id(from.planetId, 2) ||
            owner.fleetId !== id(from.fleetId, 9)
          : owner.planetId !== '' || owner.fleetId !== ''
      )
        throw Error('My home changed.')
      return encode('PlanetExplore', id(owner.playerId, 1))
    }
    case 'move':
      if (order.relief && order.planetId !== owner.planetId) throw Error('Home changed.')
      return encode('FleetMove', id(owner.fleetId, 9), id(order.planetId, 2))
    case 'infuse':
      // MsgStructGeneratorInfuse.infuseAmount is one denomination-suffixed
      // string, not a nested Coin. One gram is exactly 1,000,000 ualpha.
      return encode('StructGeneratorInfuse', id(order.structId, 5), fuelAmount(order.microAlpha) + 'ualpha')
    case 'shift':
      if (!Object.hasOwn(ambits, order.ambit)) throw new Error('Invalid design or build slot.')
      // MsgStructMove skips field 3. A Command Ship has a dedicated berth
      // (slot zero) on the fleet, whose location type is 9.
      return encode('StructMove', id(order.structId, 5), 0, 9, ambits[order.ambit])
    case 'activate':
    case 'deactivate':
    case 'cloak':
    case 'uncloak':
    case 'clearDefense':
      return encode(hullOrders[order.kind], id(order.structId, 5))
    case 'defend':
      return encode('StructDefenseSet', id(order.structId, 5), id(order.targetId, 5))
    case 'attack':
      return encode(
        'StructAttack',
        id(order.structId, 5),
        id(order.targetId, 5),
        order.weapon === 'secondary' ? 'secondaryWeapon' : 'primaryWeapon',
      )
    case 'rename': {
      const name = order.name.trim().normalize('NFC')
      if (!/^[\p{L}\d_\-' ]{3,25}$/u.test(name) || name.includes('  ') || /^\d+-\d+$/.test(name)) {
        throw new Error('Use a planet name of 3–25 letters, digits, spaces, apostrophes, hyphens or underscores.')
      }
      return encode('PlanetUpdateName', id(owner.planetId, 2), name)
    }
    case 'guildRequest':
      return encode('GuildMembershipRequest', id(order.guildId, 0), id(owner.playerId, 1))
    case 'build': {
      const { slot, typeId, ambit } = order
      if (
        !Number.isSafeInteger(typeId) ||
        typeId < 1 ||
        !Number.isInteger(slot) ||
        slot < 0 ||
        slot > 3 ||
        !Object.hasOwn(ambits, ambit)
      )
        throw new Error('Invalid design or build slot.')
      return encode('StructBuildInitiate', id(owner.playerId, 1), typeId, ambits[ambit], slot)
    }
    case 'completeBuild':
    case 'completeRaid':
    case 'mine':
    case 'refine': {
      if (!work) throw new Error('Work missing.')
      const object = order.kind === 'completeRaid' ? id(owner.fleetId, 9) : id(order.structId, 5)
      return encode(completion[order.kind][0], object, work.proof, work.nonce)
    }
    default:
      throw new Error('Unknown order.')
  }
}
