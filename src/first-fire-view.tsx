import { useEffect, useRef, useState } from 'react'
import { AudioLines, ArrowUpRight, ChevronDown, Square } from 'lucide-react'
import type { Being } from './being'
import type { World } from './metabolism-model'
import { sound } from './hearing'
import { marker } from './sonify'
import { engines, firstFire, fireStages, fireKey, type Fire } from './first-fire'
import { change, feelFire } from './first-fire-ear'
import { Ember } from './first-fire-light'
import { useDesigns } from './formation'
import './first-fire.css'

const n = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 6 })
const w = (value: number) => n(Math.abs(value) / 1000) + ' W'
const spare = (value: number) => w(value) + (value < 0 ? ' short' : ' spare')
const amount = (v: number) => n(v / 100) + ' g'
const names = ['Together', 'The silence', 'My own fire']

function useFire(being: Being) {
  const h = being.m.hearing
  const [held, remember] = useState<Fire>()
  const [at, stage] = useState(2)
  const [message, note] = useState('')
  const end = useRef<(() => void) | undefined>(undefined)
  const playing = !!held
  const halt = () => {
    end.current?.()
    end.current = undefined
    remember(undefined)
    stage(2)
  }
  const blocked = h.scanning || h.relayGate.speaking || (h.caption?.priority ?? 0) >= 70 || h.mix.still
  const calm = () => !document.hidden && !sound.isolated && !blocked
  function hear(f: Fire) {
    note('')
    if (playing) return halt()
    if (!calm()) return note(h.mix.still ? 'Leave stillness to listen.' : 'Let this signal pass first.')
    h.enable()
    stage(0)
    remember(f)
  }
  useEffect(() => {
    if (!held || !h.active) return
    if (!calm() || !h.mix.level || !sound.ctx || !sound.outer) return halt()
    const stop = feelFire(sound.ctx, sound.outer, h.mix, held)
    // Let the ordinary bed recede. Live alerts keep their separate path.
    sound.holdBreath(true)
    const times: number[] = []
    const pulse = (i: number) => {
      if (navigator.vibrate && h.mix.haptics)
        navigator.vibrate(i === 0 ? 35 : i === 1 ? [24, 70, 24] : held.warm >= 0 ? 135 : [15, 48, 15, 48, 15])
      stage(i)
    }
    pulse(0)
    for (const i of [1, 2, 3])
      times.push(window.setTimeout(() => (i === 3 ? halt() : pulse(i)), change[i] * 1000))
    end.current = () => {
      for (const timer of times) window.clearTimeout(timer)
      if (h.mix.haptics && navigator.vibrate) navigator.vibrate(0)
      stop()
      sound.holdBreath(false)
    }
    return () => {
      end.current?.()
      end.current = undefined
    }
  }, [held, h.active])
  useEffect(() => {
    if (!playing) return
    if (blocked || !h.mix.level || !h.active) {
      halt()
      return
    }
    const cancel = () => halt()
    document.addEventListener('visibilitychange', cancel)
    window.addEventListener('manifold-rest', cancel)
    window.addEventListener('blur', cancel)
    return () => {
      document.removeEventListener('visibilitychange', cancel)
      window.removeEventListener('manifold-rest', cancel)
      window.removeEventListener('blur', cancel)
    }
  }, [playing, blocked, h.active, h.mix.level, h.mix.haptics, h.mix.mono, h.mix.width])
  return { held, at, hear, halt, message }
}

export function FirstFire({ being, w: world, quiet }: { being: Being; w: World; quiet: boolean }) {
  const { m, hands } = being
  const { types, retry } = useDesigns(true)
  const [type, select] = useState(20)
  const [g, weigh] = useState(100)
  const { held, at, hear, halt, message } = useFire(being)
  const design = types?.get(String(type))
  const fresh = design && firstFire(hands, world.id, design, g, Date.now())
  const f = held ?? fresh
  const region = useRef<HTMLElement>(null)
  useEffect(() => {
    region.current?.focus({ preventScroll: true })
    region.current?.closest('.be-scroll')?.scrollTo({ top: 0 })
  }, [])
  useEffect(() => {
    if (held) region.current?.querySelector('.fr-glow')?.scrollIntoView({ block: 'nearest' })
  }, [held])
  const direct = being.linked && !m.preview && m.identities.some((i) => i.playerId === world.id)
  const choose = (v: number) => {
    halt()
    weigh(v)
  }
  const voices = f && fireStages(f)[at]
  const remain = f && [f.pick.running, f.pick.alone, f.warm][at]
  const late = held && (!fresh || fireKey(held) !== fireKey(fresh))
  const next = world.path?.first ?? -1
  return (
    <section
      ref={region}
      tabIndex={-1}
      aria-label="My own fire"
      className="fr-room"
      data-stage={at}
      data-short={(remain ?? 0) < 0}
    >
      <div className="fr-control">
        <div className="be-brow">{world.name} · Rehearsal</div>
        <h1>My own fire.</h1>
        <p>Let the shared power fall away. How much of me could I keep alive?</p>
        <div className="fr-set">
          <label className="mt-choice">
            <select
              aria-label="Imagine a generator"
              value={type}
              onChange={(e) => {
                halt()
                select(Number(e.target.value))
              }}
            >
              {engines.map((name, i) => (
                <option key={name} value={i + 20}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
          {f && <strong>{n(f.rate * 1000)} W / g</strong>}
        </div>
        {!f ? (
          <p className="fr-detail" role="status">
            {types === undefined
              ? 'I am sensing my machines.'
              : !design
                ? 'I can’t read this design.'
                : 'I need a current home, its power and a matching design.'}
            {types === null && (
              <button className="be-link" onClick={retry}>
                Listen again
              </button>
            )}
          </p>
        ) : (
          <>
            <label className="fr-amount">
              Alpha imagined <b>{amount(g)}</b>
              <input
                type="range"
                min={1}
                max={1200}
                step={1}
                value={g}
                aria-label="Imagined Alpha"
                aria-valuetext={amount(g)}
                onChange={(e) => choose(e.target.valueAsNumber)}
              />
            </label>
            <div className="fr-change">
              <button className="be-link" onClick={() => choose(100)}>
                One gram
              </button>
              {f.threshold > 0 && f.threshold <= 1200 && (
                <button className="be-link" onClick={() => choose(f.threshold)}>
                  Just enough · {amount(f.threshold)}
                </button>
              )}
            </div>
            <div className="fr-actions">
              <button className="be-button be-bright" onClick={() => hear(f)}>
                {held ? (
                  <>
                    <Square size={16} /> Stop listening
                  </>
                ) : (
                  <>
                    <AudioLines size={17} /> Hear the change
                  </>
                )}
              </button>
            </div>
            {message && <p role="status">{message}</p>}
          </>
        )}
      </div>
      {f && voices && remain != null && (
        <>
          <div className="fr-glow">
            <Ember fire={f} stage={at} quiet={quiet} />
            <section aria-live="polite" aria-atomic="true">
              <div className="be-brow">
                {names[at]} · {marker(f.pick.slot)}
              </div>
              <h2>{spare(remain)}</h2>
              <p>
                {voices.length} of {f.group.length} {f.group.length === 1 ? 'hand' : 'hands'} covered
                {f.source ? ' on this supply' : ''}
              </p>
            </section>
            <small>
              {late
                ? 'A newer reading is waiting.'
                : held
                  ? 'Holding the opening reading.'
                  : 'Only hands with known power count.'}
            </small>
          </div>
          <div className="fr-detail">
            <div>
              <div className="be-brow">This hand · {spare(f.pick.running)} now</div>
              <p>
                I draw {w(f.pick.draw)}. Without my share of {w(f.pick.share)} I would{' '}
                {f.pick.alone < 0 ? 'fall ' : 'have '}
                {spare(f.pick.alone)}. Local power pledges still count.
              </p>
              <p>
                {f.state === 'online'
                  ? 'The generator already draws '
                  : f.state === 'forming'
                    ? 'The frame draws ' + w(f.assembly) + '. When finished it draws '
                    : 'The generator would draw '}
                {w(f.cost)}. At this design’s rate, {amount(f.hundredths)} makes {w(f.heat)} here alone.{' '}
                {f.state === 'off'
                  ? 'I leave any old fuel out of this estimate.'
                  : f.state === 'online'
                    ? 'I hold the output of earlier fuel steady in this rehearsal.'
                    : ''}
              </p>
            </div>
            <div>
              <div className="be-brow">
                {f.owned == null ? 'Vault out of reach' : n(f.owned) + ' g in this vault'}
              </div>
              <p>
                {f.before < 0
                  ? 'Even with shared power I’m ' + w(f.before) + ' short before the fuel could help. '
                  : ''}
                {f.owned != null && f.owned < g / 100 && 'I need ' + n(g / 100 - f.owned) + ' g more. '}
                {!held &&
                  next >= 0 &&
                  f.owned !== undefined &&
                  f.owned < g / 100 &&
                  'My next gram could arrive ' +
                    (next === 0 ? 'this turn' : 'in ' + next + (next === 1 ? ' turn' : ' turns')) +
                    ' if every step lands. '}
              </p>
              <p>
                The last sound assumes the generator was lit before the loss. This spends nothing. A real burn is
                permanent. Losing the machine ends its supply.
              </p>
              {!held && direct && (
                <button
                  className="be-link"
                  onClick={() => m.direct(world.id, f.unit ? { unit: f.unit } : { build: f.type })}
                >
                  {f.unit ? 'Inspect ' + engines[type - 20] : 'Plan ' + engines[type - 20]}{' '}
                  <ArrowUpRight size={15} />
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
