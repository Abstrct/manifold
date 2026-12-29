import { followUnresolved, submitOrderFor } from './orders'
import { observe, type Pair } from './accord-sensor'
import { Reply, ReplyHeld, type Leg, type Scene, type Stage } from './accord-reply'

export type Answer = { stage: Stage | 'ended'; name: string; until: number; waiting: boolean; note?: string }
export type Session = { update: () => void; stop: (note?: string) => void }
export const reason = (e: unknown) =>
  e instanceof ReplyHeld ? e.message : 'I could not keep both ships in focus.'

// A separate in-browser lock holds one intention across tabs. Ordinary ship
// orders still use their usual lock, account checks, simulation and journal.
export function replyOnce(first: Scene, current: () => Scene | undefined, display: (s: Answer) => void): Session {
  const plan = new Reply(first)
  const controller = new AbortController()
  const signal = controller.signal
  let stage: Stage | 'ended' = 'settling'
  let pending: Promise<void> | undefined
  let ready = false,
    heard = false,
    mayBeInWater = false,
    note: string | undefined,
    waiting = false
  function show() {
    display({ name: plan.name, stage, until: plan.end, note, waiting })
  }
  function close(text?: string) {
    if (signal.aborted) return
    controller.abort()
    stage = plan.stage === 'complete' ? 'complete' : 'ended'
    note = text
    if (plan.risk && mayBeInWater)
      note = (text || 'I stopped.') + ' My ship may still be in water. Check before moving.'
    if (plan.aboard && stage !== 'complete') note = (text || 'I stopped.') + ' My return was confirmed.'
    window.clearTimeout(limit)
    window.clearInterval(timer)
    show()
  }
  function update() {
    if (signal.aborted) return
    const scene = current()
    if (!scene || !scene.enabled || document.hidden) return close('I stopped listening.')
    if (!ready || !scene.audible) {
      if (heard || Date.now() - plan.started > 2500) return close('I need this hand and both voices in reach.')
      return
    }
    heard = true
    try {
      const leg = plan.next(scene)
      if (plan.stage === 'complete') return close()
      if (stage !== plan.stage) {
        stage = plan.stage
        show()
      }
      if (leg) {
        if (waiting) return close('One movement is still unresolved.')
        waiting = true
        pending = send(leg)
      }
    } catch (e) {
      close(reason(e))
    }
  }

  async function send(leg: Leg) {
    let after: Pair | undefined
    let refused = false
    const allowed = () => {
      const scene = current()
      const yes = !signal.aborted && !refused && !!scene && plan.permit(scene, leg, after)
      if (!yes) {
        refused = true
        if (leg === 'water') mayBeInWater = false
      }
      return yes
    }
    try {
      if (!allowed() || (await followUnresolved(plan.own)) || !allowed()) return close('I held the movement.')
      const receipt = await submitOrderFor(plan.own, plan.order(leg), {
        signal,
        stillAuthorized: allowed,
        recheckPosition: async (stage) => {
          try {
            if (stage !== 'afterSimulation' || after || !allowed()) return false
            const scene = current()!
            after = await observe(plan.own, plan.peer, scene.local, signal)
            if (!allowed()) return false
            if (leg === 'water') mayBeInWater = true
            return true
          } catch {
            refused = true
            return false
          }
        },
      })
      if (signal.aborted) return
      if (!after || refused) return close('The ships changed before I could answer.')
      if (leg === 'water' && receipt.status === 'rejected') mayBeInWater = false
      plan.confirm(leg, receipt)
      const scene = current()
      if (scene && scene.enabled) {
        const p = scene.m.state.bodies[plan.own]
        scene.m.save({
          id: 'reply-' + plan.started + '-' + leg + '-' + plan.own,
          label: 'Signal · ' + (leg === 'water' ? 'Answered' : 'Returned'),
          detail: leg === 'water' ? 'One reply from water.' : 'Folded back to land.',
          playerId: plan.own,
          planetId: p.planetId,
          structId: plan.order(leg).structId,
          time: new Date().toISOString(),
          height: receipt.height!,
        })
      }
    } catch (e) {
      close(
        refused
          ? 'The ships changed before I could answer.'
          : after && !(e instanceof ReplyHeld)
            ? 'I missed the result. I won’t repeat the movement.'
            : reason(e),
      )
    } finally {
      waiting = false
      const scene = current()
      if (scene?.enabled && scene.own === plan.own && !document.hidden) scene.m.refresh(plan.own)
      if (signal.aborted) show()
      else update()
    }
  }
  const limit = window.setTimeout(() => close('The five minutes passed.'), Math.max(1, plan.end - Date.now()))
  const timer = window.setInterval(update, 480)
  show()
  void navigator.locks
    .request('manifold.accord.reply.' + plan.own, { ifAvailable: true }, async (lock) => {
      if (signal.aborted) return
      if (!lock) return close('I am already listening for a call in another window.')
      if (await followUnresolved(plan.own)) return close('A previous movement needs review.')
      if (signal.aborted) return
      ready = true
      const done = new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve(), { once: true }),
      )
      update()
      await done
      await pending
    })
    .catch(() => close('I could not reserve this hand for one answer.'))
  return { update, stop: close }
}
