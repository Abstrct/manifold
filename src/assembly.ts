import { useRef, useState } from 'react'
import { LCD, readPlayer, type Player, type Struct } from './network'
import type { Order } from './orders'

export type Body = Pick<Player, 'id' | 'name' | 'planetId'>
export interface Frame {
  owner: Body
  id: string
  name: string
  start: number
  ready: number
}
type Opening = { objectId: string; firstLegalHeight: string; startHeight: string; status: string }
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Bind each instruction to a specific body, berth and opening cycle.
export function useAssembly(player: Player) {
  const [frames, setFrames] = useState<Frame[]>([])
  const session = useRef(0)
  // Orders can settle after the player returns to observation. Capture their
  // session before dispatch so an old receipt cannot start a new process.
  const life = session.current
  const clear = () => {
    session.current++
    setFrames([])
  }
  const pause = (id: string) => setFrames((old) => old.filter((f) => f.id !== id))
  const queue = (frame: Frame) => {
    if (life === session.current) setFrames((old) => [...old.filter((f) => f.id !== frame.id), frame])
  }
  async function track(owner: Body, command: Extract<Order, { kind: 'build' }>, height: number) {
    for (const ms of [0, 2600, 5500]) {
      if (ms) await delay(ms)
      if (session.current !== life) return
      try {
        const linked = await readPlayer(owner.id)
        const unit = linked.structs.find(
          (u: Struct) =>
            !u.built && u.type === command.typeId && u.ambit === command.ambit && u.slot === command.slot,
        )
        if (!unit) continue
        const response = await fetch(LCD + '/structs/work/build/' + unit.id, {
          signal: AbortSignal.timeout(9000),
        })
        if (!response.ok) continue
        const data: Opening = await response.json()
        if (data.objectId !== unit.id || Number(data.startHeight) !== height) return
        if (!['waiting', 'eligible'].includes(data.status) || !Number(data.firstLegalHeight)) continue
        queue({ owner, id: unit.id, name: unit.name, start: height, ready: Number(data.firstLegalHeight) })
        return
      } catch {
        /* Refresh the read only. An uncertain order is never replayed. */
      }
    }
    throw Error('Frame not acquired')
  }
  return { frames, here: frames.filter((f) => f.owner.id === player.id), track, pause, queue, clear }
}
