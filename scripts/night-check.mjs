// Explicit offline Playwright integration check. The application, storage
// and user data directory are synthetic. The normal launcher never runs.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as pause } from 'node:timers/promises'
import { snapshot, launchNight } from './night-browser.mjs'
import { checkpoint, dreamPage, runWatch } from './night-companion.mjs'

const temp = await mkdtemp(join(tmpdir(), 'manifold-synthetic-night-'))
const profile = join(temp, 'test-profile')
const assets = join(temp, 'assets')
let session
try {
  await mkdir(join(profile, 'Default'), { recursive: true })
  await mkdir(assets)
  await writeFile(
    join(assets, 'index.html'),
    `<!doctype html><meta charset="utf-8">
    <style>.dm-kicker{text-transform:uppercase}</style>
    <div class="dream" data-phase="evening">
      <div class="dm-kicker"> 33 / 33 in reach · My hands</div>
      <select aria-label="Dream duration"><option value="480">8 hours</option><option value="60">1 hour</option></select>
      <button>Work &amp; dream</button>
    </div>
    <script src="./test.js"></script>`,
  )
  await writeFile(
    join(assets, 'test.js'),
    `
    const key='echo.dream.v1.1-9'
    const field=document.querySelector('.dream')
    const button=field.querySelector('button')
    const change=(title,click)=>{button.innerText=title;button.onclick=click}
    let log
    button.onclick=()=>{
      const now=Date.now()
      log={started:now,last:now,until:now+Number(field.querySelector('select').value)*60000,working:true,public:false,
        interrupted:false,suspensions:0,discarded:0,moments:[{detail:'test only'}],
        hands:Array.from({length:33},()=>({live:true,state:'rest',load:75,capacity:600,evidence:{powerKnown:true},totals:{mine:0,refine:0,builds:0,gaps:0}}))}
      field.dataset.phase='night'
      localStorage.setItem(key,JSON.stringify(log))
      change('Go dark',()=>change('Reveal Dreaming',()=>change('Wake now',()=>{
        log.ended=log.last=Date.now()
        log.hands[32].totals.mine++
        localStorage.setItem(key,JSON.stringify(log))
        field.dataset.phase='dawn'
        button.remove()
      })))
    }
  `,
  )
  const serve = await snapshot(assets)
  const route = (r) =>
    new URL(r.request().url()).origin === 'http://127.0.0.1:5173' ? serve(r) : r.abort('blockedbyclient')
  session = await launchNight(profile, route)
  assert.equal(await dreamPage(session.page).ready(), 33)
  const states = []
  const since = Date.now()
  await runWatch(dreamPage(session.page, true), {
    minutes: 60,
    stopped: async () => states.includes('dreaming'),
    hold: async () => {},
    report: async (state, record) => {
      if (state === 'dreaming') assert.equal(record?.field[32].watts, 525)
      states.push(state)
    },
    pause: () => pause(50),
  })
  assert.deepEqual(states, ['waiting', 'dreaming', 'stopped'])
  await session.close()
  session = null
  // The ordinary morning view must be able to reopen the very same origin.
  session = await launchNight(profile, route)
  const saved = await session.page.evaluate(checkpoint, since)
  assert.equal(saved.hands, 33)
  assert.equal(saved.field, undefined)
  assert.equal(saved.mine, 1)
  assert.equal(saved.until - saved.started, 3_600_000)
  assert.ok(saved.ended <= saved.until)
  console.log('Synthetic Dream saved 33 hands, woke early and reopened from the isolated profile.')
} finally {
  await session?.close()
  await rm(temp, { force: true, recursive: true })
}
