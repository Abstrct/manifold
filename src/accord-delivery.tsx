import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Download, FileUp, Link2 } from 'lucide-react'
import { dismissParcel, fileContents, followParcels, importParcel, latestParcel, linkFor } from './accord-inbox'
import { visibleMark } from './accord-envelope'
import { previewDuel } from './duel'
import { inspect, type Letter } from './accord-transfer'
import { ShowLight, ReceiveLight } from './accord-light'
import { words } from './accord-light-mark'
import './accord-delivery.css'

export const useParcel = () => useSyncExternalStore(followParcels, latestParcel)
export function Inserted({ letter, discard }: { letter: Letter; discard: () => void }) {
  const title = useRef<HTMLDivElement>(null)
  useEffect(() => {
    title.current?.focus()
  }, [letter.serial])
  return (
    <div className="ac-inserted" ref={title} tabIndex={-1}>
      {letter.light ? (
        <details>
          <summary>{words(letter.text).call} · Ready to read</summary>
          <span>From {letter.peer}</span>
        </details>
      ) : (
        <span>From {letter.peer} · Ready to read</span>
      )}
      <button type="button" className="ac-soft" onClick={discard}>
        Discard mark
      </button>
    </div>
  )
}
export function OpenFile({ busy }: { busy?: boolean } = {}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <ReceiveLight disabled={busy} />
      <button type="button" className="be-link" onClick={() => input.current?.click()}>
        <FileUp size={15} /> Open file
      </button>
      <input
        type="file"
        aria-label="Open a Manifold file"
        ref={input}
        hidden
        accept=".txt,text/plain"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (f) void importParcel(f)
        }}
      />
    </>
  )
}

type Outgoing = { text: string; until: number; available?: () => boolean }
export function GiveMark({ text, until, available }: Outgoing) {
  const [notice, say] = useState('')
  useEffect(() => say(''), [text])
  async function give(file: boolean) {
    try {
      if (!Number.isSafeInteger(until) || Date.now() >= until || document.hidden || available?.() === false)
        throw Error()
      const raw = visibleMark(text)
      const preview = inspect(raw)
      if (preview.until !== until) throw Error()
      if (file) {
        const url = URL.createObjectURL(new Blob([fileContents(raw)], { type: 'text/plain' }))
        try {
          const a = document.createElement('a')
          a.href = url
          a.download = 'manifold-mark.txt'
          a.click()
        } finally {
          window.setTimeout(() => URL.revokeObjectURL(url), 15000)
        }
        say('Offer the file privately. Open it in Accord → Meet.')
      } else {
        await navigator.clipboard.writeText(linkFor(raw))
        say(
          preview.council
            ? 'Link copied. Give it privately to the named hands.'
            : 'Link copied. Give it privately to one friend.',
        )
      }
    } catch {
      say(file ? 'I could not save that mark.' : 'I could not copy this link. Try a file instead.')
    }
  }
  return (
    <div className="ac-deliver">
      <ShowLight text={text} until={until} available={available} />
      <button type="button" className="be-link" onClick={() => void give(false)}>
        <Link2 size={15} /> Copy private link
      </button>
      <button type="button" className="be-link" onClick={() => void give(true)}>
        <Download size={15} /> Save file
      </button>
      <small>Anyone with a copy can read it. Nothing is sent for me.</small>
      {notice && <small role="status">{notice}</small>}
    </div>
  )
}

// Local inspection is intentionally separate from reading a challenge.
// Only the existing, explicit Read invitation action can verify it in play.
export function TakeDuel({
  id,
  fill,
  disabled = false,
}: {
  id: string
  fill: (s: string) => void
  disabled?: boolean
}) {
  const p = useParcel()
  const invitation = useMemo(() => {
    if (!p?.raw.startsWith('Duel·')) return
    try {
      return previewDuel(p.raw)
    } catch {
      return
    }
  }, [p])
  const [, refresh] = useState(0)
  useEffect(() => {
    if (!invitation) return
    const end = window.setTimeout(() => refresh((n) => n + 1), Math.max(1, invitation.until - Date.now() + 5))
    return () => window.clearTimeout(end)
  }, [invitation])
  const current = !!invitation && invitation.until > Date.now()
  return (
    <div className="ac-deliver">
      <OpenFile busy={disabled} />
      {p && (
        <>
          {current && invitation.guest === id ? (
            <>
              <button
                className="be-link"
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (
                    !disabled &&
                    latestParcel() === p &&
                    invitation.until > Date.now() &&
                    invitation.guest === id
                  ) {
                    fill(p.raw)
                    dismissParcel(p)
                  }
                }}
              >
                Insert duel mark
              </button>
              <small>
                {p.light ? words(p.raw).call : 'From ' + invitation.host} · Choose Read invitation to check their
                world.
              </small>
            </>
          ) : (
            <small>
              {current ? (
                'This invitation is for ' + invitation.guest + '.'
              ) : p.raw.startsWith('MANIFOLD.') ? (
                <a href="#accord">Review this mark in Accord</a>
              ) : (
                'I cannot read this invitation. It may have expired.'
              )}
            </small>
          )}
          <button type="button" className="be-link" onClick={() => dismissParcel(p)}>
            Discard mark
          </button>
        </>
      )}
    </div>
  )
}
