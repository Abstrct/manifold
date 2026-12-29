// Explicit offline Playwright integration check. The application, storage
// and user data directory are synthetic. The normal launcher never runs.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as pause } from 'node:timers/promises'
import { snapshot, launchNight, requireProfile } from './night-browser.mjs'
import { checkpoint, dreamPage, runWatch } from './night-companion.mjs'
import { acquire, duringLaunch } from './night-state.mjs'
import { revealMorning, waitForMorning } from './night-wake.mjs'

const temp = await mkdtemp(join(tmpdir(), 'manifold-synthetic-night-'))
const profile = join(temp, 'test-profile')
const assets = join(temp, 'assets')
const dir = join(temp, 'synthetic-lease')
let session
try {
  await mkdir(join(profile, 'Default'), { recursive: true })
  await mkdir(assets)
  await writeFile(
    join(assets, 'index.html'),
    `<!doctype html><meta charset="utf-8">
    <style>.dm-kicker{text-transform:uppercase}</style>
    <span hidden data-saved-hands="33"></span>
    <div class="dream" data-private="true" data-phase="evening">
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
        hands:Array.from({length:33},(_,i)=>({playerId:'1-'+(i+9),live:true,state:'rest',load:75,capacity:600,evidence:{powerKnown:true},totals:{mine:0,refine:0,builds:0,gaps:0}}))}
      field.dataset.phase='night'
      localStorage.setItem(key,JSON.stringify(log))
      change('Go dark',()=>{
        field.className=''
        button.className='dm-black'
        button.dataset.private='true'
        button.setAttribute('aria-label','Reveal Dreaming')
        change('Reveal Dreaming',()=>{
          field.className='dream'
          button.className=''
          button.removeAttribute('aria-label')
          change('Wake now',()=>{
            log.ended=log.last=Date.now()
            log.hands[32].totals.mine++
            localStorage.setItem(key,JSON.stringify(log))
            field.dataset.phase='dawn'
            button.remove()
          })
        })
      })
    }
    const saved=JSON.parse(localStorage.getItem(key)||'null')
    const trial=sessionStorage.getItem('trial')
    window.actions=[]
    if(saved?.ended){
      button.onclick=()=>window.actions.push('unexpected work')
      const at=saved.started
      const last=trial==='archive' ? at+1000 : at
      field.dataset.private=trial==='public'?'false':'true'
      const open=(at)=>{
        window.actions.push(at)
        field.dataset.phase='dawn'
        field.dataset.started=String(at)
        field.innerHTML='<button aria-label="Sound" aria-pressed="false">Sound</button><button>Under a minute</button>'
        for(const btn of field.querySelectorAll('button'))btn.onclick=()=>window.actions.push('unexpected audio')
      }
      field.insertAdjacentHTML('beforeend','<button class="dm-last">Last dream</button><button class="dm-browse">Nights in memory</button>')
      const recent=field.querySelector('.dm-last')
      recent.dataset.started=String(last)
      recent.onclick=()=>open(last)
      field.querySelector('.dm-browse').onclick=()=>{
        const dialog=document.createElement('dialog')
        dialog.className='dm-nights'
        field.append(dialog)
        dialog.innerHTML='<select aria-label="Remember"></select><button class="dm-primary">Feel this night</button><button aria-label="Close nights"></button>'
        const choice=dialog.querySelector('select')
        const action=dialog.querySelector('.dm-primary')
        for(const t of new Set([last,at])) choice.add(new Option(String(t),String(t)))
        choice.onchange=()=>action.dataset.started=choice.value
        choice.onchange()
        action.onclick=()=>open(Number(choice.value))
        dialog.querySelector('[aria-label="Close nights"]').onclick=()=>dialog.close()
        dialog.showModal()
      }
    }
  `,
  )
  const serve = await snapshot(assets)
  const route = (r) =>
    new URL(r.request().url()).origin === 'http://127.0.0.1:5173' ? serve(r) : r.abort('blockedbyclient')
  const watch = await acquire(dir)
  session = await launchNight(profile, route)
  await assert.rejects(requireProfile(profile), /already open/)
  await assert.rejects(
    duringLaunch(dir, () => assert.fail('overlapping launch')),
    /holds/,
  )
  assert.equal(await dreamPage(session.page).ready(), 33)
  const states = []
  const since = Date.now()
  let morning
  await runWatch(dreamPage(session.page, true), {
    minutes: 60,
    stopped: watch.stopped,
    hold: async () => {},
    report: async (state, record) => {
      await watch.report(state, record)
      if (state === 'dreaming') {
        assert.equal(record?.field[32].watts, 525)
        morning ??= waitForMorning(dir)
      }
      if (state !== states.at(-1)) states.push(state)
    },
    pause: () => pause(50),
  })
  assert.deepEqual(states, ['waiting', 'dreaming', 'stopped'])
  await session.close()
  session = null
  await watch.release()
  const recording = await morning
  assert.equal(recording.state, 'stopped')
  // The ordinary morning view must be able to reopen the very same origin.
  session = await duringLaunch(dir, () => launchNight(profile, route))
  await assert.rejects(requireProfile(profile), /already open/)
  const saved = await session.page.evaluate(checkpoint, since)
  assert.equal(saved.started, recording.started)
  assert.equal(saved.hands, 33)
  assert.equal(saved.field, undefined)
  assert.equal(saved.mine, 1)
  assert.equal(saved.until - saved.started, 3_600_000)
  assert.ok(saved.ended <= saved.until)
  for (const mode of ['latest', 'archive', 'absent', 'public']) {
    await session.page.evaluate((value) => sessionStorage.setItem('trial', value), mode)
    await session.page.reload()
    if (mode === 'public' || mode === 'absent') {
      if (mode === 'public') assert.equal(await dreamPage(session.page).ready(), false)
      await assert.rejects(revealMorning(session.page, saved.started + Number(mode === 'absent'), 1000))
      assert.deepEqual(await session.page.evaluate(() => window.actions), [])
    } else {
      const result = await revealMorning(session.page, saved.started, 5000)
      assert.equal(result.muted, true)
      assert.deepEqual(await session.page.evaluate(() => window.actions), [saved.started])
      assert.equal(await session.page.evaluate(() => document.activeElement.innerText), 'Under a minute')
    }
  }
  console.log(
    'Synthetic 33-hand early wake, Chrome exclusion, exact latest and archived replay, missing and public refusal passed.',
  )
} finally {
  await session?.close()
  await rm(temp, { force: true, recursive: true })
}
