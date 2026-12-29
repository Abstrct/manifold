import { useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw, Shield } from 'lucide-react'
import type { Being } from './being'
import type { Forecast } from './raid-log'
import type { RaidTarget } from './strategy'
import { read } from './model'
import { player } from './predation-history'
import type { Breath } from './predation-echo'
import { Listen } from './predation-pack-view'
import {
  after,
  sameView,
  smallest,
  test,
  witnesses,
  type Line,
  type Reading,
  type Sample,
  type Suppose,
} from './predation-study-holds'
import './predation-study.css'

const stamp = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
const name = (s: string | undefined, fallback: string) =>
  s?.trim() && !/^(?:\d+-)?\d+$/.test(s.trim()) ? s : fallback
const world = (t: RaidTarget) => name(t.name, 'World ' + t.planetId.slice(2))
const why = (x: Reading) => x.reason.replace(/\.$/, '')
const held = (s: Line): Reading => ({ state: 'held', reason: s.t.blocked! })
function protection(b: Being, t: RaidTarget) {
  const { m } = b
  const known = read<unknown>('bodyBearings', null)
  const memories = m.protection?.()
  if (!Array.isArray(known) || !known.every(player) || !memories) return 'I cannot verify my protections.'
  if (
    known.includes(t.ownerId) ||
    m.identities.some((i) => i.playerId === t.ownerId || i.planetId === t.planetId || i.guildId === t.guildId) ||
    memories.some(
      (e) =>
        (e.id.startsWith('born.') || e.label === 'World · Ally') &&
        (e.playerId === t.ownerId || e.planetId === t.planetId),
    )
  )
    return 'I protect this world now.'
  if (m.campaign.records.some((f) => f.disposition === 'unknown' && f.destination === t.planetId))
    return 'A return is unresolved.'
}

function Branch({ line, value }: { line: Line; value: Reading }) {
  return (
    <div className="ph-line" data-result={value.state} data-veto={!!value.bare} role="row">
      <div role="rowheader">
        <b>{line.name}</b>
        <small>
          Risk ≤ {line.f.policy.risk} · {line.f.policy.minOre} ore floor
        </small>
      </div>
      <span role="cell">{why(held(line))}</span>
      <svg aria-hidden="true" viewBox="0 0 75 36" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M2 18h12c19 0 23-11 34-11h17M14 18c19 0 23 11 34 11h17" stroke="var(--pr-stop)" />
        <path d="M14 18c19 0 23 11 34 11h17" />
        <circle cx="5" cy="18" r="3" fill="currentColor" />
        <path d="M63 3l8 8m0-8l-8 8" stroke="var(--pr-stop)" />
        {value.state === 'ask' ? (
          <circle cx="67" cy="29" r="4" />
        ) : value.state === 'hidden' ? (
          <path d="M67 24l5 5-5 5-5-5z" />
        ) : (
          <path d="M63 25l8 8m0-8l-8 8" />
        )}
      </svg>
      <div role="cell">
        <b>{why(value)}</b>
        {value.state === 'hidden' ? (
          <small>
            Even bare · {value.risk} risk{value.bare ? ' · ' + value.bare : ''}
          </small>
        ) : (
          !line.t.partialSurface && value.risk !== undefined && <small>{value.risk} risk</small>
        )}
      </div>
    </div>
  )
}
function hear(rows: Line[], values: Reading[], prefix: string): Breath {
  const reasons = values.map((r) => (r.bare ? 'Even bare. ' + r.bare.replace(/\.$/, '') : why(r)))
  const words =
    new Set(reasons).size === 1 ? reasons[0] : rows.map((r, i) => r.name + '. ' + reasons[i]).join('. ')
  const obstacle =
    values[0].state === 'hidden' && !values[0].bare ? '. Even bare, ' + values[0].risk + ' risk' : ''
  return {
    text: prefix + '. ' + words + obstacle + '.',
    pulses: rows.map((row, i) => ({
      slot: row.slot,
      kind:
        values[i].state === 'ask' ? 'bearing' : values[i].state === 'hidden' && !values[i].bare ? 'steady' : 'no',
    })),
  }
}
function changes(t: RaidTarget, move: Suppose, floor: number) {
  if (move.lost) return 'Contact fades'
  const questions = [
    move.guard && (t.guarded ? 'Guard leaves' : t.away ? 'Guard returns' : 'Guard wakes'),
    move.visitor && (t.occupied ? 'Visitor leaves' : 'Visitor arrives'),
    move.stores && (move.stores === 'empty' ? 'Empty stores' : floor + ' ore'),
    move.risk !== undefined && 'Risk limit ' + move.risk,
  ].filter(Boolean)
  return questions.length ? questions.join('. ') : 'My protections now'
}
function retell(t: RaidTarget, next: RaidTarget) {
  const age = Math.round((next.observedAt! - t.observedAt!) / 1000)
  return (
    (age < 1 ? 'Moments' : age < 60 ? age + ' s' : Math.round(age / 60) + ' min') +
    ' later · ' +
    (next.guarded ? 'Guard present' : 'No active guard') +
    ' · ' +
    next.ore +
    ' ore · ' +
    (next.blocked?.replace(/\.$/, '') || 'A candidate for another look') +
    '. The time between is unknown.'
  )
}
function result(values: Reading[]) {
  const ask = values.filter((v) => v.state === 'ask').length
  const blind = values.filter((v) => v.state === 'hidden' && !v.bare).length
  const count = (n: number) => (n === 1 ? 'One hand' : n + ' hands')
  if (ask) return count(ask) + ' would look again. Only a fresh reading can tell me more.'
  if (blind)
    return (
      (blind === 1 ? 'One hand needs' : blind + ' hands need') +
      ' a surface reading.' +
      (blind < values.length ? ' The rest would hold even without a cannon.' : '')
    )
  if (values[0].state === 'lost') return 'Without contact, no hand has a line.'
  return 'I still have a reason to stay. Try a different combination.'
}

function Exercise({ b, focus, lines }: { b: Being; focus: Sample; lines: Line[] }) {
  const { m } = b
  const { f, t } = focus
  const [move, change] = useState<Suppose>({})
  const [hint, explain] = useState(false)
  const [reveal, show] = useState(false)
  const [page, setPage] = useState(0)
  const seal = protection(b, t)
  const pages = Math.ceil(lines.length / 3)
  const first = Math.min(pages - 1, page) * 3
  const rows = lines.slice(first, first + 3)
  const all = lines.map((row) => test(row, move, f.policy.minOre, seal))
  const readings = all.slice(first, first + 3)
  const later = after(m.campaign.records, focus, Date.now())
  const best = smallest(focus, seal)
  const edited = !!(move.guard || move.visitor || move.stores || move.lost || move.risk != null)
  const set = (patch: Suppose) => {
    change({ ...move, ...patch })
    explain(false)
  }
  const undo = () => {
    change({})
    explain(false)
  }
  const changed = JSON.stringify([rows.map((r) => r.f.id), move, seal, reveal, later?.observedAt])
  const notes = [hear(rows, rows.map(held), world(t) + ' as seen')]
  if (edited || seal) notes.push(hear(rows, readings, 'Suppose. ' + changes(t, move, f.policy.minOre)))
  if (reveal && later)
    notes.push({
      text: 'My next sighting. ' + retell(t, later),
      pulses: [{ slot: lines[0].slot, kind: later.blocked ? 'no' : 'bearing' }],
    })
  const message = !best
    ? 'None of these changes gets past the remaining hold.'
    : best.count === 0
      ? 'I was missing a surface reading.'
      : (best.count === 1 ? 'One change' : 'The shortest line takes ' + best.count + ' changes') +
        ' for ' +
        lines[0].name +
        '. ' +
        (best.reading.state === 'hidden' ? 'I still need to see the surface.' : 'I would look again.')
  return (
    <>
      <div className="ph-main">
        <div>
          <div className="ph-heading">
            <span className="be-brow">As seen · cycle {f.height.toLocaleString()}</span>
            <small>{lines.length === 1 ? 'One hand' : lines.length + ' hands'} saw no opening</small>
          </div>
          <h3>
            {world(t)} · {t.ore.toLocaleString()} ore
          </h3>
          <small>
            {t.shield} shield ·{' '}
            {t.guarded ? 'Command Ship on station' : t.away ? 'Fleet away' : 'Command Ship offline'} ·{' '}
            {t.partialSurface
              ? 'Surface unseen'
              : t.cannons + (t.cannons === 1 ? ' active cannon' : ' active cannons')}{' '}
            · {t.occupied ? 'Visitor present' : 'No visitor'}
          </small>
          <div className="ph-lines" role="table" aria-label="Reasons to hold">
            <div className="ph-line ph-labels" role="row">
              <span role="columnheader">Hand</span>
              <span role="columnheader">As seen</span>
              <span role="columnheader">In rehearsal</span>
            </div>
            {rows.map((line, i) => (
              <Branch key={line.f.id} line={line} value={readings[i]} />
            ))}
          </div>
          {pages > 1 && (
            <div className="ph-heading">
              <button className="be-link" disabled={first === 0} onClick={() => setPage(first / 3 - 1)}>
                <ChevronLeft size={16} /> Previous hands
              </button>
              <small>
                {first + 1}–{first + rows.length} of {lines.length}
              </small>
              <button
                className="be-link"
                disabled={first + rows.length === lines.length}
                onClick={() => setPage(first / 3 + 1)}
              >
                Next hands <ChevronRight size={16} />
              </button>
            </div>
          )}
          <Listen
            m={m}
            name={reveal && later ? 'the sequence' : notes.length === 1 ? 'the hold' : 'both answers'}
            phrases={notes}
            changed={changed}
          />
          {t.partialSurface && (
            <small className="ph-note">
              The guard hid the surface. Even if the whole fleet left, I would need another look. “Bare” assumes
              no active cannon.
            </small>
          )}
        </div>
        <div className="ph-moves">
          <span className="be-brow">What would have mattered?</span>
          <div className="ph-keys">
            <button aria-pressed={!!move.guard} onClick={() => set({ guard: !move.guard })}>
              {t.guarded ? 'Guard leaves' : t.away ? 'Guard returns' : 'Guard wakes'}
            </button>
            <button aria-pressed={!!move.visitor} onClick={() => set({ visitor: !move.visitor })}>
              {t.occupied ? 'Visitor leaves' : 'Visitor arrives'}
            </button>
            <button aria-pressed={!!move.lost} onClick={() => set({ lost: !move.lost })}>
              Contact fades
            </button>
          </div>
          <label>
            Stores at {world(t)}
            <select
              aria-label="Imagined stores"
              value={move.stores ?? 'seen'}
              onChange={(e) =>
                set({
                  stores: e.target.value === 'floor' ? 'floor' : e.target.value === 'empty' ? 'empty' : undefined,
                })
              }
            >
              <option value="seen">{t.ore} ore as seen</option>
              <option value="empty">Empty stores</option>
              <option value="floor">At my floor · {f.policy.minOre} ore</option>
            </select>
          </label>
          <label>
            Risk ceiling · {move.risk == null ? 'each hand’s own' : move.risk + ' for every hand'}
            <input
              aria-label="Imagined risk ceiling"
              type="range"
              min={0}
              max={100}
              value={move.risk ?? f.policy.risk}
              onChange={(e) => set({ risk: Number(e.target.value) })}
            />
          </label>
          <div className="ph-heading">
            <button
              className="be-button"
              onClick={() => {
                change(best?.move ?? {})
                explain(true)
                setPage(0)
              }}
            >
              <Shield size={15} /> Smallest change
            </button>
            <button className="be-link" disabled={!edited && !hint} onClick={undo}>
              <RotateCcw size={15} /> Reset
            </button>
          </div>
          <small aria-live="polite">
            {hint ? message : edited ? result(all) : 'Can one change make me look again?'}
          </small>
          <small>Rehearsal only. My orders stay the same.</small>
        </div>
      </div>
      {later && (
        <div className="ph-later">
          <span className="be-brow">My next sighting</span>
          {reveal ? (
            <small role="status">{retell(t, later)}</small>
          ) : (
            <small>Did the guard move? Were the stores still there?</small>
          )}
          <button className="be-link" aria-expanded={reveal} onClick={() => show(!reveal)}>
            {reveal ? 'Hide the reading' : 'Reveal the next reading'} <ChevronRight size={15} />
          </button>
        </div>
      )}
    </>
  )
}

type Props = { b: Being; closed: Forecast[]; remembered?: RaidTarget }
export default function HoldStudy({ b, closed, remembered }: Props) {
  const start = closed.find((f) => remembered && f.options.some((q) => sameView(q, remembered))) ?? closed[0]
  const [which, pick] = useState(start.id)
  const [chosen, choose] = useState(remembered?.planetId)
  const f = closed.find((s) => s.id === which) ?? closed[0]
  const t = f.options.find((s) => s.planetId === chosen) ?? f.options[0]
  const roster = b.hands
    .filter((h) => b.m.identities.some((i) => i.playerId === h.id))
    .map((h) => ({
      id: h.id,
      slot: h.slot,
      name: name(h.body?.name, name(h.name, 'Hand ' + (h.slot + 1))),
    }))
  const focus = { f, t }
  const lines = witnesses(b.m.campaign.records, roster, focus, Date.now())
  if (!lines.length) return null
  return (
    <section className="ph" aria-label="Why I stayed">
      <div className="ph-choice">
        <label>
          Held sweep
          <select
            value={f.id}
            aria-label="Held sweep"
            onChange={(e) => {
              pick(e.target.value)
              choose(undefined)
            }}
          >
            {closed.map((s) => (
              <option key={s.id} value={s.id}>
                {stamp(s.time)} · {s.options.length} {s.options.length === 1 ? 'world' : 'worlds'}
              </option>
            ))}
          </select>
        </label>
        <label>
          World in memory
          <select value={t.planetId} aria-label="World in memory" onChange={(e) => choose(e.target.value)}>
            {f.options.map((q) => (
              <option key={q.planetId} value={q.planetId}>
                {world(q)} · {q.blocked}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Exercise key={f.id + '/' + t.planetId} b={b} focus={focus} lines={lines} />
    </section>
  )
}
