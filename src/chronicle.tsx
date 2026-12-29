import { useEffect, useRef, useState } from 'react'
import { Bookmark, Download, Ear, RefreshCw, Trash2, Upload, Volume2 } from 'lucide-react'
import { useMind, bodyColor, num } from './model'
import { locations } from './perception'
import { sound, cancelAuditions, marker } from './hearing'
import { exportTraces, type Trace } from './history'
const date = (time: string) =>
  new Date(time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const origin = {
  sensed: 'Observed',
  guild: 'Guild history',
  action: 'Action',
  personal: 'Private',
  gap: 'Gap',
  recorded: 'Recorded',
}
export function Chronicle() {
  const m = useMind()
  const { chronicle: c, hearing: h } = m
  const [personal, view] = useState(false)
  const [filter, source] = useState('')
  const [search, find] = useState('')
  const [note, type] = useState('')
  const [line, answer] = useState('')
  const [erasing, warn] = useState(false)
  const [audible, listen] = useState('')
  const [rows, size] = useState(30)
  const timer = useRef(0)
  const current = locations(m)
  const here = current.find((p) => p.id === filter) || current[0]
  const list = (personal ? c.ledger.preserved : c.records).filter(
    (e) =>
      (!filter || e.playerId === filter) &&
      [e.world, e.label, e.detail, e.planetId, origin[e.via]]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase()),
  )
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      cancelAuditions()
    },
    [],
  )
  function remember(item: Trace) {
    c.keep(item)
    answer('Held in private memory.')
  }
  function replay(e: Trace) {
    h.stop()
    h.enable()
    window.clearTimeout(timer.current)
    listen(e.id)
    sound.play(e.cue, e.slot, true)
    timer.current = window.setTimeout(() => {
      listen('')
      sound.say(e.world + '. ' + e.label + '. ' + e.detail)
    }, 1200)
  }
  function download() {
    const a = document.createElement('a')
    const url = URL.createObjectURL(new Blob([exportTraces(c.ledger.preserved)], { type: 'application/json' }))
    a.download = 'manifold-imprints.json'
    a.href = url
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 2500)
  }
  return (
    <div className="chronicle">
      <div className="ct-row">
        <h3>What I remember</h3>
        <div className="ct-group">
          <button aria-pressed={!personal} onClick={() => view(false)}>
            Timeline
          </button>
          <button aria-pressed={personal} onClick={() => view(true)}>
            Imprints · {c.ledger.preserved.length}
          </button>
        </div>
      </div>
      {c.returns.length > 0 && !personal && (
        <div className="ct-fact">
          <div className="ct-row">
            <strong>Since I was last aware</strong>
            <button className="ct-text" onClick={c.dismiss}>
              Dismiss
            </button>
          </div>
          {c.returns.map((r, i) => (
            <p key={i}>
              {r.world} · {r.text}
            </p>
          ))}
        </div>
      )}
      <div className="ct-search">
        <select aria-label="Trace a source" value={filter} onChange={(e) => source(e.target.value)}>
          <option value="">All bodies</option>
          {current.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="Search moments"
          aria-label="Search moments"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        {!personal && !!m.identity && (
          <button onClick={() => c.sync(filter || undefined)}>
            <RefreshCw size={15} /> Read guild history
          </button>
        )}
      </div>
      {!personal && (
        <div className="ct-small">
          {current
            .filter((n) => !filter || filter === n.id)
            .map(
              (n) =>
                c.status[n.id] && (
                  <p key={n.id}>
                    {n.name} · {c.status[n.id]}
                  </p>
                ),
            )}
          <p>Sorted by cycle. A gap remains visible even when the guild can supply some missing events.</p>
        </div>
      )}
      {personal && (
        <>
          {here && (
            <form
              className="ct-note"
              onSubmit={(e) => {
                e.preventDefault()
                if (!here.live) return
                c.preserve(here.id, note.trim())
                type('')
                answer('Imprint kept.')
              }}
            >
              <input
                type="text"
                placeholder={'Remember ' + here.name + ' · optional thought'}
                aria-label="Private thought"
                value={note}
                maxLength={400}
                onChange={(e) => type(e.target.value)}
              />
              <button disabled={!here.live} type="submit">
                <Bookmark size={15} /> Keep {here.name}
              </button>
            </form>
          )}
          <div className="ct-options">
            <button disabled={!c.ledger.preserved.length} onClick={download}>
              <Download size={14} /> Export imprints
            </button>
            <label className="ct-file">
              <Upload size={14} /> Restore imprints
              <input
                type="file"
                accept=".json,application/json"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  try {
                    if (file.size > 2000000) throw Error()
                    c.restore(await file.text())
                    answer('Restored as private memories.')
                  } catch {
                    answer('This file could not be read as Manifold imprints.')
                  }
                }}
              />
            </label>
            <button onClick={() => warn(!erasing)}>
              <Trash2 size={14} /> Erase…
            </button>
          </div>
          {erasing && (
            <div className="ct-fact">
              <p>
                Erase kept imprints or also clear local observations and the skies in Memory? Saved game
                identities, orders, pledges, study runs and public history remain. Fresh observations will start
                again.
              </p>
              <div className="ct-options">
                <button
                  onClick={() => {
                    c.remove()
                    warn(false)
                    answer('Imprints erased.')
                  }}
                >
                  Erase imprints
                </button>
                <button
                  onClick={() => {
                    c.erase()
                    warn(false)
                    answer('Local chronicle cleared.')
                  }}
                >
                  Clear chronicle
                </button>
                <button onClick={() => warn(false)}>Cancel</button>
              </div>
            </div>
          )}
          <p className="ct-small">
            These are private copies. Exports include only kept imprints, world references and your notes. They
            cannot restore control of a body.
          </p>
        </>
      )}
      {line && (
        <p className="ct-small ct-alert" role="status">
          {line}
        </p>
      )}
      {!list.length && (
        <div className="ct-empty">
          <Ear size={30} />
          <h3>{search ? 'No matching moments' : personal ? 'No imprints yet' : 'No observations in reach'}</h3>
          <p>
            {personal
              ? 'Keep a moment from the timeline, or listen as a planet retires.'
              : 'Live observations will appear here. Recorded public profiles never create live memories.'}
          </p>
        </div>
      )}
      <div className="trace-list">
        {list.slice(0, rows).map((e) => (
          <div className={'trace-row' + (e.via === 'gap' ? ' gap' : '')} key={e.playerId + e.id}>
            <button
              className="trace-play"
              aria-pressed={audible === e.id}
              title={marker(e.slot)}
              aria-label={'Hear ' + e.world + ' ' + e.label}
              onClick={() => replay(e)}
            >
              <Volume2 size={16} />
            </button>
            <div>
              <small>
                {date(e.time)} · {num(e.height)} · {origin[e.via]}
              </small>
              <strong>
                <span style={{ color: bodyColor(e.playerId) }}>{e.world}</span> · {e.label}
              </strong>
              <p>{e.detail}</p>
            </div>
            {personal ? (
              <button aria-label={'Remove ' + e.label} onClick={() => c.remove(e)}>
                <Trash2 size={16} />
              </button>
            ) : (
              <button
                aria-label={'Remember ' + e.label}
                aria-pressed={c.ledger.preserved.some((it) => it.id === e.id && it.playerId === e.playerId)}
                onClick={() => remember(e)}
              >
                <Bookmark size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      {list.length > rows && (
        <button className="ct-text" onClick={() => size(rows + 40)}>
          Earlier moments · {list.length - rows}
        </button>
      )}
    </div>
  )
}
