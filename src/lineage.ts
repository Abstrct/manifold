// A private thought experiment. Its only inputs are two priorities and the
// ordinal of an imagined night. No plan, actor, target or order lives here.
export type Instinct = 'refine' | 'mine'
export const maxim = { refine: 'Keep the furnace lit', mine: 'Take the ore first' }
export const opposite = (value: Instinct): Instinct => (value === 'refine' ? 'mine' : 'refine')

// The replay clock counts pulses of attention, not production time. One
// pulse can advance one rig. One loose ore is already beside the furnace.
// Each rig can finish once before dark. Both schedules keep the same limits.
export const nights = [
  { pulses: 3, refine: 4, mine: 2 },
  { pulses: 4, refine: 2, mine: 5 },
  { pulses: 5, refine: 3, mine: 3 },
] as const

export function rehearse(age: number, first: Instinct) {
  const night = nights[age]
  const second = opposite(first)
  const moves = Array.from({ length: night.pulses }, (_, i) => (i < night[first] ? first : second))
  const completed = night[first] <= night.pulses
  return { moves, completed, needed: night[first], remaining: Math.max(0, night[first] - night.pulses) }
}

export interface Question {
  parent: string
  inherited: Instinct
}

export interface Branch extends Question {
  child: string
  // Only the first answer belongs to the named child. Later generations
  // are imagined descendants. Neither can be applied to standing orders.
  answers: Instinct[]
  source: Instinct | null
}
export function dream(inherited: Instinct = 'refine'): Branch {
  return { parent: 'origin', child: 'echo', inherited, source: null, answers: [] }
}

export function trace(branch: Branch) {
  return nights.map((night, age) => {
    const inherited = branch.answers[age - 1] ?? branch.inherited
    const doubt = opposite(inherited)
    const kept = branch.answers[age] as Instinct | undefined
    const elder = rehearse(age, inherited)
    const younger = rehearse(age, doubt)
    const changed = kept === doubt
    const advantage = Number(younger.completed) - Number(elder.completed)
    return { age, night, inherited, doubt, kept, elder, younger, changed, advantage }
  })
}

// Rewriting the past releases only its hypothetical descendants. Real
// children already born retain the premise they received at birth.
export function answer(branch: Branch, age: number, keep: Instinct): Branch {
  if (!Number.isInteger(age) || age < 0 || age >= nights.length || age > branch.answers.length || !belief(keep))
    return branch
  if (branch.answers[age] === keep) return branch
  return { ...branch, answers: [...branch.answers.slice(0, age), keep] }
}

const id = (value: unknown): value is string => typeof value === 'string' && /^1-[1-9]\d{0,19}$/.test(value)
const belief = (value: unknown): value is Instinct => value === 'mine' || value === 'refine'
const valid = (b: Branch, child: string, family: readonly string[]) =>
  b &&
  Object.keys(b).sort().join() === 'answers,child,inherited,parent,source' &&
  b.child === child &&
  (child === 'echo'
    ? b.parent === 'origin' && b.source === null
    : id(child) && id(b.parent) && child !== b.parent && family.includes(child) && family.includes(b.parent)) &&
  belief(b.inherited) &&
  (b.source === null || belief(b.source)) &&
  Array.isArray(b.answers) &&
  b.answers.length <= nights.length &&
  b.answers.every(belief)

const key = (child: string) => 'echo.lineage.v1.' + child

export function recall(child: string, family: readonly string[] = []): Branch | null {
  try {
    if (child !== 'echo' && (!id(child) || !family.includes(child))) return null
    const raw = localStorage.getItem(key(child))
    if (!raw || raw.length > 512) return null
    const b = JSON.parse(raw)
    return valid(b, child, family) ? b : null
  } catch {
    return null
  }
}

export function remember(branch: Branch, family: readonly string[] = []) {
  try {
    if (!valid(branch, branch.child, family)) return false
    localStorage.setItem(key(branch.child), JSON.stringify(branch))
    return true
  } catch {
    return false
  }
}

export function forget(child: string, family: readonly string[]) {
  try {
    if (!recall(child, family)) return false
    localStorage.removeItem(key(child))
    return true
  } catch {
    return false
  }
}

// Called only on a successful new birth. Never reuse a previous child's
// record or let a local memory failure cause a repeat of the awakening.
export function entrust(choice: Question, child: string, before: readonly string[]) {
  try {
    if (
      !id(child) ||
      before.includes(child) ||
      !before.includes(choice.parent) ||
      localStorage.getItem(key(child)) !== null
    )
      return false
    const prior = recall(choice.parent, before)
    const source = prior?.answers[0] === choice.inherited ? prior.inherited : null
    return remember({ parent: choice.parent, inherited: choice.inherited, child, answers: [], source }, [
      ...before,
      child,
    ])
  } catch {
    return false
  }
}

// Do not silently attribute a revised answer to an earlier birth. A missing,
// altered, cyclic or unlinked memory ends the trace.
export function ancestry(current: Branch, all: Branch[]): Branch[] {
  const seen = new Set([current.child])
  const chain: Branch[] = []
  let next = current
  while (next.source !== null && !seen.has(next.parent)) {
    const parent = all.find((item) => item.child === next.parent)
    if (!parent || parent.inherited !== next.source || parent.answers[0] !== next.inherited) break
    seen.add(parent.child)
    chain.unshift(parent)
    next = parent
  }
  return chain
}
