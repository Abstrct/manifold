import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Orbit, Waves } from 'lucide-react'
import type { Mind } from './model'
import { guildName, span, type Listen, type Queue, type Voice } from './undertone-model'
import { compare, fresh, impression, lifetime, restore, scope, storageKey, visible } from './undertone-kin-model'
import { readBook, revise } from './undertone-kin-store'
import KinEcho, { date } from './undertone-kin-echo'
import './undertone-kin.css'

type Source = {
  m: Mind
  rule?: Listen & { cancel: AbortController }
  group?: Queue
  family: ReadonlySet<string>
  muted: ReadonlySet<string>
  audible: boolean
  onPlaying: (value: boolean) => void
}
type Props = Source & { voice: Voice; owner: string }
const plural = (n: number) => (n === 1 ? '1 voice' : n + ' voices')

export default function GuildMemory({ voice, ...props }: Source & { voice?: Voice }) {
  const owner = scope(props.m, voice)
  return voice && owner ? <Memory key={owner} owner={owner} voice={voice} {...props} /> : null
}

function Memory({ m, owner, voice, rule, group, family, muted, audible, onPlaying }: Props) {
  const [raw, load] = useState(() => readBook(owner))
  const [open, show] = useState(false)
  const [at, choose] = useState(0)
  const [notice, say] = useState('')
  const [saving, busy] = useState(false)
  const section = useId()
  const now = Date.now()
  const active =
    !!rule &&
    rule.guild === voice.guild &&
    rule.hand === voice.id &&
    !rule.cancel.signal.aborted &&
    rule.at <= now &&
    now - rule.at < span
  const ready = active && group && fresh(rule, voice, group, now)
  const exclusions = family.size + muted.size <= 4096 ? [...family, ...muted].join('/') : undefined
  const hidden = useMemo(() => (exclusions && new Set(exclusions.split('/'))) || undefined, [exclusions])
  const book = useMemo(() => {
    const saved = raw && restore(raw, owner, Date.now())
    return saved && hidden ? visible(saved, hidden) : undefined
  }, [raw, owner, hidden])
  const saved = (book?.pages ?? []).filter((p) => now - p.at < lifetime)
  const current = useMemo(
    () => (ready && book && hidden ? impression(book, group, rule.at, hidden) : undefined),
    [book, group, hidden, rule, ready],
  )
  const last = saved.at(-1)
  const previous = active ? saved.filter((p) => p.at < rule.at) : []
  const then = previous.find((p) => p.at === at) ?? previous.at(-1)
  const latest = previous.at(-1)
  const pairs = useMemo(() => {
    if (!then || !current || !latest || current.height <= latest.height) return
    if (last && last.watch !== current.watch && last.at >= current.watch) return
    return compare(then, current)
  }, [then, current, latest, last])
  const again = pairs?.filter((p) => p.band === 'again').length
  const count =
    ready && hidden ? new Set(group.jobs.filter((j) => !hidden.has(j.player)).map((j) => j.player)).size : 0
  const stored = raw !== null && raw !== undefined
  const kept = active && last?.watch === rule.at
  const issue =
    raw === undefined
      ? 'This browser can’t keep guild memory.'
      : !hidden
        ? 'I can’t separate my hands and muted voices safely.'
        : stored && !book
          ? 'This memory is unreadable. I can forget it to start again.'
          : ''
  const save = ready && !issue && !kept && (last ? last.height < group.height && last.at < rule.at : !!count)
  const live = useRef(false)
  useLayoutEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  const frame = useRef({ open, rule, group, raw })
  useLayoutEffect(() => {
    frame.current = { open, rule, group, raw }
  })
  useEffect(() => {
    const refresh = (e: StorageEvent) => {
      if (e.key && e.key !== storageKey(owner)) return
      load(readBook(owner))
      choose(0)
      say('My memory changed in another window.')
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [owner])
  useEffect(() => {
    say('')
    choose(0)
  }, [rule])
  async function change(forget: boolean) {
    if (saving || (!forget && !save) || !open) return
    busy(true)
    const current = () => {
      const f = frame.current
      return (
        live.current &&
        f.open &&
        f.raw === raw &&
        (forget || (f.rule === rule && f.group === group && !rule?.cancel.signal.aborted))
      )
    }
    const message = await revise(
      owner,
      raw,
      current,
      forget ? undefined : { rule: rule!, voice, group: group!, hidden: hidden! },
    )
    if (!live.current) return
    load(readBook(owner))
    say(message)
    busy(false)
    if (forget) choose(0)
  }
  if (!active && !stored && !notice) return null
  const hint = !active
    ? last
      ? 'Last kept ' + date(last.at)
      : 'Local memory'
    : again !== undefined
      ? again
        ? again + ' familiar'
        : 'No voices in common'
      : kept
        ? 'Reading kept'
        : last
          ? 'Compare visits'
          : 'A rhythm to keep'
  const note =
    issue ||
    (!active
      ? 'Begin a watch through ' + voice.name + ' to compare another reading.'
      : !ready
        ? 'I need a fresh guild page. Power alone can’t identify a familiar hand.'
        : kept && !then
          ? 'I kept one page. A later watch can answer it.'
          : !last && !count
            ? 'No other voices in view. I’ll wait for one to remember.'
            : last && !pairs
              ? 'I need a later watch and a newer reading to compare.'
              : !last
                ? 'I can keep ' +
                  plural(count) +
                  ' from ' +
                  date(group.at) +
                  '. Come back through ' +
                  voice.name +
                  ' to find a familiar rhythm.'
                : '')
  return (
    <section className="uk-memory" aria-label="Guild memory">
      <button
        className="uk-fold"
        onClick={() => show(!open)}
        aria-expanded={open}
        aria-controls={section}
        type="button"
      >
        <Waves size={17} /> Guild memory <span>{hint}</span>
        <ChevronDown size={15} />
      </button>
      <div id={section} hidden={!open}>
        {open && (
          <div className="uk-chamber">
            <div className="uk-title">
              <span>
                {voice.name} · {guildName(voice.guild)}
              </span>
              {current && then && pairs && (
                <div className="uk-dates">
                  <label>
                    Then
                    {previous.length > 1 ? (
                      <select
                        aria-label="Earlier reading"
                        value={then.at}
                        onChange={(e) => choose(Number(e.target.value))}
                      >
                        {previous.map((p) => (
                          <option key={p.at} value={p.at}>
                            {date(p.at)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <time>{date(then.at)}</time>
                    )}
                  </label>
                  <label>
                    Now <time>{date(current.at)}</time>
                  </label>
                </div>
              )}
            </div>
            {note && <p className="uk-intro">{note}</p>}
            {current && then && pairs && active && (
              <KinEcho
                key={then.at}
                {...{
                  m,
                  then,
                  now: current,
                  pairs,
                  audible,
                  onPlaying,
                  until: Math.min(rule.at + span, current.at + 50000),
                }}
              />
            )}
            <div className="uk-end">
              <small>
                Only on this device, through this hand. Keep up to three pages of local aliases, work counts and
                times. I compare the last 14 days.
              </small>
              <div>
                {(save || kept) && (
                  <button
                    className="be-button"
                    type="button"
                    disabled={saving || kept}
                    onClick={() => change(false)}
                  >
                    <Orbit size={16} /> {kept ? 'Kept this watch' : 'Keep this reading'}
                  </button>
                )}
                {stored && (
                  <button className="be-link" type="button" disabled={saving} onClick={() => change(true)}>
                    Forget these visits
                  </button>
                )}
              </div>
            </div>
            <p role="status">{notice}</p>
          </div>
        )}
      </div>
    </section>
  )
}
