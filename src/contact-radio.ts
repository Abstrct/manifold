import { useEffect, useState, useRef } from 'react'
import { LCD } from './network'
import { edge, fresh, identify, iris, vela, type Contact, type Signal } from './contact'
import { CHAIN } from './orders/protocol'

export async function sight(reverse: boolean, local: string[], stop: AbortSignal) {
  const far = reverse ? vela : iris,
    near = reverse ? iris : vela
  const signal = AbortSignal.any([stop, AbortSignal.timeout(6300)])
  const get = async (path: string) => {
    const r = await fetch(LCD + path, { credentials: 'omit', signal, cache: 'no-store' })
    if (!r.ok) throw Error('Lost contact')
    return r.json()
  }
  const at = Date.now()
  const [{ Player }, { Fleet }, { Struct, structAttributes }, { Planet }, { block }] = await Promise.all([
    get('/structs/player/' + far.id),
    get('/structs/fleet/' + far.fleet),
    get('/structs/struct/' + far.ship),
    get('/structs/planet/' + near.world),
    get('/cosmos/base/tendermint/v1beta1/blocks/latest'),
  ])
  const age = Date.now() - Date.parse(block.header.time)
  const height = block.header.height
  if (typeof height !== 'number' && !(typeof height === 'string' && /^[1-9]\d*$/.test(height))) return null
  if (block.header.chain_id !== CHAIN || !(age >= -5000 && age < 20000)) return null
  return identify(far, near, local, { Player, Fleet, Struct, structAttributes, Planet }, at, Number(height))
}

export function useRadio(reverse: boolean, local: string[], listening: boolean, enabled = true) {
  const [sample, set] = useState<Contact | null>(null)
  const [event, ring] = useState<{ type: Signal; at: number } | null>(null)
  const previous = useRef<Contact | null>(null)
  const key = local.join('/')
  useEffect(() => {
    let disposed = false,
      timer = 0,
      pending = false
    const abort = new AbortController()
    const far = reverse ? vela : iris
    if (!enabled || previous.current?.owner !== far.id || local.includes(far.id)) {
      previous.current = null
      set(null)
      ring(null)
    }
    if (!enabled || local.includes(far.id)) return
    async function read() {
      if (pending || document.hidden || disposed) return
      pending = true
      const c = await sight(reverse, local, abort.signal).catch(() => null)
      if (disposed) return
      pending = false
      if (document.hidden) return
      const before = previous.current
      // Forget a sustained gesture after any gap. A stationary ship that
      // reappears in water is presence until we see it change again.
      const type = edge(before, c)
      if (type) ring({ type, at: Date.now() })
      else if (c && (!before || !fresh(before, c.at) || c.height < before.height || before.layer !== c.layer))
        ring(null)
      if (before && !c) ring({ type: 'uncertain', at: Date.now() })
      previous.current = c
      set(c)
      timer = window.setTimeout(read, c ? (listening ? 3200 : 10800) : 22000)
    }
    function visibility() {
      clearTimeout(timer)
      if (document.hidden) {
        set(null)
        previous.current = null
        ring(null)
      } else void read()
    }
    document.addEventListener('visibilitychange', visibility)
    void read()
    return () => {
      disposed = true
      clearTimeout(timer)
      abort.abort()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [key, reverse, listening, enabled])
  return {
    sample:
      enabled &&
      sample &&
      sample.owner === (reverse ? vela : iris).id &&
      !local.includes(sample.owner) &&
      fresh(sample, Date.now())
        ? sample
        : null,
    event,
  }
}
