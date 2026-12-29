import { useEffect, useRef, useState } from 'react'
import type { Body, Frame } from './assembly'
import type { CareStep } from './instinct-watch'
import type { Mind } from './model'
import { submitAssemblyFor, submitOrderFor, checkOrderFor, orderError, type Order } from './orders'

export type Task = { owner: Body; name: string; attempts: number; cancel?: () => void }
export type Tasks = Record<string, Task>
const sensations: Partial<Record<Order['kind'], string>> = {
  infuse: 'The grid surges. I can feel the extra capacity.',
  explore: 'A new world comes into focus.',
  build: 'The frame is forming. The rest of me is free.',
  completeBuild: 'Assembly complete. A new Struct is within reach.',
  activate: 'I feel the draw of another machine.',
  deactivate: 'The machine falls quiet.',
  move: 'My fleet has shifted position.',
  mine: 'Extraction step complete.',
  refine: 'Refining step complete.',
  shift: 'My field of fire has shifted.',
}
type Props = Pick<Mind, 'assembly' | 'state' | 'identity' | 'own' | 'save' | 'notify' | 'open' | 'refresh'>
export function useActivities(
  { assembly, state, identity, own, save, notify, open, refresh }: Props,
  guardFrame?: (frame: Frame) => Promise<() => boolean>,
) {
  const [tasks, setTasks] = useState<Tasks>({})
  const busy = useRef(new Map<string, AbortController>())
  const generation = useRef(0)
  const life = generation.current
  function stopAll() {
    generation.current++
    for (const controller of busy.current.values()) controller.abort()
  }
  useEffect(() => stopAll, [])
  const task = tasks[state.player.id] ?? null
  function issue(
    order: Order,
    description: string,
    playerId?: string,
    stay = false,
    stillAuthorized?: () => boolean,
  ) {
    if (!identity || (playerId === undefined && !own)) return open('identity')
    return run(order, description, playerId ?? state.player.id, undefined, undefined, stay, stillAuthorized)
  }
  function execute(
    order: Order,
    description: string,
    id: string,
    signal: AbortSignal,
    stillAuthorized: () => boolean,
  ) {
    if (!identity || !['move', 'completeRaid'].includes(order.kind)) throw Error('No standing order.')
    return run(order, description, id, undefined, signal, false, stillAuthorized)
  }
  function finish(id: string, structId: string, signal: AbortSignal, stillAuthorized: () => boolean) {
    const owner = state.bodies[id]
    const frame = owner?.structs.find((u) => u.id === structId && !u.built)
    if (
      !identity ||
      !owner?.planetId ||
      !frame ||
      owner.visitor ||
      !(frame.type === 8
        ? owner.fleetId &&
          frame.locationId === owner.fleetId &&
          owner.fleetStatus === 'onStation' &&
          owner.fleetLocation === owner.planetId
        : (frame.type === 14 || frame.type === 15) && frame.locationId === owner.planetId)
    )
      throw Error('Frame out of reach.')
    return run(
      { kind: 'completeBuild', structId },
      'Assembling ' + frame.name,
      id,
      undefined,
      signal,
      false,
      stillAuthorized,
    )
  }
  function produce(
    order: Order,
    description: string,
    id: string,
    signal: AbortSignal,
    stillAuthorized: () => boolean,
  ) {
    const p = state.bodies[id]
    const s = p?.structs.find((unit) => 'structId' in order && unit.id === order.structId)
    if (
      !identity ||
      !p?.planetId ||
      !s?.built ||
      s.locationId !== p.planetId ||
      !(
        (s.type === 14 && (order.kind === 'activate' || order.kind === 'mine')) ||
        (s.type === 15 && (order.kind === 'activate' || order.kind === 'refine'))
      )
    )
      throw Error('This rig is outside the duty.')
    return run(order, description, id, undefined, signal, false, stillAuthorized)
  }
  function care(id: string, step: CareStep, signal: AbortSignal, stillAuthorized: () => boolean) {
    const p = state.bodies[id]
    if (
      !identity ||
      !p?.planetId ||
      p.planetId !== step.world ||
      p.fleetId !== step.fleet ||
      p.fleetLocation !== p.planetId ||
      p.fleetStatus !== 'onStation' ||
      p.visitor ||
      !p.powerVerified ||
      p.deadline !== step.deadline ||
      !['mine', 'refine'].includes(step.key) ||
      !Number.isInteger(step.slot) ||
      step.slot < 0 ||
      step.slot > 3
    )
      throw Error('I lost my place at home.')
    const typeId = step.key === 'mine' ? 14 : 15
    const home = p.structs.filter((u) => u.locationId === p.planetId)
    const work = p[step.key]
    const margin = p.capacity - p.load - step.buffer
    if (
      step.kind === 'frame' &&
      step.typeId === typeId &&
      margin >= 500 &&
      !home.some((u) => u.type === typeId || (u.ambit === 'land' && u.slot === step.slot))
    ) {
      const label = typeId === 14 ? 'Forming an extractor' : 'Forming a refinery'
      return run(
        { kind: 'build', typeId, ambit: 'land', slot: step.slot },
        label,
        id,
        undefined,
        signal,
        false,
        stillAuthorized,
      )
    }
    if (
      step.kind === 'rest' &&
      margin < 0 &&
      margin >= -500 &&
      work.structId === step.structId &&
      work.online &&
      !work.solvedToday &&
      work.progress === 0 &&
      work.attempt === step.attempt &&
      home.some(
        (u) =>
          u.type === typeId &&
          u.id === step.structId &&
          u.built &&
          u.online &&
          u.slot === step.slot &&
          u.draw === 500,
      )
    ) {
      return run(
        { kind: 'deactivate', structId: step.structId },
        'Resting a rig',
        id,
        undefined,
        signal,
        false,
        stillAuthorized,
      )
    }
    throw Error('My rig or power changed.')
  }
  async function run(
    order: Order,
    description: string,
    id: string,
    background?: Frame,
    automatic?: AbortSignal,
    stay = false,
    stillAuthorized?: () => boolean,
  ): Promise<{
    status: 'busy' | 'pending' | 'confirmed' | 'rejected'
    message?: string
    height?: number
    refused?: true
  }> {
    automatic?.throwIfAborted()
    if (generation.current !== life) return { status: 'busy' }
    const body = state.bodies[id]
    const distributed = Object.keys(state.bodyStatus).length > 1
    function status(message: string) {
      if (!automatic) notify(distributed ? (body?.planetName || body?.name || id) + ' · ' + message : message)
      return { status: 'busy' as const, message }
    }
    if (busy.current.has(id)) return status('This body is already carrying out an order.')
    if (body?.id !== id || state.bodyStatus[id] !== 'live') {
      refresh(id)
      return status('I can’t feel this body clearly yet.')
    }
    // A scoped dialog can outlive its original hull. Never redirect a
    // vanished unit to another world. Automatic frames have already been
    // matched by owner, berth and creation cycle in useAssembly.
    if (!background && 'structId' in order && !body.structs.some((s) => s.id === order.structId)) {
      refresh(id)
      return status('I can no longer reach that Struct here.')
    }
    const player: Body = { id, name: body.name, planetId: body.planetId }
    const abort = new AbortController()
    const signal = automatic ? AbortSignal.any([automatic, abort.signal]) : abort.signal
    const job: Task = {
      owner: player,
      name: description,
      attempts: 0,
      cancel: () => abort.abort(),
    }
    const update = (entry: Task) => setTasks((old) => ({ ...old, [id]: entry }))
    if (order.kind === 'completeBuild') assembly.pause(order.structId)
    busy.current.set(id, abort)
    update(job)
    // A migration stays in the last survey until the new home answers.
    if (!background && !automatic && !stay && !(order.kind === 'explore' && order.origin)) open(null)
    status(description + '…')
    const remember = (outcome: string, height = state.height) => {
      save({
        id: 'own-' + id + '-' + Date.now(),
        label: 'Order · ' + outcome,
        detail: description,
        playerId: id,
        planetId: 'planetId' in order ? order.planetId : player.planetId,
        structId: 'structId' in order ? order.structId : '',
        time: new Date().toISOString(),
        height,
      })
    }
    try {
      if (background && guardFrame && !stillAuthorized) {
        stillAuthorized = await guardFrame(background)
        if (signal.aborted || life !== generation.current || !stillAuthorized())
          return status('I held the frame. Check its power and resume assembly in Processes.')
      }
      const options = {
        signal,
        stillAuthorized,
        onProgress: (attempts: number) => update({ ...job, attempts }),
      }
      let receipt = background
        ? await submitAssemblyFor(id, background.id, options)
        : await submitOrderFor(id, order, options)
      if (receipt.status === 'pending') {
        update({ ...job, name: 'Listening for a response' })
        for (let checks = 0; checks < 5 && receipt.status === 'pending' && !signal.aborted; checks++) {
          await new Promise((r) => setTimeout(r, 3500))
          if (signal.aborted) break
          receipt = await checkOrderFor(id, receipt.hash).catch(() => receipt)
        }
      }
      remember(
        receipt.status === 'confirmed'
          ? 'Complete'
          : receipt.status === 'rejected'
            ? 'Interrupted'
            : 'Awaiting signal',
        receipt.height,
      )
      if (receipt.status === 'confirmed') {
        // An automatic frame belongs to its limited watch. Never leave it
        // in the independent assembly queue after those orders expire.
        if (
          !automatic &&
          order.kind === 'build' &&
          receipt.height &&
          !signal.aborted &&
          life === generation.current
        ) {
          void assembly
            .track(player, order, receipt.height)
            .catch(() => status('I lost track of the frame. Resume assembly in Processes.'))
        }
        status(sensations[order.kind] || 'My order reached its destination.')
      } else status(receipt.message)
      refresh(id)
      // Only a matching refusal is definitive. A thrown error below can
      // follow an interrupted send and may still have an outcome to verify.
      return receipt.status === 'rejected' ? { ...receipt, refused: true } : receipt
    } catch (error) {
      const wait = error instanceof Error && error.message.match(/^Task opens in (\d+) cycles/)
      if (
        !automatic &&
        !signal.aborted &&
        life === generation.current &&
        wait &&
        order.kind === 'completeBuild'
      ) {
        const unit = background ?? body.structs.find((s) => s.id === order.structId)
        if (unit) {
          assembly.queue({
            id: unit.id,
            name: unit.name,
            owner: player,
            start: state.height,
            ready: state.height + Number(wait[1]) + 1,
          })
          status('The frame needs ' + wait[1] + ' more cycles. I’ll finish it when it’s ready.')
          return { status: 'busy' }
        }
      }
      if (
        !signal.aborted &&
        life === generation.current &&
        background &&
        error instanceof Error &&
        error.message === 'Another order is in progress.'
      ) {
        assembly.queue({ ...background, ready: state.height + 4 })
        return { status: 'busy' }
      }
      const detail = abort.signal.aborted || automatic?.aborted ? 'Process stopped.' : orderError(error)
      status(detail)
      remember(detail)
      return { status: 'rejected', message: detail }
    } finally {
      busy.current.delete(id)
      setTasks((old) => {
        const next = { ...old }
        delete next[id]
        return next
      })
    }
  }
  useEffect(() => {
    if (life !== generation.current) return
    for (const frame of assembly.frames) {
      const { id } = frame.owner
      if (
        frame.ready > state.height ||
        busy.current.has(id) ||
        state.bodyStatus[id] !== 'live' ||
        !state.bodies[id]
      )
        continue
      void run({ kind: 'completeBuild', structId: frame.id }, 'Assembling ' + frame.name, id, frame)
    }
  }, [state.height, state.bodyStatus, state.bodies, assembly.frames, Object.keys(tasks).length])
  return { task, tasks, issue, execute, produce, finish, care, stopAll }
}
