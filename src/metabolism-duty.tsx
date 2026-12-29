import { useState } from 'react'
import { ArrowUpRight, ChevronDown, Orbit, Square, WandSparkles } from 'lucide-react'
import type { Being } from './being'
import { canInstinct, canOperateRig } from './conductor'
import { condition, slotsFor, type Rule } from './energy'
import { currentHome } from './last-ore'
import { instinctLimit } from './instinct-watch'
import { gentleWatch, tendRule, type World } from './metabolism-model'
import { atHome, dutyPrefix, singleScope } from './metabolism-scope'
import { sound } from './hearing'
import { AfterTurnOffer } from './after-turn-offer'
import type { NextCut } from './first-gram'

const expiry = (ms: number) =>
  new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }) + ' UTC'
const span = (windows: number) => windows + (windows === 1 ? ' window' : ' windows')
function blocked(being: Being, w: World, rule: Rule | undefined) {
  const { m, choice } = being
  const p = w.player
  if (!p || !currentHome(m, p)) return 'I need a fresh reading of this world.'
  if (!rule)
    return !w.path?.refinery && p.ore
      ? 'I need a refinery for the ore here.'
      : 'I need usable ore and a finished rig.'
  if (choice.observeOnly) return 'I’m keeping still. Change my desire to resume work.'
  if (m.conductor.active) return 'The whole field is already on watch.'
  if (!atHome(p)) return p.visitor ? 'A visitor blocks production.' : 'I need my fleet at home.'
  if (m.duties.active >= Math.min(2, choice.plan.workers)) return 'My workers are occupied.'
  if (
    m.tasks[p.id] ||
    m.campaign.fleets[p.id]?.enabled ||
    m.campaign.fleets[p.id]?.phase === 'scouting' ||
    m.assembly.frames.some((f) => f.owner.id === p.id)
  )
    return 'This hand is already committed.'
  const owner = m.identities.find((i) => i.playerId === p.id)
  const slots = slotsFor(p, rule)
  if (
    !owner?.address ||
    slots.length !== (rule.mode === 'both' ? 2 : 1) ||
    slots.some((s) => !canOperateRig(owner, s.key))
  )
    return 'I can’t direct those rigs.'
  if (m.conductor.outstanding({ id: p.id, address: owner.address })) return 'An earlier order needs review.'
  if (!p.powerVerified) return 'I need a verified power reading.'
  if (!navigator.locks?.request) return 'I can’t hold a watch in this window.'
  const buffer = rule.reserve + (being.hands.find((hand) => hand.id === p.id)?.reserved ?? 0)
  if (rule.windows === 1 && slots.every((s) => condition(p, s.key, buffer)))
    return condition(p, slots[0].key, buffer)
  if (!p.deadline || p.deadline * 1000 <= Date.now()) return 'I’m waiting for the next window.'
  return ''
}

export function Duty({
  being,
  world: w,
  pin,
  step,
}: {
  being: Being
  world: World
  pin: () => void
  step?: NextCut
}) {
  const { m, choice, linked } = being
  const { conductor: c, duties: d } = m
  const [windows, choose] = useState<number>()
  const [pending, wait] = useState(false)
  const [note, report] = useState('')
  const p = w.player
  const plan = gentleWatch(choice.plan, c.options.reserve)
  // A remembered path initially offers one explicit step on one rig. Choosing
  // a longer ordinary duty is separate from saving or hearing a goal.
  const duration = windows ?? (step ? -1 : 0)
  const cut = duration === -1 ? step : undefined
  const rule: Rule | undefined = cut
    ? { mode: cut.key, first: cut.key, windows: 1, reserve: plan.reserve }
    : tendRule(w, plan.reserve, duration > 0 ? duration : undefined)
  const waitsForTurn = !!(p && rule && rule.windows > 1 && slotsFor(p, rule).every((s) => p[s.key].solvedToday))
  const active = d.plans[w.id]
  const mine = active?.tag?.startsWith(dutyPrefix)
  const tending = !!active?.enabled
  const stop = tending && mine
  const until =
    p?.deadline && p.windowSeconds && rule ? (p.deadline + (rule.windows - 1) * p.windowSeconds) * 1000 : 0
  const reason = linked ? cut?.hold || blocked(being, w, rule) : ''
  const after = m.afterTurn.active
  const allReady = linked && !c.active && !pending && !choice.observeOnly && !after && canInstinct(m)
  const generator = p?.structs.find((u) => [20, 21, 22].includes(u.type))
  const verb = cut
    ? cut.key === 'mine'
      ? 'Mine one step'
      : 'Refine one step'
    : rule?.mode === 'both'
      ? 'Mine and refine'
      : rule?.mode === 'mine'
        ? 'Extract ore'
        : 'Refine ore'
  function start() {
    if (!p || !rule || !linked || pending || tending || after || cut?.hold || blocked(being, w, rule)) return
    if (cut && !cut.check()) return report('The saved path changed. Read this hand again.')
    const owner = m.identities.find((who) => who.playerId === p.id)
    if (!owner) return
    const began = d.start(p.id, rule, singleScope(p, owner.address, rule, plan.workers, until, c.outstanding))
    if (began) {
      report('')
      sound.play('ready', w.slot)
    } else report('I couldn’t begin. Check this hand and its other duties.')
  }
  async function all() {
    if (!allReady || !canInstinct(m)) return
    wait(true)
    report('')
    try {
      if (await c.startInstinct(plan)) sound.play('ready', w.slot)
      else report('I couldn’t hold this watch. Check the other duties.')
    } finally {
      wait(false)
    }
  }
  if (!linked)
    return (
      <div className="mt-orders mt-public">
        <p>I can sense these worlds. I need hands of my own to direct their work.</p>
        <button className="be-link" onClick={() => m.open('identity')}>
          Awaken <ArrowUpRight size={15} />
        </button>
      </div>
    )
  return (
    <div className="mt-duty" onPointerDownCapture={pin} onFocusCapture={pin}>
      <div className="mt-orders">
        <div className="mt-one">
          {stop ? (
            <button className="be-button" onClick={() => d.stopTagged(w.id, active.tag!)}>
              <Square size={15} />
              Stop this duty
            </button>
          ) : tending ? (
            <button className="be-link" onClick={() => m.open(c.instinct ? 'autonomy' : 'energy')}>
              Review current duty <ArrowUpRight size={15} />
            </button>
          ) : (
            rule && (
              <>
                <button className="be-button mt-go" onClick={start} disabled={pending || !!reason || !!after}>
                  {verb}
                </button>
                <label className="mt-choice">
                  <select aria-label="Duty length" value={duration} onChange={(e) => choose(+e.target.value)}>
                    {step && <option value={-1}>Goal · 1 step</option>}
                    <option value={0}>
                      {w.path && w.path.first >= 0 ? 'Through ' + span(w.path.first + 1) : 'This window'}
                    </option>
                    {[1, 3, 7, 14].map((n) => (
                      <option key={n} value={n}>
                        {span(n)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </label>
              </>
            )
          )}
        </div>
        <div className="mt-one">
          {c.instinct ? (
            <button className="be-button" onClick={after ? m.afterTurn.stop : c.stop}>
              <Square size={15} />
              {after ? 'End gentle watch' : 'End group watch'}
            </button>
          ) : (
            !c.active &&
            !after &&
            d.active !== 1 && (
              <button className="be-button" disabled={!allReady} onClick={all}>
                <Orbit size={16} />
                {pending ? 'Gathering…' : 'Tend together · ' + plan.minutes + ' min'}
              </button>
            )
          )}
          <button className="be-link" onClick={() => m.open('autonomy')}>
            Instinct <ArrowUpRight size={15} />
          </button>
        </div>
      </div>
      <p role="status" className="mt-tell">
        {tending
          ? active.reason + ' · ' + active.credits + ' verified · until ' + expiry(active.until)
          : c.active
            ? 'My hands are already on watch.'
            : reason ||
              (waitsForTurn ? 'Already credited. Wait for the next turn, then tend ' : 'Tend ') +
                w.name +
                ' until ' +
                expiry(until) +
                '.'}{' '}
        {note || m.afterTurn.note}
        {!tending && mine && active.planetId === w.player?.planetId && (
          <>
            {' '}
            Last duty · {active.credits} verified. {active.reason}
          </>
        )}
      </p>
      {!c.active && (
        <p>
          A single duty holds a worker across rooms and quiet hours. Dream waits for it to end. New bookings take
          2 charge and 500 W each.{' '}
          {tending ? 'This duty keeps ' + active.reserve + ' W' : 'Keep ' + plan.reserve + ' W'} beyond pledges.
        </p>
      )}
      <AfterTurnOffer being={being} expiry={expiry} />
      {!c.active && !tending && !after && !d.active && (
        <p>
          Keep this tab awake. Together, up to {plan.workers} {plan.workers === 1 ? 'worker can' : 'workers can'}{' '}
          tend rigs and finish existing frames across{' '}
          {m.identities.length > instinctLimit ? 'my first ' + instinctLimit + ' hands' : 'my hands'}. No fuel
          burns or patrols.
        </p>
      )}
      <div className="mt-links">
        {m.afterTurn.nextLife && !d.active && !c.active && (
          <button className="be-link" onClick={() => m.open('replicate')}>
            Grow another hand <ArrowUpRight size={14} />
          </button>
        )}
        {p?.planetId && (
          <>
            {!w.path?.extractor && p.planetOre > 0 && (
              <button className="be-link" onClick={() => m.direct(p.id, { build: 14 })}>
                Extractor <ArrowUpRight size={14} />
              </button>
            )}
            {!w.path?.refinery && (
              <button className="be-link" onClick={() => m.direct(p.id, { build: 15 })}>
                Refinery <ArrowUpRight size={14} />
              </button>
            )}
            <button
              className="be-link"
              onClick={() => m.direct(p.id, generator ? { unit: generator } : { build: 20 })}
            >
              <WandSparkles size={15} />
              {generator ? 'Inspect generator' : 'Plan generator'}
              <ArrowUpRight size={14} />
            </button>
          </>
        )}
        <button className="be-link" onClick={() => m.open('energy')}>
          Power and supply <ArrowUpRight size={14} />
        </button>
      </div>
    </div>
  )
}
