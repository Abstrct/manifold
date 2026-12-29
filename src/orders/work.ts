import { sha256 } from '@noble/hashes/sha2'
import { base64, hex } from '@scure/base'
import { CHAIN, id, lcd, uint, type Identity } from './protocol'

export type Job =
  { kind: 'completeBuild' | 'mine' | 'refine'; structId: string } | { kind: 'completeRaid'; planetId: string }
export interface Progress {
  signal?: AbortSignal
  onProgress?: (attempts: number) => void
  // Bounded automatic orders can expire while the browser is suspended.
  // Check synchronously before signing and at the final send boundary.
  stillAuthorized?: () => boolean
  // A scoped sortie may require fresh observations after long work and
  // simulation. This additional veto cannot replace the synchronous guard.
  recheckPosition?: (stage: 'afterWork' | 'afterSimulation') => Promise<boolean>
}
type Work = { challenge: string; limit: string }

interface Build extends Work {
  planetId: string
  category: string
  objectId: string
  status: string
  proofVersion: number
  height: string
  firstLegalHeight: string
}
interface Production {
  window: { chainId: string; limit: string; deadline: string; version: number }
  production: {
    structId: string
    playerId: string
    kind: number
    online: boolean
    solvedToday: boolean
    submissionBlocker: string
    job?: { challenge: string }
  }
}

async function current(job: Job, identity: Identity): Promise<Work> {
  if (job.kind === 'completeBuild' || job.kind === 'completeRaid') {
    const category = job.kind === 'completeRaid' ? 'raid' : 'build'
    const object = job.kind === 'completeRaid' ? id(identity.fleetId, 9) : id(job.structId, 5)
    const w = await lcd<Build>(`/structs/work/${category}/${object}`)
    if (w.category !== category || w.objectId !== object || w.proofVersion !== 1) {
      throw new Error('Unrecognized task.')
    }
    if (job.kind === 'completeRaid' && w.planetId !== id(job.planetId, 2)) {
      throw new Error('Fleet is out of position.')
    }
    if (w.status === 'waiting')
      throw new Error(`Task opens in ${uint(w.firstLegalHeight) - uint(w.height)} cycles.`)
    if (w.status === 'queued') throw new Error('Another fleet has priority.')
    if (w.status !== 'eligible') throw new Error('No open task here.')
    return w
  }
  const struct = id(job.structId, 5)
  const { window: w, production: p } = await lcd<Production>('/structs/production/struct/' + struct)
  if (
    p.playerId !== identity.playerId ||
    p.structId !== struct ||
    w.chainId !== CHAIN ||
    w.version !== 1 ||
    Number(p.kind) !== (job.kind === 'mine' ? 1 : 2)
  ) {
    throw new Error('Check the selected machine and production task.')
  }
  if (p.solvedToday) throw new Error('This cycle is complete. The next cycle opens at midnight UTC.')
  if (!p.online || !p.job) throw new Error('Activate this machine first.')
  if (p.submissionBlocker) throw new Error(`Production paused · ${p.submissionBlocker.replaceAll('_', ' ')}`)
  if (Number(w.deadline) <= Date.now() / 1000) throw new Error('This production window has closed.')
  return { challenge: p.job.challenge, limit: w.limit }
}

export async function doWork(
  job: Job,
  identity: Identity,
  signal: AbortSignal,
  progress?: Progress['onProgress'],
) {
  const start = await current(job, identity)
  signal.throwIfAborted()
  const challenge = base64.decode(start.challenge)
  let limit = uint(start.limit)
  if (challenge.length !== 32 || !limit) throw new Error('No valid work challenge.')
  const workers: Worker[] = []
  let attempts = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  type Result = { proof: string; nonce: string }
  let resolve!: (data: Result) => void
  let reject!: (error: unknown) => void
  const result = new Promise<Result>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  const cancel = () => reject(signal.reason)
  signal.addEventListener('abort', cancel)
  async function refresh() {
    if (stopped) return
    try {
      const next = await current(job, identity)
      if (stopped) return
      if (next.challenge !== start.challenge)
        throw new Error('The network assigned a new task. Issue a fresh order.')
      limit = uint(next.limit)
      for (const worker of workers) worker.postMessage({ limit })
      timer = setTimeout(refresh, interval)
    } catch (error) {
      reject(error)
    }
  }
  const interval = job.kind === 'mine' || job.kind === 'refine' ? 60_000 : 4_000
  try {
    const stride = Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
    for (let offset = 0; offset < stride; offset++) {
      const worker = new Worker(new URL('./work.worker.ts', import.meta.url), { type: 'module' })
      workers.push(worker)
      worker.onerror = () => reject(new Error('Could not run the work processor.'))
      worker.onmessage = ({ data }) => {
        attempts += data.attempts
        progress?.(attempts)
        if (data.proof) resolve(data)
      }
      worker.postMessage({ challenge, offset, stride, limit })
    }
    timer = setTimeout(refresh, interval)
    const { proof, nonce } = await result
    // Verify the exact bytes again here. Never delegate signing to a worker.
    const input = new Uint8Array(40)
    input.set(challenge)
    new DataView(input.buffer).setBigUint64(32, uint(nonce))
    const digest = sha256(input)
    if (hex.encode(digest) !== proof || new DataView(digest.buffer).getBigUint64(0) > limit) {
      throw new Error('Invalid work result. Order stopped.')
    }
    return { proof, nonce, challenge: start.challenge }
  } finally {
    stopped = true
    for (const worker of workers) worker.terminate()
    signal.removeEventListener('abort', cancel)
    clearTimeout(timer)
  }
}
