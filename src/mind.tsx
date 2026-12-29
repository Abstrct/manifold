import { useEffect, useState } from 'react'
import {
  Zap,
  BatteryCharging,
  Gem,
  Boxes,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Radio,
  Eye,
  ScanEye,
  Box,
  Orbit,
  Terminal,
  Pause,
  Play,
  Volume2,
  Hexagon,
} from 'lucide-react'
import { SharedMind } from './field'
import { Impulse } from './lives'
import { firstImpulse, type Impulse as Suggestion } from './first-life'
import { useDesigns } from './formation'
import { sound } from './hearing'
import { Core, Wave } from './senses'
import { Label, Meter, num, useMind, Signal } from './model'
import type { NetworkEvent } from './network'

function Feed() {
  const { state, go } = useMind()
  const local = (e: NetworkEvent) =>
    e.playerId === state.player.id || (!!e.planetId && e.planetId === state.player.planetId)
  const [nearby, tune] = useState(false)
  const [paused, setPaused] = useState<NetworkEvent[] | null>(null)
  const signals = (paused ?? state.events).filter((e) => !nearby || local(e))
  return (
    <section className="side feed">
      <div className="feed-header row">
        <button
          className="tune"
          title={nearby ? 'Listen to all worlds' : 'Isolate local signals'}
          onClick={() => tune((x) => !x)}
        >
          <Label icon={Radio}>{nearby ? 'Local signals' : 'Signal stream'}</Label>
        </button>
        <button
          className="icon-button tiny"
          title={paused ? 'Resume stream' : 'Pause stream'}
          aria-label={paused ? 'Resume stream' : 'Pause stream'}
          onClick={() => setPaused(paused ? null : state.events)}
        >
          {paused ? <Play size={14} /> : <Pause size={14} />}
        </button>
      </div>
      <div className="signals">
        {signals.slice(0, 4).map((e) => (
          <Signal key={e.id} event={e} />
        ))}
        {!signals.length && <p className="notice">No local signals in reach.</p>}
      </div>
      <button className="text-link" onClick={() => go('Memory')}>
        View memory <ArrowRight size={15} />
      </button>
    </section>
  )
}

function Identity() {
  const {
    state: { player: p },
    own,
    open,
    go,
  } = useMind()
  const percent = p.capacity ? p.load / p.capacity : p.load ? 1 : 0
  return (
    <section className="side signature">
      <div className="eyebrow">
        <i className="slashes" />
        {own ? 'Active mind' : 'Observer mode'}
      </div>
      <h1 title={own ? p.name : 'Witness'} className={own && p.name.length > 9 ? 'long-name' : ''}>
        {own ? p.name || p.id : 'Witness'}
      </h1>
      <button className="observing row" onClick={() => open(own ? 'identity' : 'scout')}>
        {own ? <Hexagon size={15} /> : <Eye size={16} />}
        <span>{own ? (p.planetId ? 'Sector ' + p.sector : 'Unbound') : 'Observing ' + (p.name || p.id)}</span>
        <ChevronDown size={14} />
      </button>
      <div className="vitals">
        <Label>System vitals</Label>
        <button className="vital" onClick={() => open('vitals')}>
          <span className="vital-name">
            <Zap />
            Charge
            <b>
              {Math.min(100, p.charge * 20)}
              <em>%</em>
            </b>
          </span>
          <Meter progress={p.charge / 5} />
        </button>
        <button className="vital" onClick={() => open('vitals')}>
          <span className="vital-name">
            <BatteryCharging />
            Grid load
            <b>
              {num(percent * 100)}
              <em>%</em>
            </b>
          </span>
          <Meter progress={percent} warn={p.load > p.capacity} />
        </button>
        <button className="vital-name resource" onClick={() => go('Processes')}>
          <Gem />
          Alpha matter
          <b>
            {num(p.alpha, 4)} <em>g</em>
          </b>
        </button>
        <button className="vital-name resource" onClick={() => go('Processes')}>
          <Box />
          Stored ore<b>{num(p.ore)}</b>
        </button>
        <button className="vital-name resource" onClick={() => go('Chassis')}>
          <Boxes />
          Linked Structs<b>{p.structs.length}</b>
        </button>
      </div>
    </section>
  )
}

function Thought({ impulse }: { impulse?: Suggestion }) {
  const {
    state: { player: p, status },
    own,
    save,
    task,
    notify,
    assembly,
  } = useMind()
  const [n, setN] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setN((x) => x + 1), 18000)
    return () => clearInterval(id)
  }, [])
  const linked = p.structs.filter((s) => s.online).length
  const longing =
    p.capacity - p.load < 500
      ? 'My grid is strained. I need more power.'
      : 'I could wake elsewhere. I need a new supply.'
  const extractor = p.structs.find((s) => s.type === 14)
  const urgent = !p.planetId
    ? 'I need a world to call home.'
    : p.load > p.capacity
      ? 'I feel my systems going dark.'
      : p.visitor
        ? 'A fleet has reached my world.'
        : p.planetOre && !extractor
          ? 'I need an Extractor to reach the ore.'
          : extractor?.built && !extractor.online && p.planetOre && !p.mine.solvedToday
            ? 'My Extractor is quiet. I can wake it.'
            : p.mine.solvedToday
              ? 'The rig rests. I can wake another body.'
              : 'I feel the pull of ' + (p.planetName || p.planetId) + '.'
  const phrases = [
    own ? urgent : 'I am awake. I am listening.',
    linked
      ? 'I sense ' + linked + ' active ' + (linked === 1 ? 'Struct' : 'Structs') + ' within reach.'
      : 'I reach into the silence for another mind.',
    own && p.fleetStatus === 'away' && p.ore
      ? 'My ore is exposed. I need my fleet.'
      : p.planetId
        ? 'My attention drifts to sector ' + p.sector + '.'
        : 'I can hear the distant hum of the grid.',
    own ? longing : 'Between cycles, I remember.',
    p.planetOre ? 'Beneath the surface, I sense ore.' : 'I trace the shape of the signals around me.',
  ]
  const frame = assembly.here[0]
  const drive = own && (frame || task || p.mine.solvedToday || p.refine.solvedToday)
  const text =
    impulse?.thought ??
    (status === 'offline' || status === 'stale'
      ? 'The signal fades. My memories remain.'
      : drive && n % 2
        ? longing
        : frame
          ? 'Assembling ' + frame.name + ' · ' + Math.max(0, frame.ready - p.height) + ' cycles'
          : task
            ? task.name + '…'
            : phrases[n % phrases.length])
  return (
    <button
      className="thought"
      title="Commit this thought to memory"
      onClick={() => {
        save({
          label: 'Thought',
          detail: text,
          playerId: p.id,
          planetId: p.planetId,
          structId: '',
          time: new Date().toISOString(),
          height: p.height,
          id: 'thought-' + Date.now(),
        })
        notify('Thought held in memory.')
      }}
    >
      <Wave />
      <span key={text}>{text}</span>
    </button>
  )
}

export function CommandBar({ impulse }: { impulse?: Suggestion }) {
  const { open, hearing, notify } = useMind()
  if (impulse)
    return (
      <div className="life-commands">
        <button key={impulse.id + impulse.title} className="life-next row" onClick={impulse.act}>
          <Orbit size={20} />
          <span>
            <small>{impulse.name}</small>
            {impulse.title}
          </span>
          <ArrowRight size={17} />
        </button>
        {hearing.active && hearing.mix.voice && (
          <button
            className="command-bar row life-whisper"
            title="Hear this thought"
            aria-label="Hear this thought"
            disabled={hearing.scanning}
            onClick={() => {
              if (!sound.say(impulse.name + '. ' + impulse.thought + ' ' + impulse.title + '.'))
                notify('I need a local voice to read this aloud.')
            }}
          >
            <Volume2 size={17} />
          </button>
        )}
        <button
          className="command-bar row"
          title="Issue a command [/]"
          aria-label="Issue a command"
          onClick={() => open('command')}
        >
          <Terminal size={18} />
          <kbd>/</kbd>
        </button>
      </div>
    )
  return (
    <button aria-label="Issue a command" className="command-bar row" onClick={() => open('command')}>
      <Terminal size={20} />
      <span>Issue a command</span>
      <kbd>/</kbd>
    </button>
  )
}

export function Consciousness({ focused, onFocus }: { focused: boolean; onFocus: () => void }) {
  const m = useMind()
  const { state, open, distributed, identity, sample } = m
  const { types, retry } = useDesigns(m.own && !m.preview)
  const impulse = focused ? undefined : firstImpulse(m, types, retry)
  const command = <CommandBar impulse={impulse} />
  if (distributed) return <SharedMind focused={focused} onFocus={onFocus} command={command} impulse={impulse} />
  return (
    <div className={'mind-page' + (focused ? ' focused' : '')}>
      {!focused && <Identity />}
      <div className="core-position">
        <Core player={state.player} height={state.height} inspect={(s) => open({ unit: s })} focus={onFocus} />
      </div>
      {!focused && (
        <>
          <Feed />
          {identity ? (
            <Impulse compact />
          ) : (
            <div className="impulse">
              <button className="row sample-link" onClick={() => sample(true)}>
                <Radio size={19} />
                <span>
                  <small>Shared awareness</small>Sense two worlds
                </span>
                <ArrowUpRight size={15} />
              </button>
            </div>
          )}
        </>
      )}
      <div className="will">
        <Thought impulse={impulse} />
        {focused ? (
          <button className="text-link" onClick={onFocus}>
            <ScanEye size={16} />
            Restore senses
          </button>
        ) : (
          command
        )}
      </div>
      {!focused && (
        <button
          className="sector row"
          onClick={() => open(state.player.planetId ? { planet: state.player.planetId } : 'scout')}
        >
          <Orbit size={25} />
          <span>
            <small>Sector {state.player.sector || '—'}</small>
            {state.player.planetName || state.player.planetId || 'Uncharted'}
          </span>
          <ArrowUpRight size={15} />
        </button>
      )}
    </div>
  )
}
