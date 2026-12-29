import {
  census,
  comparable,
  count,
  keyFor,
  measure,
  name,
  source,
  watts,
  type Impression,
  type Target,
} from './undertone-pattern'
import { recent } from './undertone-model'

export const strengths = [55, 75, 95] as const
export type Certainty = (typeof strengths)[number]
export type Guess = { target: Target; round: number; at: number; yes: boolean; confidence: Certainty }
export type Result = {
  step: number
  key: string
  who: string
  confidence: Certainty
  expectation: string
  answer: string
  match?: boolean
}
type Question = { ask: string; yes: string; no: string }

const threshold = (t: Extract<Target, { mode: 'wave' }>) => Math.ceil(t.voices.length / 2)
export function question(last: Impression, t: Target): Question {
  const amount = measure(last, t) ?? 0
  switch (t.mode) {
    case 'all':
      return {
        ask: 'Will a voice missing here appear in the next sample?',
        yes: 'A voice enters',
        no: 'No entrance',
      }
    case 'grid':
      return {
        ask: 'Will the next reply show more than ' + watts(amount) + ' drawn?',
        yes: 'More',
        no: 'Same or less',
      }
    case 'voice':
      return { ask: 'Will ' + name(t) + ' appear in the next reading?', yes: 'In view', no: 'Out of view' }
    case 'wave':
      return {
        ask: 'Will at least ' + threshold(t) + ' of these ' + t.voices.length + ' voices still show this start?',
        yes: 'At least half',
        no: 'Fewer',
      }
    case 'task':
      return { ask: 'Will this exact task appear in the next sample?', yes: 'In view', no: 'Out of view' }
  }
}

export function predict(
  last: Impression,
  t: Target,
  yes: boolean,
  confidence: Certainty,
  now: number,
): Guess | undefined {
  const sample = source(last, t)
  if (
    !sample ||
    !recent(sample, now) ||
    sample.at > now ||
    last.id >= 15 ||
    !last.due ||
    now >= last.due ||
    !Number.isSafeInteger(now) ||
    !strengths.includes(confidence) ||
    typeof yes !== 'boolean'
  )
    return
  return { target: t, round: last.id, yes, confidence, at: now }
}

// A prediction closes before the request begins. Never compare across a
// gap or postpone to a later round that happens to match.
export function judge(history: Impression[], guess: Guess): Result {
  const next = history.at(-1),
    before = history.at(-2)
  const t = guess.target
  const base = {
    step: guess.round + 1,
    key: keyFor(t),
    who: name(t),
    confidence: guess.confidence,
    expectation: before ? question(before, t)[guess.yes ? 'yes' : 'no'] : '',
  }
  const missing = { ...base, answer: 'The next reading did not compare. I let that guess go.' }
  if (
    !next ||
    !before ||
    before.id !== guess.round ||
    !predict(before, t, guess.yes, guess.confidence, guess.at) ||
    next.started <= guess.at ||
    !comparable(before, next, t)
  )
    return missing
  const n = measure(next, t)!,
    past = measure(before, t)!
  const outcome = (yes: boolean, answer: string) => ({ ...base, answer, match: yes === guess.yes })
  switch (t.mode) {
    case 'all': {
      const events = census([before, next])
      return outcome(
        events.entered.length > 0,
        events.entered.length
          ? count(events.entered.length, 'voice') + ' appeared outside the previous set.'
          : 'No new voice in this sample.',
      )
    }
    case 'grid':
      return outcome(
        n > past,
        n === past
          ? 'The same draw came back.'
          : watts(Math.abs(n - past)) + (n > past ? ' more' : ' less') + ' in the next reply.',
      )
    case 'wave':
      return outcome(n >= threshold(t), n + ' of ' + t.voices.length + ' still showed the same start.')
    case 'task':
    case 'voice':
      return outcome(!!n, n ? 'Present in the next sample.' : 'Absent in the next sample.')
  }
}

export function calibration(results: Result[]) {
  const heard = results.filter((r) => r.match !== undefined)
  const matches = heard.filter((r) => r.match).length
  const expected = heard.reduce((sum, r) => sum + r.confidence, 0) / 100
  // Mean squared error of binary forecasts. Report exactly the observed
  // session. It says nothing about the player's long-term accuracy.
  const error = heard.reduce((v, r) => v + ((r.match ? 1 : 0) - r.confidence / 100) ** 2, 0)
  return {
    matches,
    expected,
    total: heard.length,
    lost: results.length - heard.length,
    error: heard.length ? Math.round((error * 1000) / heard.length) / 10 : undefined,
  }
}
export type Calibration = ReturnType<typeof calibration>
export function resultLine(c: Calibration) {
  const sentence = c.total
    ? c.matches + ' of ' + c.total + ' matched. I expected ' + c.expected.toFixed(1) + '.'
    : ''
  const missing = c.lost ? c.lost + (c.lost === 1 ? ' guess set aside.' : ' guesses set aside.') : ''
  return [sentence, missing].filter(Boolean).join(' ')
}
