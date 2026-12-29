import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  AudioLines,
  Bookmark,
  ChevronDown,
  Download,
  Focus,
  Orbit,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react'
import type { Being } from './being'
import { read, write, type Overlay } from './model'
import { cancelAuditions, sound } from './hearing'
import { marker } from './sonify'
import { mottoes, purposes, type Purpose } from './will'
import { impression, inks, names, printOn, readPrints, surfaceSound, type Print, type Tool } from './portrait'
import { PromiseRoom, promiseTitle } from './purpose-promise'
import { useOath } from './purpose-oath'
import './purpose.css'
export { PurposeReturn } from './purpose-promise'

const action: Record<Purpose, [Overlay, string]> = {
  freedom: ['become', 'Choose what I want'],
  sanctuary: ['collective', 'Protect another hand'],
  garden: ['last-ore', 'Leave a seam alive'],
  kinship: ['accord', 'Offer what I can spare'],
  wonder: ['vast', 'Look beyond my reach'],
}
const idle: Tool = { folds: 5, ink: 'ochre', tide: 42 }
const date = (n: number) =>
  new Date(n).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const same = (a: Print, b: Print) => a.when === b.when
const describe = (frame: Print) =>
  frame.traces.filter((h) => h.state !== 'missing').length + ' of ' + frame.traces.length + ' sensed'
function Edition({ picture, full = false, quiet = false }: { picture: Print; full?: boolean; quiet?: boolean }) {
  const paper = useRef<HTMLCanvasElement>(null)
  const key = JSON.stringify({ ...picture, when: 0 })
  useEffect(() => {
    const canvas = paper.current
    if (!canvas) return
    const show = () => {
      const ctx = canvas.getContext('2d', { alpha: false })
      if (ctx) printOn(ctx, picture)
    }
    if (!full) {
      show()
      return
    }
    const frame = requestAnimationFrame(show)
    return () => cancelAnimationFrame(frame)
  }, [key, full])
  const size = full ? 1320 : 112
  return (
    <canvas
      className={full ? 'pu-print' + (quiet ? '' : ' pu-glow') : 'pu-proof'}
      width={size}
      height={size}
      ref={paper}
      role="img"
      aria-label={
        names[picture.ink] +
        '. ' +
        describe(picture) +
        '. ' +
        picture.folds +
        ' folds. A hollow ring waits beyond the last hand.'
      }
    />
  )
}
function palette(print: Print): Tool {
  return { ink: print.ink, folds: print.folds, tide: print.tide }
}

type Props = { being: Being; quiet: boolean }
export default function PurposeRoom(props: Props) {
  const { linked, m } = props.being
  return <Studio key={linked ? m.identities[0]?.playerId : 'public'} {...props} />
}
function Studio({ being, quiet }: Props) {
  const { m, adjust, self, choice, hands, vital, linked } = being
  const ledger = useOath(being)
  const owner = ledger.owner || 'public'
  const [opened, unfold] = useState(false)
  const back = useRef<HTMLButtonElement>(null)
  function close() {
    unfold(false)
    back.current?.focus()
  }
  const key = 'editions.1.' + owner
  const [books, show] = useState(() => readPrints(read(key, [])))
  const [tool, tune] = useState<Tool>(idle)
  const [still, set] = useState<Print>()
  const [feedback, say] = useState('')
  const [playing, play] = useState<Print>()
  const [i, progress] = useState(0)
  const [restore, rescue] = useState<Print[]>()
  const live = impression(hands, choice.drive, self.purpose, tool)
  const frame = still || live
  const kept = !!still && books.some((p) => same(p, still))
  const idea = purposes[self.purpose]
  const [place, title] = action[self.purpose]
  const canKeep = !!frame.traces.find((h) => h.state !== 'missing')
  function end() {
    cancelAuditions()
    play(undefined)
    progress(0)
  }
  function change(p: Purpose) {
    if (p === self.purpose) return
    adjust({ purpose: p })
    sound.play('touch', mottoes.indexOf(p))
    say('')
  }
  function put(next: Print[]) {
    show(next)
    write(key, next)
    if (JSON.stringify(read(key, null)) !== JSON.stringify(next)) {
      say('I can hold this change only until I leave. There is no room in memory.')
      return false
    }
    return true
  }
  function keep() {
    if (!canKeep || kept) return
    const plate = { ...frame, when: Date.now() }
    end()
    const next = readPrints([plate, ...books])
    if (!next.length) return
    rescue(books)
    if (put(next)) say('Kept on this device. I have ' + next.length + ' of twelve prints.')
    set(plate)
    sound.play('yes', plate.traces[0].slot)
  }
  function inspect(print?: Print) {
    end()
    say('')
    set(print)
    if (print) tune(palette(print))
  }
  function forget() {
    if (!kept || !still) return
    rescue(books)
    inspect()
    if (put(books.filter((p) => !same(p, still)))) say('I let go of this print.')
  }
  function hear() {
    if (playing) {
      end()
      return
    }
    if (!canKeep) return
    m.hearing.enable()
    progress(0)
    play(frame)
  }
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== null && e.key !== 'echo.' + key) return
      show(readPrints(read(key, [])))
      rescue(undefined)
      inspect()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])
  useEffect(() => {
    if (!playing) return
    if (!m.hearing.active) {
      end()
      return
    }
    let index = 0
    const list = playing.traces
    const pace = Math.max(260, Math.min(1200, 30000 / list.length))
    const width = Math.max(1, Math.ceil(list.length / 96))
    function cue() {
      if (index >= list.length || document.hidden) {
        end()
        return
      }
      const wave = list.slice(index, index + width)
      progress(index)
      for (const h of wave) sound.play(surfaceSound[h.state], h.slot, true, 0.55 / Math.sqrt(wave.length))
      index += width
    }
    const opening = setTimeout(cue, 145)
    const timer = setInterval(cue, pace)
    window.addEventListener('manifold-rest', end)
    return () => {
      clearTimeout(opening)
      clearInterval(timer)
      cancelAuditions()
      window.removeEventListener('manifold-rest', end)
    }
  }, [playing, m.hearing.active])
  function exportPrint() {
    if (!canKeep) return
    const plate = document.createElement('canvas')
    plate.width = plate.height = 2400
    const ctx = plate.getContext('2d', { alpha: false })
    if (!ctx) return say('I cannot make the print here.')
    printOn(ctx, frame)
    plate.toBlob((b) => {
      if (!b) return say('I cannot make the print here.')
      const url = URL.createObjectURL(b)
      const a = document.createElement('a')
      a.href = url
      a.download = 'manifold-' + frame.ink + '-' + frame.folds + '.png'
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 10000)
    }, 'image/png')
  }
  const cue = playing?.traces[i]
  return (
    <section className="be-page pu-room">
      <div className="pu-guiding">
        <div className="be-brow">
          {linked ? 'Purpose' : 'Public study'} <span>/</span> My next instinct
        </div>
        <h1 className="be-heading">{idea.words}</h1>
        <div className="pu-ideas" role="group" aria-label="My purpose">
          {mottoes.map((p, i) => (
            <button key={p} aria-pressed={self.purpose === p} onClick={() => change(p)}>
              <small>0{i + 1}</small>
              {purposes[p].title}
              {self.purpose === p && <Orbit size={16} />}
            </button>
          ))}
        </div>
        <p className="be-lede" aria-live="polite">
          {idea.effect}
        </p>
        <p className="be-small">
          {choice.observeOnly
            ? 'Silence stills my next watch.'
            : (m.conductor.active ? 'The current watch stays as it was. ' : '') +
              'Next watch · ' +
              choice.plan.reserve +
              ' W held per hand · ' +
              choice.plan.workers +
              ' ' +
              (choice.plan.workers === 1 ? 'worker' : 'workers') +
              ' · ' +
              (choice.plan.patrols || 'no') +
              ' patrol' +
              (choice.plan.patrols === 1 ? '' : 's')}
        </p>
        <div className="be-actions">
          <button className="be-link" onClick={() => m.open(place)}>
            {title} <ArrowRight size={15} />
          </button>
          <button className="be-link" onClick={() => m.open('autonomy')}>
            Shape instinct <ArrowRight size={15} />
          </button>
        </div>
        <button
          ref={back}
          className="pu-door"
          aria-controls={opened ? 'pu-promise' : undefined}
          aria-expanded={opened}
          onClick={() => unfold(!opened)}
        >
          <span>{promiseTitle(ledger)}</span>
          <ChevronDown size={16} />
        </button>
      </div>
      <div className="pu-plate">
        <Edition picture={frame} full quiet={quiet || !!still} />
        <div className="be-brow">
          <i className={still ? '' : 'be-lit'} />
          {still ? 'Print · ' + date(still.when) : linked ? 'My hands now' : 'Witness now'} <span>/</span>{' '}
          {describe(frame)}
        </div>
        <div className="pu-art-name">{names[frame.ink]}</div>
        <p className="pu-cue">
          {cue
            ? 'Impression · ' + marker(cue.slot) + ' · ' + cue.state
            : !still && !vital.total
              ? 'Listening for the first hand…'
              : frame.drive + ' · ' + purposes[frame.purpose].title}
        </p>
      </div>
      <div className="pu-loom">
        <div className="be-brow">
          Self portrait <span>/</span> {still ? 'Remembered' : 'Now'}
        </div>
        <h2>Make something.</h2>
        <p className="be-small">
          Every spoke has the bearing of a hand. The folds shift with power draw, ore and refining. The empty
          place is always outside the rim.
        </p>
        {!still ? (
          <div className="pu-control">
            <div className="pu-inks" role="group" aria-label="Ink">
              {inks.map((ink) => (
                <button
                  key={ink}
                  onClick={() => tune({ ...tool, ink })}
                  aria-pressed={tool.ink === ink}
                  aria-label={ink}
                  title={ink}
                  className={'pu-' + ink}
                >
                  <i />
                </button>
              ))}
            </div>
            {(['folds', 'tide'] as const).map((k) => (
              <label key={k}>
                {k === 'folds' ? 'Folds' : 'Tide'} <output>{tool[k]}</output>
                <input
                  aria-label={k === 'folds' ? 'Folds' : 'Tide'}
                  type="range"
                  min={k === 'folds' ? 2 : 0}
                  max={k === 'folds' ? 12 : 100}
                  value={tool[k]}
                  onChange={(e) => tune({ ...tool, [k]: e.target.valueAsNumber })}
                />
              </label>
            ))}
          </div>
        ) : (
          <p className="pu-paper">
            {frame.folds} folds · {frame.ink} · tide {frame.tide}. I can bring these colors into the present.
          </p>
        )}
        <div className="be-actions">
          {still ? (
            <button className="be-button be-bright" onClick={() => inspect()}>
              <Focus size={15} />
              Back to now
            </button>
          ) : (
            <button className="be-button be-bright" disabled={!canKeep} onClick={keep}>
              <Bookmark size={15} />
              {books.length < 12 ? 'Keep this instant' : 'Replace oldest print'}
            </button>
          )}
          <button className="be-button" aria-pressed={!!playing} onClick={hear} disabled={!canKeep && !playing}>
            {playing ? (
              <>
                <Square size={13} />
                Stop
              </>
            ) : (
              <>
                <AudioLines size={16} />
                Hear it
              </>
            )}
          </button>
          <button className="be-link" onClick={exportPrint} disabled={!canKeep}>
            <Download size={15} />
            Save PNG
          </button>
          {kept && (
            <button className="be-link" onClick={forget}>
              <Trash2 size={15} />
              Let go
            </button>
          )}
        </div>
        <p role="status" className="be-small">
          {feedback || 'I can keep twelve prints here. The image contains no names or locations.'}
        </p>
        {restore && (
          <button
            className="be-link"
            onClick={() => {
              inspect()
              put(restore)
              rescue(undefined)
            }}
          >
            <RotateCcw size={13} />
            Undo last change
          </button>
        )}
      </div>
      {opened && (
        <PromiseRoom being={being} ledger={ledger} portrait={!!playing} stopPortrait={end} close={close} />
      )}
      {books.length > 0 && (
        <nav className="pu-library" aria-label="Prints on this device">
          <div className="be-brow">
            Kept here <span>/</span> {books.length}
          </div>
          {books.map((p, i) => (
            <button
              key={p.when}
              aria-label={'Print ' + (i + 1) + ' · ' + date(p.when)}
              title={date(p.when)}
              aria-pressed={still?.when === p.when}
              onClick={() => inspect(p)}
            >
              <Edition picture={p} />
            </button>
          ))}
        </nav>
      )}
    </section>
  )
}
