import { garden } from './predation-visit-fixture.mjs'
export function timingFixture() {
  const trial = garden()
  const { guestMind: b, all } = trial
  const now = Date.now()
  trial.at(2040)
  const nonce = '1c732607-31cf-4f05-914d-863fa9c82abb'
  const seats = all.map((p) => ({
    id: p.id,
    guild: p.guildId,
    world: p.planetId,
    ship: p.structs[0].id,
    fleet: p.fleetId,
  }))
  const memory = {
    visit: { nonce, at: now - 94000, seats },
    side: 'guest',
    start: now - 69000,
    height: 2000,
    together: 2005,
    checked: now - 100,
    tracks: [
      { motion: 'returned', sent: 2002, arrival: 2002, home: 2030 },
      { motion: 'returned', sent: 2003, arrival: 2003, home: 2031 },
    ],
  }
  const book = { used: [{ nonce, until: now - 94000 + 600000 }], memory }
  const worlds = ['Wind', 'Fog', 'Earth', 'Hail', 'Burn', 'Vale'].map((name, i) => ({
    id: '2-' + (50 + i),
    owner: '1-' + (50 + i),
    name,
    ore: 10 - i,
    shield: i === 0 ? 25 : i === 1 ? 212 : 37,
    risk: 25,
    rank: 89 - i,
    at: now,
  }))
  const board = {
    source: 'linked',
    cap: 2,
    minimum: 1,
    risk: 50,
    hands: b.hands.map((h, i) => ({
      ...h,
      ore: 0,
      work: 0,
      branch: '4-7',
      limit: 2,
      worlds: i === 2 ? [] : worlds.map((q) => ({ ...q })),
    })),
  }
  return { trial, b, book, memory, board }
}
