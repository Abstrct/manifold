// Run with node --test tests/orders.spec.mjs. Uses an isolated, offline Chromium
// profile and the production Vite bundle. No accounts or proofs leave the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import { TxRaw, AuthInfo, TxBody } from 'cosmjs-types/cosmos/tx/v1beta1/tx.js'
import { PubKey } from 'cosmjs-types/cosmos/crypto/secp256k1/keys.js'
import { BinaryReader } from 'cosmjs-types/binary.js'
import { secp256k1 } from '@noble/curves/secp256k1'

const digest = (bytes) => createHash('sha256').update(bytes).digest()
const CHAIN = 'isolated-test'
const origin = 'http://localhost:53001'

test('guest recovery, replicants, authenticated reads and verified order settlement', async (t) => {
  const bundle = await build({
    logLevel: 'warn',
    plugins: [
      {
        name: 'test-domain',
        enforce: 'pre',
        transform(source, id) {
          // The test signer cannot produce a valid game order or join consent.
          if (id.endsWith('orders/protocol.ts')) return source.replace('structstestnet-111', CHAIN)
          if (id.endsWith('orders/guild.ts')) return source.replaceAll('GUILD${guildId}', 'MOCK${guildId}')
        },
      },
    ],
    build: {
      lib: { entry: 'src/orders.ts', formats: ['es'], fileName: 'orders' },
      write: false,
      copyPublicDir: false,
    },
  })
  const files = [bundle].flat().flatMap((entry) => entry.output)
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const guests = new Map()
  const publicKeys = new Map()
  const messages = []
  const unexpected = []
  // Distinct requests can now be in simulation and settlement together.
  const simulated = new Set()
  const submitted = new Map()
  let signups = 0
  let missing
  let denied = false,
    sends = 0,
    rejectSimulation = false
  let permissions = '33554431'
  const stock = { denom: 'ualpha', amount: '1000000' }
  const generator = {
    Struct: { id: '5-20', owner: '1-1', type: '20', locationType: 'planet', locationId: '2-1' },
    structAttributes: { isBuilt: true, isDestroyed: false, isOnline: true },
  }
  let rejected
  let releaseWork, workGate
  function pauseWork() {
    workGate = new Promise((resolve) => {
      releaseWork = resolve
    })
  }
  const txs = '/cosmos/tx/v1beta1/txs'
  const blocks = '/cosmos/base/tendermint/v1beta1/blocks/'
  const vowKey = 'echo.last-ore.' + CHAIN + '.1-1.2-1'
  let keepDuringSimulation = false

  // No route may reach a real network, including on errors and redirects.
  await page.context().route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const send = (json, status = 200) =>
      route.fulfill({
        json,
        status,
        headers: { 'access-control-allow-origin': '*' },
      })
    if (url.origin === origin) {
      if (path === '/')
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Orders</title>' })
      const file = files.find((f) => '/' + f.fileName === path)
      if (file) return route.fulfill({ contentType: 'application/javascript', body: file.code ?? file.source })
      return route.abort()
    }
    const address = path.split('/').at(-1)
    const data = request.postDataJSON()
    if (path === '/api/guild/this') return send({ data: { id: url.host === 'crew.oh.energy' ? '0-1' : '0-5' } })
    if (path === '/api/auth/signup') {
      const proof = digest('MOCK' + data.guild_id + 'ADDRESS' + data.primary_address + 'NONCE0')
      assert.ok(secp256k1.verify(data.signature, proof, data.pubkey))
      signups++
      if (data.username === 'Interrupted') return send({ message: 'Interrupted' }, 503)
      if (data.username === 'Rejected') {
        rejected = data.primary_address
        return send({ success: false, errors: { username: 'already taken' } }, 409)
      }
      const n = guests.size + 1
      guests.set(data.primary_address, {
        id: '1-' + n,
        guildId: data.guild_id,
        fleetId: '9-' + n,
        planetId: '2-' + n,
      })
      publicKeys.set(data.primary_address, data.pubkey)
      return send({ success: true }, 202)
    }
    if (path === '/api/timestamp') return send({ data: { unix_timestamp: 1785998123 } })
    if (path === '/api/auth/token')
      return send({
        data: {
          player_id: guests.get(data.address).id,
          access_token: 'test-' + guests.get(data.address).id,
          expires_in: 600,
        },
      })
    if (path === '/api/auth/logout') return send({ success: true })
    if (path.startsWith('/api/work/player/')) {
      assert.equal(request.headers().authorization, 'Bearer test-' + address)
      assert.equal(url.host, address === '1-1' ? 'beta.playstructs.com' : 'crew.oh.energy')
      return send({ data: [] })
    }
    if (path.endsWith('/node_info'))
      return send({ default_node_info: { network: CHAIN }, application_version: { version: '0.24.0' } })
    if (path.startsWith('/structs/address/'))
      return send({
        address,
        playerId: address === missing ? '' : (guests.get(address)?.id ?? ''),
        permissions: denied ? '0' : permissions,
      })
    if (path.startsWith('/structs/player/'))
      return send({
        Player: [...guests.values()].find((g) => g.id === address),
        playerInventory: { rocks: stock },
      })
    if (path === '/structs/struct/5-20') return send(generator)
    if (path === '/structs/struct/5-14')
      return send({ Struct: { id: '5-14', owner: '1-1', locationType: 'planet', locationId: '2-1', type: '14' } })
    if (path === '/structs/planet/2-1')
      return send({ Planet: { id: '2-1', owner: '1-1', status: 'active' }, gridAttributes: { ore: '1' } })
    if (path.startsWith('/cosmos/auth/'))
      return send({ account: { address, account_number: '32', sequence: '9007199254740993' } })
    if (path.startsWith(blocks))
      return send({
        block: {
          header: { chain_id: CHAIN, height: address === 'latest' ? '1000' : address },
          data: { txs: [...submitted.values()] },
        },
      })
    if (path.startsWith('/structs/work/build/')) {
      await workGate
      return send({
        category: 'build',
        objectId: address,
        proofVersion: 1,
        status: 'eligible',
        challenge: Buffer.alloc(32).toString('base64'),
        limit: '18446744073709551615',
      })
    }
    if (path.endsWith('/simulate')) {
      if (rejectSimulation) return send({ message: 'insufficient charge' }, 400)
      if (keepDuringSimulation)
        await page.evaluate((key) => localStorage.setItem(key, String(Date.now())), vowKey)
      simulated.add(data.tx_bytes)
      return send({ gas_info: { gas_used: '300000' } })
    }
    if (path === txs) {
      sends++
      assert.ok(simulated.delete(data.tx_bytes))
      const bytes = Buffer.from(data.tx_bytes, 'base64')
      const tx = TxRaw.decode(bytes)
      const auth = AuthInfo.decode(tx.authInfoBytes)
      assert.equal(auth.signerInfos[0].sequence, 9007199254740993n)
      assert.equal(auth.fee.amount[0].amount, '0')
      const body = TxBody.decode(tx.bodyBytes)
      assert.equal(body.timeoutHeight, 1060n)
      const sender = new BinaryReader(body.messages[0].value)
      assert.equal(sender.uint32(), 10)
      const key = PubKey.decode(auth.signerInfos[0].publicKey.value).key
      assert.equal(Buffer.from(key).toString('hex'), publicKeys.get(sender.string()))
      messages.push(body.messages[0])
      const hash = digest(bytes).toString('hex').toUpperCase()
      submitted.set(hash, data.tx_bytes)
      return send({ tx_response: { txhash: hash, code: 0, height: '0' } })
    }
    if (path === txs + '/' + address && submitted.has(address))
      return send({ tx_response: { txhash: address, code: 0, height: '1001' } })
    unexpected.push(path)
    return route.abort()
  })

  const load = async () => {
    await page.goto(origin)
    await page.evaluate(async () => {
      window.api = await import('/orders.js')
    })
  }
  await load()
  await assert.rejects(
    page.evaluate(() => api.joinGuest('1-99')),
    /public name/,
  )
  await assert.rejects(
    page.evaluate(() => api.joinGuest('Rejected')),
    /already taken/,
  )
  assert.deepEqual(await page.evaluate(() => api.listGuests()), [])
  await load()
  const first = await page.evaluate(() => api.joinGuest('Specimen'))
  assert.equal(first.address, rejected)
  assert.equal(first.playerId, '1-1')
  assert.deepEqual(await page.evaluate(() => api.guildRead('/work/player/1-1')), [])
  const count = signups
  for (const how of ['withdraw', 'changed', 'taken']) {
    await assert.rejects(
      page.evaluate(async (how) => {
        const abort = new AbortController()
        let available = true
        await api.joinGuest(how === 'taken' ? 'Specimen' : 'No-answer', '0-5', true, ['1-1'], {
          signal: abort.signal,
          current: () => available,
          check: async () => {
            if (how === 'withdraw') abort.abort()
            else available = false
          },
        })
      }, how),
      /abort|interrupted|inventory changed/i,
    )
    assert.equal(signups, count)
    assert.equal((await page.evaluate(() => api.listGuests())).length, 1)
  }
  const [second, extra] = await page.evaluate(async () => {
    const invite = (name) =>
      api.joinGuest(name, '0-1', true, ['1-1'], {
        signal: new AbortController().signal,
        current: () => true,
        check: async () => {},
      })
    return Promise.all([invite('Replicant'), invite('Twice').catch((e) => e.message)])
  })
  assert.match(extra, /inventory changed/)
  assert.equal(signups, count + 1)
  assert.equal(second.playerId, '1-2')
  await load()
  assert.deepEqual(await page.evaluate((a) => api.connectWallet('guest', a), first.address), first)
  assert.equal(guests.size, 2)

  const issue = (order, expectedPlayerId) =>
    page.evaluate((args) => api.submitOrder(args.order, { expectedPlayerId: args.expectedPlayerId }), {
      order,
      expectedPlayerId,
    })
  const finish = (player, struct) =>
    page.evaluate((args) => api.submitAssemblyFor(args.player, args.struct), { player, struct })
  // A saved identity is not authorized until explicitly connected in this tab.
  await assert.rejects(finish(second.playerId, '5-2'), /Connection closed/)
  assert.equal((await issue({ kind: 'build', typeId: 14, ambit: 'land', slot: 1 })).status, 'confirmed')
  assert.equal(messages[0].typeUrl, '/structs.structs.MsgStructBuildInitiate')
  const reader = new BinaryReader(messages[0].value)
  assert.deepEqual(
    [reader.uint32(), reader.string(), reader.uint32(), reader.string()],
    [10, first.address, 18, '1-1'],
  )
  assert.deepEqual(
    [...Array(6)].map(() => reader.uint32()),
    [24, 14, 32, 2, 40, 1],
  )

  // Pause A before it can sign. Switch to B and execute B's own foreground
  // command while A's work still holds only A's lock.
  pauseWork()
  const waiting = page.waitForRequest('**/structs/work/build/5-1')
  const started = issue({ kind: 'completeBuild', structId: '5-1' }, first.playerId)
  await waiting
  assert.deepEqual(await page.evaluate((a) => api.connectWallet('guest', a), second.address), second)
  await assert.rejects(issue({ kind: 'explore' }, first.playerId), /identity mismatch/)
  await assert.rejects(finish(first.playerId, '5-3'), /in progress/)
  assert.equal(
    (await issue({ kind: 'shift', structId: '5-9', ambit: 'air' }, second.playerId)).status,
    'confirmed',
  )
  assert.equal(messages[1].typeUrl, '/structs.structs.MsgStructMove')
  const movement = new BinaryReader(messages[1].value)
  assert.deepEqual(
    [movement.uint32(), movement.string(), movement.uint32(), movement.string()],
    [10, second.address, 18, '5-9'],
  )
  assert.deepEqual(
    [...Array(4)].map(() => movement.uint32()),
    [32, 9, 40, 3],
  )
  releaseWork()
  assert.equal((await started).status, 'confirmed')
  // A may only finish its tracked frames in the background.
  await assert.rejects(finish(first.playerId, { kind: 'explore' }), /identifier/)
  assert.equal((await finish(first.playerId, '5-3')).status, 'confirmed')
  for (const [index, unit] of [
    [2, '5-1'],
    [3, '5-3'],
  ]) {
    assert.equal(messages[index].typeUrl, '/structs.structs.MsgStructBuildComplete')
    const msg = new BinaryReader(messages[index].value)
    assert.deepEqual([msg.uint32(), msg.string(), msg.uint32(), msg.string()], [10, first.address, 18, unit])
  }
  rejectSimulation = true
  await assert.rejects(issue({ kind: 'activate', structId: '5-1' }), /charge/)
  denied = true
  await assert.rejects(issue({ kind: 'explore' }), /permission/)
  denied = rejectSimulation = false

  pauseWork()
  const bothWaiting = Promise.all(['5-4', '5-5'].map((id) => page.waitForRequest('**/structs/work/build/' + id)))
  const aborts = [
    assert.rejects(finish(first.playerId, '5-4'), /abort/i),
    assert.rejects(issue({ kind: 'completeBuild', structId: '5-5' }, second.playerId), /abort/i),
  ]
  await bothWaiting
  await page.evaluate(() => api.disconnectWallet())
  releaseWork()
  await Promise.all(aborts)
  await assert.rejects(issue({ kind: 'explore' }), /Connection closed/)
  await assert.rejects(finish(first.playerId, '5-4'), /Connection closed/)
  await page.evaluate((a) => api.connectWallet('guest', a), first.address)
  await assert.rejects(finish(second.playerId, '5-5'), /Connection closed/)
  assert.equal(sends, 4)

  // Park an automatic activation at the last-ore lock. Advance only
  // its wall clock, so a delayed abort timer cannot protect this send.
  await page.evaluate((key) => new Promise((acquired) => {
    window.gate = navigator.locks.request(key, async () => {
      await new Promise((release) => {
        window.unlock = release
        acquired()
      })
    })
  }), vowKey)
  const automatic = page.evaluate(async (id) => {
    window.pulse = 0
    try {
      await api.submitOrderFor(id, { kind: 'activate', structId: '5-14' }, {
        stillAuthorized: () => window.pulse <= 90000,
      })
      return 'sent'
    } catch (error) {
      return error.message
    }
  }, first.playerId)
  await page.waitForFunction(async (key) => (await navigator.locks.query()).pending.some((l) => l.name === key), vowKey)
  await page.evaluate(async () => {
    window.pulse = 90001
    window.unlock()
    await window.gate
  })
  assert.match(await automatic, /order expired/i)
  assert.equal(await page.evaluate((a) => localStorage.getItem('structs.echo.pending.' + a), first.address), null)
  assert.equal(sends, 4)

  // A failed simulation cannot begin a fresh position read. A negative
  // reading, late veto or cancellation during a read cannot reach the journal.
  for (const mode of ['simulation', 'veto', 'abort', 'changed', 'unavailable']) {
    rejectSimulation = mode === 'simulation'
    const visited = await page.evaluate(async ([id, mode]) => {
      const signal = new AbortController()
      const stages = []
      let allowed = true
      try {
        await api.submitOrderFor(id, { kind: 'activate', structId: '5-14' }, {
          signal: signal.signal,
          stillAuthorized: () => allowed,
          recheckPosition: async (stage) => {
            stages.push(stage)
            if (mode === 'abort') signal.abort()
            if (mode === 'changed') allowed = false
            if (mode === 'unavailable') throw Error('No observation.')
            return mode !== 'veto'
          },
        })
        stages.push('sent')
      } catch { /* held before dispatch */ }
      return stages
    }, [first.playerId, mode])
    assert.deepEqual(visited, mode === 'simulation' ? [] : ['afterSimulation'])
    assert.equal(sends, 4)
    assert.equal(await page.evaluate((a) => localStorage.getItem('structs.echo.pending.' + a), first.address), null)
  }

  // Even a signed, fully prepared activation must respect a new promise
  // before crossing the send boundary. Mining must stop before work begins.
  keepDuringSimulation = true
  await assert.rejects(issue({ kind: 'activate', structId: '5-14' }), /last ore/)
  keepDuringSimulation = false
  await assert.rejects(issue({ kind: 'mine', structId: '5-14' }), /last ore/)
  assert.equal(sends, 4)
  await page.evaluate((key) => localStorage.removeItem(key), vowKey)

  // Infusion burns whole micrograms from the acting player's vault. Check
  // token-infusion permission independently of ordinary play permission.
  const fuel = (microAlpha) => issue({ kind: 'infuse', structId: '5-20', microAlpha }, first.playerId)
  permissions = '1'
  await assert.rejects(fuel('500000'), /permission/)
  permissions = '32'
  for (const invalid of ['0', '-1', '0500000', '1.0', '1e6', '100ualpha', 500000, '18446744073709551616']) {
    await assert.rejects(fuel(invalid), /Invalid Alpha amount/)
  }
  await assert.rejects(fuel('1000001'), /Insufficient refined Alpha/)
  generator.Struct.owner = '1-2'
  await assert.rejects(fuel('500000'), /Generator location/)
  generator.Struct.owner = '1-1'
  generator.structAttributes.isOnline = false
  await assert.rejects(fuel('500000'), /Generator unavailable/)
  generator.structAttributes.isOnline = true
  generator.Struct.type = '14'
  await assert.rejects(fuel('500000'), /Generator unavailable/)
  generator.Struct.type = '20'
  assert.equal(sends, 4)
  // Exact canonical wire fields, including a quantity above Number.MAX_SAFE_INTEGER.
  for (const amount of ['500000', '9007199254740993']) {
    stock.amount = amount
    assert.equal((await fuel(amount)).status, 'confirmed')
    const burn = messages.at(-1)
    assert.equal(burn.typeUrl, '/structs.structs.MsgStructGeneratorInfuse')
    const fields = new BinaryReader(burn.value)
    assert.deepEqual(
      [fields.uint32(), fields.string(), fields.uint32(), fields.string(), fields.uint32(), fields.string()],
      [10, first.address, 18, '5-20', 26, amount + 'ualpha'],
    )
    assert.equal(fields.pos, fields.len)
  }
  assert.equal(sends, 6)

  // A lost acknowledgement can be recovered without submitting the same order twice.
  const recovered = await page.evaluate(
    async ({ body, hash }) => {
      localStorage.setItem(
        'structs.echo.pending.' + body.address,
        JSON.stringify({ kind: 'infuse', world: '2-1', hash }),
      )
      return [await api.followUnresolved(body.playerId), await api.followUnresolved(body.playerId)]
    },
    { body: first, hash: [...submitted.keys()].at(-1) },
  )
  assert.deepEqual(recovered, [{ status: 'confirmed', kind: 'infuse', planetId: '2-1', height: 1001 }, undefined])
  assert.equal(sends, 6)

  // An interrupted guest must never be enrolled during a collective wake.
  await assert.rejects(
    page.evaluate(() => api.joinGuest('Interrupted', '0-5', true)),
    /Interrupted/,
  )
  const signupCount = signups
  await load()
  missing = first.address
  const direct = (playerId) => page.evaluate((id) => api.submitOrderFor(id, { kind: 'explore' }), playerId)
  assert.deepEqual(await page.evaluate(() => api.reconnectBodies()), [{ ...second, permissions }])
  await assert.rejects(direct(first.playerId), /Connection closed/)
  await assert.rejects(
    page.evaluate(() => api.guildRead('/work/player/1-1', '1-1')),
    /Connection closed/,
  )
  assert.equal(signups, signupCount)
  missing = undefined
  permissions = '33554431'
  await load()
  assert.deepEqual(await page.evaluate(() => api.reconnectBodies()), [first, second])
  assert.equal(signups, signupCount)
  assert.deepEqual(
    await page.evaluate(() =>
      Promise.all([api.guildRead('/work/player/1-1', '1-1'), api.guildRead('/work/player/1-2', '1-2')]),
    ),
    [[], []],
  )
  await assert.rejects(direct('1-3'), /Connection closed/)
  // A first landing that reaches dispatch after the home has changed may
  // never become an accidental departure. Test both unbound landings below.
  await assert.rejects(direct(first.playerId), /My home changed/)
  const settled = { ...guests.get(first.address) }
  for (const owner of [first, second]) Object.assign(guests.get(owner.address), { planetId: '', fleetId: '' })
  const parallel = await Promise.all([direct(second.playerId), direct(first.playerId)])
  assert.deepEqual(
    parallel.map((r) => r.status),
    ['confirmed', 'confirmed'],
  )
  const owners = messages.slice(-2).map((msg) => {
    assert.equal(msg.typeUrl, '/structs.structs.MsgPlanetExplore')
    const fields = new BinaryReader(msg.value)
    assert.equal(fields.uint32(), 10)
    const address = fields.string()
    assert.equal(fields.uint32(), 18)
    assert.equal(guests.get(address).id, fields.string())
    return address
  })
  assert.deepEqual(owners.sort(), [first.address, second.address].sort())
  assert.equal(sends, 8)
  // A departure carries its old home and a second survey only inside this
  // browser. The two exploration messages still have identical fields.
  guests.set(first.address, settled)
  const depart = (mode) =>
    page.evaluate(
      ({ mode, home }) => {
        window.surveys = 0
        const origin = {
          playerId: home.id,
          guildId: home.guildId,
          planetId: mode === 'other' ? '2-88' : home.planetId,
          fleetId: home.fleetId,
          survey: async () => {
            window.surveys++
            return mode !== 'late'
          },
        }
        return api.submitOrderFor(
          home.id,
          { kind: 'explore', origin },
          mode === 'missing' ? {} : { stillAuthorized: () => true },
        )
      },
      { mode, home: settled },
    )
  await assert.rejects(depart('missing'), /My home changed/)
  await assert.rejects(depart('other'), /My home changed/)
  assert.equal(await page.evaluate(() => window.surveys), 0)
  await assert.rejects(depart('late'))
  assert.equal(await page.evaluate(() => window.surveys), 1)
  assert.equal(sends, 8)
  const initial = messages.slice(-2).find((msg) => {
    const reader = new BinaryReader(msg.value)
    reader.uint32()
    return reader.string() === first.address
  })
  assert.equal((await depart('named')).status, 'confirmed')
  assert.equal(await page.evaluate(() => window.surveys), 1)
  assert.equal(sends, 9)
  assert.equal(messages.at(-1).typeUrl, initial.typeUrl)
  assert.deepEqual(messages.at(-1).value, initial.value)
  // An infused generator needs its own fresh supply reading after preparation.
  // An unrelated recheck must never substitute for it or for the final veto.
  const rest = (mode) =>
    page.evaluate(
      async ([id, mode]) => {
        window.supplyChecks = 0
        let live = true
        return api.submitOrderFor(
          id,
          {
            kind: 'deactivate',
            structId: '5-20',
            verifySupply: async () => {
              window.supplyChecks++
              if (mode === 'revoked') live = false
              return mode !== 'changed'
            },
          },
          {
            stillAuthorized: mode === 'missing' ? undefined : () => live,
            recheckPosition: mode === 'override' ? async () => true : undefined,
          },
        )
      },
      [first.playerId, mode],
    )
  for (const mode of ['missing', 'override', 'changed', 'revoked']) {
    await assert.rejects(rest(mode), /supply changed|Position changed|order expired/)
    assert.equal(await page.evaluate(() => supplyChecks), mode === 'missing' || mode === 'override' ? 0 : 1)
    assert.equal(
      await page.evaluate((a) => localStorage.getItem('structs.echo.pending.' + a), first.address),
      null,
    )
    assert.equal(sends, 9)
  }
  assert.equal((await rest('ok')).status, 'confirmed')
  assert.equal(await page.evaluate(() => supplyChecks), 1)
  assert.equal(sends, 10)
  assert.equal(messages.at(-1).typeUrl, '/structs.structs.MsgStructDeactivate')
  const deactivate = new BinaryReader(messages.at(-1).value)
  assert.deepEqual(
    [deactivate.uint32(), deactivate.string(), deactivate.uint32(), deactivate.string()],
    [10, first.address, 18, '5-20'],
  )
  assert.equal(deactivate.pos, deactivate.len)
  await assert.rejects(
    page.evaluate(
      (id) =>
        api.submitOrderFor(
          id,
          {
            kind: 'infuse',
            structId: '5-20',
            microAlpha: '500000',
            verifySupply: async () => false,
          },
          { stillAuthorized: () => true },
        ),
      first.playerId,
    ),
    /Position changed/,
  )
  assert.equal(sends, 10)
  assert.equal(await page.evaluate((a) => localStorage.getItem('structs.echo.pending.' + a), first.address), null)
  await assert.rejects(issue({ kind: 'explore' }, second.playerId), /identity mismatch/)
  await page.evaluate(() => api.disconnectWallet())
  await assert.rejects(direct(first.playerId), /Connection closed/)
  await assert.rejects(direct(second.playerId), /Connection closed/)
  assert.deepEqual(unexpected, [])
})
