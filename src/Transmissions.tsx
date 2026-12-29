import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Crosshair, Eye, Orbit, RefreshCw, ScanEye } from 'lucide-react'
import { activity, GUILD_API, type GrassEvent, type Player } from './network'
import { Label, num, useMind, Row } from './model'
import { guildRead } from './orders'

interface Props {
  player: Player
  own: boolean
  watch: (id: string) => void
  scout: (id: string) => void
}

type Channel = 'Sector Blitz' | 'Raids' | 'Activity'
type Report = {
  title: string
  more: boolean
  rows: { key: string; label: string; detail: string; planet?: string; pilot?: string; rank?: string }[]
}
type Scorer = {
  rank: string
  player_id: string
  points: string
  held_planets: string
  profile?: { username: string; tag: string; planet_id: string }
}
type Raid = { planet_id: string; fleet_id: string; updated_at: string; seized_ore: string; status: string }
type Incident = Omit<GrassEvent, 'player_id' | 'detail'> & {
  detail_json?: GrassEvent['detail']
  detail?: string | GrassEvent['detail']
}
const limit = 10

// The guild timestamps can include PostgreSQL's abbreviated +00 offset.
function stamp(time: string) {
  const value = time.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')
  const date = new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : value + 'Z')
  return isNaN(date.getTime())
    ? ''
    : date.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
}

async function blitz(page: number, sector: number, signal: AbortSignal): Promise<Report> {
  const path = '/public/sector-blitz/players?page=' + page + (sector ? '&sector=' + sector : '')
  const response = await fetch(GUILD_API + path, {
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  })
  const { data } = await response.json()
  if (!response.ok || !data?.available || !Array.isArray(data.data)) throw new Error()
  const title =
    data.phase === 'results'
      ? 'Final standings'
      : data.phase === 'active'
        ? 'Current standings'
        : 'Between contests'
  return {
    title,
    more: page * limit < Number(data.total),
    rows: data.data.map((score: Scorer) => ({
      key: score.player_id,
      rank: score.rank,
      pilot: score.player_id,
      planet: score.profile?.planet_id,
      label: score.profile?.username || score.player_id,
      detail: [
        score.profile?.tag,
        num(Number(score.points)) + ' pts',
        num(Number(score.held_planets)) + ' worlds held',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
  }
}

const raids: Record<string, string> = {
  requested: 'Raid requested',
  initiated: 'Raid initiated',
  ongoing: 'Raid detected',
  shieldsVulnerable: 'Shields vulnerable',
  raidSuccessful: 'Raid successful',
  attackerRetreated: 'Attacker withdrew',
  attackerDefeated: 'Attacker defeated',
  demilitarized: 'Demilitarized',
}

async function intelligence(channel: 'Raids' | 'Activity', page: number, player: string): Promise<Report> {
  if (channel === 'Raids') {
    // This is the most recent report for each planet. An unfinished raid can
    // remain here indefinitely, so we show the time of contact, never a live flag.
    const data = await guildRead<Raid[]>('/planet-raid/all/page/' + page + '?limit=' + limit, player)
    return {
      title: 'Last contact by world',
      more: data.length === limit,
      rows: data.map((r) => ({
        key: r.planet_id,
        planet: r.planet_id,
        label: (raids[r.status] || 'Raid signal') + ' · ' + r.planet_id,
        detail: [
          stamp(r.updated_at),
          'Fleet ' + r.fleet_id,
          Number(r.seized_ore) > 0 && num(Number(r.seized_ore)) + ' ore taken',
        ]
          .filter(Boolean)
          .join(' · '),
      })),
    }
  }

  if (!/^1-[1-9]\d{0,18}$/.test(player)) throw new Error()
  const data = await guildRead<Incident[]>(
    '/planet-activity/player/' + player + '/page/' + page + '?limit=' + limit,
    player,
  )
  return {
    title: 'Recorded activity',
    more: data.length === limit,
    rows: data.map((row) => {
      let event = null
      try {
        const detail = row.detail_json ?? (typeof row.detail === 'string' ? JSON.parse(row.detail) : row.detail)
        if (detail) event = activity({ ...row, player_id: '', detail })
      } catch {
        /* Older records can lack a decodable payload. Keep their location and time. */
      }
      return {
        key: row.planet_id + '.' + row.seq,
        planet: row.planet_id,
        label: event?.label || 'Planet signal',
        detail: [stamp(row.time), event?.detail || row.planet_id].filter(Boolean).join(' · '),
      }
    }),
  }
}

export function Transmissions({ player, own, watch, scout }: Props) {
  const mind = useMind()
  const [channel, setChannel] = useState<Channel>('Sector Blitz')
  const [sector, setSector] = useState(0)
  const [page, setPage] = useState(1)
  const [attempt, retry] = useState(0)
  const [report, setReport] = useState<Report | null | undefined>()
  const locked = channel !== 'Sector Blitz' && !own && !mind.identity
  const id = player.id

  useEffect(() => {
    setReport(undefined)
    if (locked) return
    const controller = new AbortController()
    const { signal } = controller
    const reading = channel === 'Sector Blitz' ? blitz(page, sector, signal) : intelligence(channel, page, id)
    reading
      .then((data) => {
        if (!signal.aborted) setReport(data)
      })
      .catch(() => {
        if (!signal.aborted) setReport(null)
      })
    return () => controller.abort()
  }, [channel, id, locked, sector, page, attempt, mind.identity])

  return (
    <div className="transmissions">
      <style>{styles}</style>
      <div className="band" role="group" aria-label="Transmission channels">
        {(['Sector Blitz', 'Raids', 'Activity'] as const).map((name) => (
          <button
            key={name}
            aria-pressed={name === channel}
            onClick={() => {
              setChannel(name)
              setPage(1)
            }}
          >
            {name}
          </button>
        ))}
        {!locked && (
          <button
            className="rescan"
            aria-label="Refresh reports"
            disabled={report === undefined}
            onClick={() => retry((x) => x + 1)}
          >
            <RefreshCw size={15} />
          </button>
        )}
      </div>
      {channel === 'Sector Blitz' && (
        <div className="band sectors" role="group" aria-label="Scoring sector">
          {[0, 44, 127, 999].map((n) => (
            <button
              key={n}
              aria-pressed={sector === n}
              onClick={() => {
                setSector(n)
                setPage(1)
              }}
            >
              {n || 'All sectors'}
            </button>
          ))}
        </div>
      )}
      {locked ? (
        <Row
          title="Awaken a mind"
          icon={ScanEye}
          action={() => mind.open('identity')}
          detail="My guild can relay raid reports and past activity once I have a body."
        />
      ) : report === undefined ? (
        <p role="status" className="notice">
          Listening for transmissions…
        </p>
      ) : report === null ? (
        <p role="status" className="notice">
          I lost the signal. <button onClick={() => retry((x) => x + 1)}>Listen again</button>
        </p>
      ) : (
        <>
          <Label>{channel === 'Activity' ? (own ? 'My activity' : player.name || id) : report.title}</Label>
          {!report.rows.length && <p className="notice">No reports here.</p>}
          {report.rows.map((r) => (
            <div className="record" key={r.key}>
              <button
                className="source"
                onClick={() => (r.pilot ? watch(r.pilot) : scout(r.planet!))}
                aria-label={(r.pilot ? 'Observe ' : 'Scout ') + r.label}
              >
                {r.rank ? <b>#{r.rank}</b> : channel === 'Raids' ? <Crosshair size={17} /> : <Orbit size={17} />}
                <span>
                  {r.label}
                  <small>{r.detail}</small>
                </span>
                {r.pilot && <Eye size={16} />}
              </button>
              {r.planet && r.pilot && (
                <button
                  className="locate"
                  title={'Scout ' + r.planet}
                  aria-label={'Scout ' + r.planet}
                  onClick={() => scout(r.planet!)}
                >
                  <ScanEye size={18} />
                </button>
              )}
            </div>
          ))}
        </>
      )}
      {!locked && (page > 1 || report?.more) && (
        <div className="band pager">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={15} />
            Previous
          </button>
          <span aria-live="polite">{page}</span>
          <button disabled={!report?.more} onClick={() => setPage(page + 1)}>
            Next
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </div>
  )
}

const styles = `
  .transmissions .band, .transmissions .record, .transmissions button { display:flex; align-items:center; gap:8px }
  .transmissions .band { flex-wrap:wrap; margin:0 0 16px; gap:4px; color:#9ca8b3; font:12px var(--mono) }
  .transmissions .band button { min-height:36px; padding:0 8px; font:inherit; color:inherit }
  .transmissions .band .rescan { margin-left:auto }
  .transmissions button[aria-pressed=true] { box-shadow:inset 0 -1px var(--hot); background:#ff874710 }
  .transmissions button[aria-pressed=true], .transmissions .notice button, .transmissions button:not(:disabled):hover { color:var(--hot) }
  .transmissions .sectors { font-size:11px; margin-bottom:22px }
  .transmissions .sectors button { min-width:44px; justify-content:center }
  .transmissions .record { border-bottom:1px solid #d1e1ff1a; gap:0; font-size:14px }
  .transmissions .source { flex:1; min-width:0; text-align:left; padding:11px 0; gap:12px; overflow-wrap:anywhere }
  .transmissions .source span { flex:1 }
  .transmissions .source small { display:block; font:11px/1.5 var(--mono); color:#9ca8b3; margin-top:4px }
  .transmissions .source b { min-width:30px; font:12px var(--mono); color:var(--hot) }
  .transmissions .source svg { flex:none }
  .transmissions .locate { width:40px; height:44px; justify-content:center }
  .transmissions .pager { justify-content:space-between; margin:12px 0 0 }
  .transmissions .band button:disabled { opacity:.4 }
`
