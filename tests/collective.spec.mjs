import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function compile(name, ...args) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  return compileFunction(outputText, ['exports', 'require', ...args])
}
const now = 1798000000000
const c = {}
let saved
compile('collective', 'localStorage', 'window', 'Date')(
  c,
  (mod) => {
    assert.equal(mod, 'react')
    return {}
  },
  {
    getItem: () => saved,
    setItem: (_, s) => {
      saved = s
    },
  },
  { clearTimeout() {} },
  { now: () => now },
)
const source = '1-83',
  guildId = '0-7'
const plan = {
  id: 'pledge',
  playerId: source,
  guildId,
  role: c.roles[0],
  target: 'One guild',
  watts: 100,
  createdAt: now,
  expiresAt: now + 300000,
  rehearsal: false,
}

test('pledges stay in scope, expire and can be withdrawn without reviving an ended instruction', () => {
  assert.equal(c.pledge(plan, 100), '')
  assert.equal(c.reserveFor(c.readPledges(), source), 100)
  assert.equal(c.reserveFor(c.readPledges(), '1-88'), 0)
  assert.equal(c.reserveFor(c.readPledges(), source, plan.expiresAt), 0)
  assert.equal(c.reserveFor(c.readPledges(), source, plan.createdAt - 1), 0)
  assert.match(c.pledge({ ...plan, watts: 1 }, 100), /cannot/)
  assert.match(c.pledge({ ...plan, watts: -20 }, 200), /changed/)
  assert.match(c.pledge({ ...plan, expiresAt: now + 3600001 }, 200), /changed/)
  assert.equal(c.pledge({ ...plan, id: 'practice', rehearsal: true }, 100), '')
  assert.equal(c.reserveFor(c.readPledges(), source), 100)
  assert.equal(c.releasePledge(plan.id), true)
  assert.equal(c.reserveFor(c.readPledges(), source), 0)
  assert.equal(c.readPledges()[1].endedAt, now)
  const duty = { ...plan, watts: 0, role: c.roles[2] }
  assert.equal(c.dutyFor([duty], source), duty)
  assert.equal(c.dutyFor([{ ...duty, rehearsal: true }], source), undefined)
  assert.equal(c.dutyFor([duty], source, duty.expiresAt), undefined)
  assert.match(c.permit([duty], { ...duty, role: c.roles[3] }, 100), /already/)
})

test('reports share only a short-lived help request and are withheld on a mute or missing guild connection', () => {
  const event = { guildId, from: source, at: now, cause: c.causes[0], site: '4-7' }
  const token = c.encodeReport({ ...event, private: 'never share' })
  assert.ok(!token.includes('private') && !token.includes('never'))
  assert.deepEqual(c.readReport(token, guildId, [source]), event)
  for (const input of [
    token + '|another',
    token.replace('4-7', '2-7'),
    token.replace('Supply loss', 'Go to this world'),
  ])
    assert.equal(c.readReport(input, guildId, [source]), null)
  assert.equal(c.readReport(token, '0-2', [source]), null)
  assert.equal(c.readReport(token, guildId, []), null)
  assert.equal(c.readReport(token, guildId, [source], now + c.life), null)
  const reports = [
    event,
    event,
    { ...event, from: '1-22' },
    { ...event, from: '1-21', cause: c.causes[1], site: '2-6' },
  ]
  assert.deepEqual(
    c.incidents(reports, guildId, [source, '1-22', '1-21']).map(([, r]) => r.length),
    [2, 1],
  )
  assert.deepEqual(
    c.incidents(reports, guildId, ['1-21']).map(([, r]) => r.length),
    [1],
  )
  assert.deepEqual(c.incidents(reports, guildId, []), [])
})

test('Sector Blitz counts coverage once, transfers with members, and distinguishes a miss from a claim clearance', () => {
  const win = (member, world = 'Vale') => ({ member, world, eligible: true, success: true })
  const both = ['A', 'B']
  const points = (raids) => c.coverage(raids, both).points
  const history = [win('A'), win('B')]
  assert.equal(points(history), 300)
  assert.equal(c.coverage(history, both).held.get('Vale'), 'B')
  assert.equal(c.coverage(history, ['A']).points, 100)
  assert.equal(c.coverage(history, ['B']).points, 300)
  assert.equal(points([...history, win('Rival')]), 100)
  assert.equal(points([...history, { ...win('Rival'), success: false }]), 300)
  assert.equal(points([...history, { ...win('B'), eligible: false }]), 100)
  assert.equal(points([...history, win('A', 'Io')]) - points(history), 300)
  assert.equal(points([...history, win('Rival'), win('B')]) - points([...history, win('Rival')]), 200)
})

test('fleet costs use exact integers, distinct stock, budget and ownership constraints', () => {
  const above = '9007199254740993',
    below = '9007199254740992'
  assert.match(c.assess(above, above, below), /limit/)
  assert.match(c.assess(above, below, above), /Insufficient/)
  assert.match(c.assess(above, above, above), /0 would remain/)
  assert.match(c.assess(0, above, above), /No open/)
  assert.match(c.assess(1, null, above), /unknown/)
  assert.match(c.assess(1, above, above, 'insufficient_stock'), /insufficient stock/)
  assert.equal(c.units(Number(above)), null)
})

test('read-only services check guild and owner and never mistake inventory for spendable funds', async () => {
  const service = {}
  const player = {
    id: source,
    guildId,
    structs: [
      { type: 1, ambit: 'land', slot: 0 },
      { type: 9, ambit: 'land', slot: 1 },
    ],
  }
  const signal = new AbortController().signal
  const view = {
    depot: { id: '12-7', listings: [] },
    guildId,
    denom: 'uguild.0-7',
    fills: [],
    supply: '100',
    draw: '75',
    vaultAddress: 'vault',
  }
  const paths = []
  compile('collective-services', 'fetch')(
    service,
    (mod) => {
      if (mod === './network') return { LCD: 'https://offline.test' }
      if (mod === './collective') return c
      assert.equal(mod, './orders')
      return {
        async guildRead(path, through) {
          assert.equal(through, source)
          if (path.startsWith('/inventory/'))
            return [
              { owner_id: source, owner_type: 'player', balance: '500' },
              { owner_id: '1-99', owner_type: 'player', balance: '700' },
            ]
          if (path === '/guild-bank') return [{ guild_id: '0-9', denom: 'wrong' }]
          if (path.startsWith('/agreement/')) return [{ owner: source }, { owner: '1-99' }]
          throw Error('unavailable')
        },
      }
    },
    async (url, init) => {
      assert.ok(!init.method || init.method === 'GET')
      assert.equal(init.credentials, 'omit')
      const { pathname: path } = new URL(url)
      paths.push(path)
      return {
        ok: true,
        json: async () => {
          if (path.endsWith('/quote')) return { total: '300', denom: view.denom, blockedReason: 'ship_capacity' }
          if (path.includes('/vault/')) return { address: 'structs1mock', ownerId: source }
          if (path.includes('/spendable_balances/')) return { balances: [{ denom: view.denom, amount: '122' }] }
          if (path.includes('/player/'))
            return {
              Player: { id: source, guildId, substationId: '4-22' },
              gridAttributes: {
                capacity: '0',
                connectionCapacity: '1000000',
                load: '25000',
                structsLoad: '50000',
              },
            }
          if (path.includes('/substation/'))
            return { Substation: { id: '4-22' }, gridAttributes: { connectionCapacity: '50000' } }
          return { view }
        },
      }
    },
  )
  assert.equal(service.openSlot(player, 'land'), 0)
  const v = await service.depot(player, signal)
  assert.equal((await service.quote(player, v, 9, signal)).blockedReason, 'ship_capacity')
  assert.equal(await service.available(player, v, signal), '122')
  const data = await service.finances(player)
  assert.equal(data.holdings.length, 1)
  assert.equal(data.holdings[0].balance, '500')
  assert.equal(data.deals.length, 1)
  assert.equal(data.bank, undefined)
  assert.equal(paths[0], '/structs/fleet-depot/12-7')
  assert.equal((await service.contactGrid(source, guildId, signal)).margin, -25)
  await assert.rejects(service.contactGrid(source, '0-8', signal))
  await assert.rejects(service.depot({ ...player, guildId: '0-8' }, signal))
  await assert.rejects(service.quote({ ...player, guildId: '0-8' }, v, 9, signal))
})
