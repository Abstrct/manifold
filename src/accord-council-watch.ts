import { readPledges } from './collective'
import { chair, type Access } from './accord-council-actions'
import { bookKey, memory, sameBook, type Hearing } from './accord-council-book'
import { check } from './accord-council-mark'
import { invite, pause, totalLimit, type Plan, type Echo } from './accord-council-breath'
import { observeDuty, type Scan } from './accord-council-observe'

const interrupted = 'The voices changed. This breath has ended.'
const gap = 'I lost time. I let the interval go.'

function holdStill(first: Scan, signal: AbortSignal, guard: () => void) {
  return new Promise<void>((resolve, reject) => {
    const clear = () => {
      window.clearInterval(interval)
      signal.removeEventListener('abort', end)
    }
    function end() {
      clear()
      reject(signal.reason)
    }
    const interval = window.setInterval(() => {
      try {
        guard()
        if (Date.now() >= first.at + pause) {
          clear()
          resolve()
        }
      } catch (e) {
        clear()
        reject(e)
      }
    }, 500)
    signal.addEventListener('abort', end, { once: true })
    if (signal.aborted) end()
  })
}

export type Meeting = { echo: Echo; names: string[] }
export async function meet(
  a: Access,
  h: Hearing,
  shown: Plan,
  signal: AbortSignal,
  onFirst: (s: Scan) => void,
): Promise<Meeting> {
  const started = Date.now(),
    elapsed = performance.now()
  const request = invite(h, a.mine, readPledges(), started)
  check(request.ready && JSON.stringify(shown) === JSON.stringify(request.plan), interrupted)
  const plan = request.plan
  const mine = plan.places.find((v) => v.index === plan.mine)!
  const saved = localStorage.getItem(bookKey(a.mine))
  check(sameBook(h, memory(a.mine, started).hearing), interrupted)
  function guard() {
    signal.throwIfAborted()
    check(!document.hidden && chair(a, h.proposal).address === mine.address, interrupted)
    const now = Date.now()
    check(
      now >= started &&
        now - started < totalLimit &&
        Math.abs(now - started - performance.now() + elapsed) < 2000,
      gap,
    )
    check(now < plan.until && localStorage.getItem(bookKey(a.mine)) === saved, interrupted)
    // The same local promise must still cover all the seats we started
    // with. Do not mistake a substitution or a newly timed pledge for it.
    const consent = invite(h, a.mine, readPledges(), started)
    check(consent.ready && JSON.stringify(consent.plan) === JSON.stringify(plan), interrupted)
  }
  guard()
  const first = await observeDuty(plan, signal, guard)
  guard()
  onFirst(first)
  await holdStill(first, signal, guard)
  guard()
  check(Date.now() - first.at < pause + 3000, gap)
  const second = await observeDuty(plan, signal, guard, first)
  guard()
  check(second.at - first.at >= pause, gap)
  return {
    echo: {
      made: h.proposal.created,
      cause: plan.cause,
      mine: plan.mine,
      first: { at: first.at, signs: first.signs },
      second: { at: second.at, signs: second.signs },
    },
    names: second.names.map((name, i) => name || first.names[i]),
  }
}
