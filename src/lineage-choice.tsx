import { useState } from 'react'
import { useMind } from './model'
import { entrust, maxim, recall, type Question } from './lineage'
import './lineage-choice.css'

// Captures exactly the parent and conviction visible at the moment of birth.
// A retry can show the same choice without writing it to the guest record.
export function useInheritance() {
  const m = useMind()
  const [value, choose] = useState<Question | null>(null)
  const family = m.identities.map((o) => o.playerId)
  const available = family.length > 0 && !m.preview
  const onBirth =
    available && value && family.includes(value.parent)
      ? (child: string) => {
          const saved = entrust(value, child, family)
          m.notify(
            saved ? 'A private question waits in Lineage.' : 'My child is awake. I could not keep the question.',
          )
        }
      : undefined
  return {
    onBirth,
    choice: (disabled = false) =>
      available ? <Inheritance value={value} choose={choose} disabled={disabled} /> : null,
  }
}

function Inheritance({
  value,
  choose,
  disabled,
}: {
  value: Question | null
  choose: (choice: Question | null) => void
  disabled: boolean
}) {
  const m = useMind()
  const family = m.identities.map((o) => o.playerId)
  const [selected, select] = useState(value?.parent ?? m.identity?.playerId)
  const parent = selected && family.includes(selected) ? selected : family[0]
  if (!parent || m.preview) return null
  const carried = recall(parent, family)?.answers[0]
  return (
    <div className="ln-choice">
      {family.length > 1 && (
        <label>
          Inherit from
          <select
            value={parent}
            disabled={disabled}
            onChange={(event) => {
              const id = event.target.value
              select(id)
              if (value) choose({ ...value, parent: id })
            }}
          >
            {family.map((id) => (
              <option key={id} value={id}>
                {m.bodies.find((b) => b.id === id)?.name || id}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Inherit a question
        <select
          value={value?.parent === parent ? value.inherited : ''}
          disabled={disabled}
          onChange={(event) => {
            const inherited = event.target.value
            choose(inherited === 'mine' || inherited === 'refine' ? { parent, inherited } : null)
          }}
        >
          <option value="">No question</option>
          {(['refine', 'mine'] as const).map((k) => (
            <option key={k} value={k}>
              {maxim[k]}?{carried === k ? ' · inherited answer' : ''}
            </option>
          ))}
        </select>
      </label>
      {value && (
        <small>
          My child tries the opposite in Lineage. Only this device remembers. My orders stay the same.
        </small>
      )}
    </div>
  )
}
