import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { build } from 'vite'

// Real MP3s and Web Audio, a silent output, invented observations and no
// accounts. Every request is intercepted, including fonts and both takes.
const entry = 'src/accord.tsx'
const scene = `
 import {createRoot} from 'react-dom/client'
 import {MindContext} from './model'
 import './style.css'
 import './becoming.css'
 const root=createRoot(document.getElementById('app'))
 const gate={speaking:false,blocked:0,defer:0}
 const h={active:true,relayGate:gate,mix:{pitch:1,width:1,level:.4},enable(){throw Error('Unexpected unmute')}}
 const t=window.t={h,air:false,gate}
 const m={identities:[],state:{bodies:{},bodyStatus:{}},conductor:{},hearing:h,
   issue(){throw Error('Unexpected movement')}, open(){throw Error('Unexpected navigation')}}
 t.draw=()=>root.render(<MindContext.Provider value={{...m}}>
   <div className="becoming be-still"><div className="be-top">MANIFOLD</div>
     <div className="be-scroll"><Accord quiet/></div>
   </div>
 </MindContext.Provider>)
 const tick=window.setTimeout.bind(window)
 window.setTimeout=(f,ms,...args)=>tick(f,[3800,9400].includes(ms)?350:ms,...args)
 t.draw()
`
const observations = `
 export * from './accord-sensor'
 let height=0
 export async function observe(a,b){
   const at=Date.now()
   height++
   function side(id,index,layer){
     const fleet='9-'+index, ship='5-'+index
     return {id,name:index===1?'North':'Gale',world:'2-'+index,guild:'0-'+index,fleet,ship,
       fleetHome:true,visitor:false,margin:50,contact:{at,height,layer,there:false,owner:id,fleet,ship,position:'2-'+index}}
   }
   return {at,height,near:side(a,1,'land'),far:side(b,2,window.t.air?'air':'land')}
 }
`
const hearing = `
 const ctx=new AudioContext({sampleRate:48000})
 const outer=ctx.createGain()
 outer.gain.value=0
 outer.connect(ctx.destination)
 const q=window.q={starts:[],stops:0,held:false}
 const create=ctx.createBufferSource.bind(ctx)
 ctx.createBufferSource=()=>{
   const node=create()
   const start=node.start.bind(node),stop=node.stop.bind(node),connect=node.connect.bind(node)
   let gain
   node.connect=target=>{gain=target;return connect(target)}
   node.start=(...args)=>{
     q.starts.push({gain,args,channels:node.buffer.numberOfChannels,duration:node.buffer.duration})
     return start(...args)
   }
   node.stop=()=>{ q.stops++;return stop() }
   return node
 }
 export const sound={ctx,outer,holdBreath(value){q.held=value}}
`

async function room(t) {
  const result = await build({
    configFile: false,
    base: './',
    logLevel: 'error',
    plugins: [
      {
        name: 'listen-only',
        enforce: 'pre',
        resolveId(src, importer) {
          if (src === './accord-sensor' && importer?.endsWith('/' + entry))
            return importer.replace('accord.tsx', 'synthetic-pair.ts')
        },
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + scene
          if (id.endsWith('/synthetic-pair.ts')) return observations
          if (id.endsWith('/src/hearing.ts')) return hearing
          if (id.endsWith('/src/other-sound.ts'))
            return 'export const tide=2.719; export class RemoteVoice {play(){} close(){} level(){} rest(){}}'
          if (id.endsWith('/src/orders.ts'))
            return 'export function submitOrderFor(){throw Error("Unexpected order")} export const guildRead=submitOrderFor,conductRelay=submitOrderFor,followUnresolved=submitOrderFor'
        },
      },
    ],
    build: { target: 'es2022', write: false, copyPublicDir: false, rollupOptions: { input: entry } },
  })
  const files = [result].flat().flatMap((r) => r.output)
  const tracks = files.filter((f) => f.fileName.endsWith('.mp3'))
  assert.equal(tracks.length, 2)
  for (const name of ['one-call', 'one-answer']) {
    const file = tracks.find((f) => f.fileName.includes(name))
    assert.ok(readFileSync('docs/' + name + '.mp3').equals(Buffer.from(file.source)))
  }
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const errors = [],
    takes = []
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  const p = await browser.newPage({
    viewport: { width: 320, height: 690 },
    serviceWorkers: 'block',
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  p.on('pageerror', (e) => errors.push(e.message))
  const site = 'https://between.invalid'
  await p.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await p.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (url.origin === site && r.request().method() === 'GET') {
      if (url.pathname === '/') {
        const css = files.find((f) => f.fileName.endsWith('.css'))
        const js = files.find((f) => f.isEntry)
        return r.fulfill({
          contentType: 'text/html',
          body:
            '<!DOCTYPE html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="' +
            css.fileName +
            '"><div id="app"></div><script type="module" src="' +
            js.fileName +
            '"></script>',
        })
      }
      const file = files.find((f) => '/' + f.fileName === url.pathname)
      if (file) {
        const ext = file.fileName.split('.').at(-1)
        if (ext === 'mp3') takes.push(file.fileName)
        const contentType = {
          mp3: 'audio/mpeg',
          css: 'text/css',
          js: 'application/javascript',
          woff2: 'font/woff2',
          woff: 'font/woff',
        }[ext]
        return r.fulfill({ contentType, body: file.code ?? Buffer.from(file.source) })
      }
      if (['/art/veil.webp', '/favicon.ico'].includes(url.pathname)) return r.fulfill({ status: 204 })
    }
    errors.push(url.pathname)
    return r.abort()
  })
  p.setDefaultTimeout(6000)
  await p.goto(site)
  return { p, takes }
}

test('one playhead carries two actual stereo perspectives, and gives way to the living pair', async (t) => {
  const { p, takes } = await room(t)
  const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  const door = button(/Between us/)
  const card = p.getByRole('region', { name: 'Between us recording' })
  const lens = p.getByLabel('Mix Morrow and Cinder'),
    head = p.getByLabel('Seek recording')
  const starts = () =>
    p.evaluate(() =>
      q.starts.map(({ args, channels, duration, gain }) => ({
        args,
        channels,
        duration,
        volume: gain.gain.value,
      })),
    )
  const silent = () => p.waitForFunction(() => !q.held && !t.gate.cut && q.stops === q.starts.length)
  const play = async () => {
    await button('Play').tap()
    await button('Pause').waitFor()
  }
  const fit = async () =>
    assert.ok(
      await card.evaluate((el) =>
        [el, ...el.querySelectorAll('button,input')].every((child) => {
          const b = child.getBoundingClientRect()
          return (
            b.left >= 0 && b.right <= innerWidth && child.scrollWidth <= child.clientWidth + 1 && b.height >= 44
          )
        }),
      ),
    )
  const preview = async (name) => {
    if (process.env.BETWEEN_PREVIEW)
      await card.screenshot({ path: process.env.BETWEEN_PREVIEW + '/' + name + '.png' })
  }
  if (process.env.BETWEEN_PREVIEW)
    await p.locator('.ab-doors').screenshot({ path: process.env.BETWEEN_PREVIEW + '/doors.png' })
  await door.tap()
  await fit()
  await preview('before')
  await head.press('End')
  await p.getByText('19:41:20 UTC').waitFor()
  await head.press('Home')
  assert.deepEqual(takes, [])
  assert.deepEqual(await starts(), [])
  await play()
  assert.equal(new Set(takes).size, 2)
  const [a, b] = await starts()
  assert.deepEqual(a.args, b.args)
  assert.deepEqual([a.channels, b.channels], [2, 2])
  assert.deepEqual([a.volume, b.volume], [1, 0])
  assert.ok(Math.abs(a.duration - 33.37) < 0.12 && Math.abs(a.duration - b.duration) < 0.04)
  await button('Both').tap()
  await p.waitForFunction(() => q.starts.every(({ gain }) => Math.abs(gain.gain.value - 0.5) < 0.01))
  await button(/B Cinder/).tap()
  await lens.press('ArrowLeft')
  assert.equal(await lens.getAttribute('aria-valuetext'), '1% Morrow, 99% Cinder')
  await p.waitForFunction(() => q.starts[1].gain.gain.value > 0.98)
  assert.equal((await starts()).length, 2)
  await button('Pause').tap()
  await silent()
  const jump = async (seconds) =>
    head.evaluate((el, n) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(n))
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, seconds)
  await jump(13)
  await p.getByText('19:40:59 UTC').waitFor()
  await preview('answer')
  await fit()
  await play()
  const resumed = await starts()
  assert.deepEqual(resumed[2].args, resumed[3].args)
  assert.equal(resumed[2].args[1], 13)
  await jump(16.9)
  await p.getByText('19:41:03 UTC').waitFor()
  await p.evaluate(() => t.gate.cut())
  await silent()
  // Guided and manual ears both use the original sources. The automatic
  // fades align to Web Audio even with the reduced UI refresh rate.
  await button('Follow').tap()
  await fit()
  await jump(10.5)
  await play()
  const count = (await starts()).length
  const view = (n) => p.waitForFunction((n) => q.starts.at(-1).gain.gain.value === n, n)
  await view(0)
  await view(1)
  assert.equal((await starts()).length, count)
  await preview('follow')
  await jump(22.8)
  await view(0)
  await view(1)
  await jump(23)
  await button('Both').tap()
  assert.equal(await button('Follow').getAttribute('aria-pressed'), 'false')
  await p.waitForFunction(() => q.starts.at(-1).gain.context.currentTime - q.starts.at(-1).args[0] > 1.85)
  await view(0.5)
  await button('Pause').click()
  await p.setViewportSize({ width: 1240, height: 920 })
  await button('Both').click()
  await fit()
  await preview('both')
  await jump(32.2)
  await play()
  await button('Replay').waitFor()
  await silent()
  assert.equal(takes.length, 2)
  await button('Replay').click()
  await button('Pause').waitFor()
  await p.evaluate(() => {
    t.h.active = false
    t.draw()
  })
  await silent()
  assert.equal(await button('Play').isDisabled(), true)
  await p.evaluate(() => {
    t.h.active = true
    t.draw()
  })
  await play()
  await p.evaluate(() => {
    t.h.scanning = true
    t.draw()
  })
  await silent()
  await p.evaluate(() => {
    t.h.scanning = false
    t.h.mix.still = true
    t.draw()
  })
  await p.getByText('Leave stillness to listen.').waitFor()
  assert.equal(await button('Play').isDisabled(), true)
  await p.evaluate(() => {
    t.h.mix.still = false
    t.draw()
  })
  await play()
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await silent()
  await play()
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await silent()
  await p.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await play()
  await p.evaluate(() => {
    t.h.caption = { priority: 95 }
    t.draw()
  })
  await silent()
  await p.evaluate(() => {
    t.h.caption = null
    t.draw()
  })
  await play()
  await button('Hear both').click()
  await card.waitFor({ state: 'detached' })
  await silent()
  assert.equal(await door.count(), 0)
  await button('Stop listening').click()
  await door.click()
  await play()
  await p.evaluate(() => {
    t.air = true
  })
  await card.waitFor({ state: 'detached' })
  await silent()
  await p.evaluate(() => {
    t.air = false
  })
  await door.click()
  await play()
  await button('Rehearse the rhythm').click()
  await card.waitFor({ state: 'detached' })
  await silent()
  await button('End rehearsal').click()
  await door.click()
  const before = (await starts()).length
  await p.route('**/*.mp3', (r) => r.abort())
  await button('Play').click()
  await p.getByText(/I need both recordings/).waitFor()
  await silent()
  assert.equal((await starts()).length, before)
  await p.unroute('**/*.mp3')
  // Leaving while decoding cannot revive the recording. Hold both
  // completions in the isolated browser until the player has closed.
  await p.evaluate(() => {
    const decode = AudioContext.prototype.decodeAudioData
    t.wait = []
    AudioContext.prototype.decodeAudioData = async function (...args) {
      const data = await decode.apply(this, args)
      await new Promise((resolve) => t.wait.push(resolve))
      return data
    }
    t.release = () => {
      AudioContext.prototype.decodeAudioData = decode
      t.wait.forEach((resolve) => resolve())
    }
  })
  await button('Play').click()
  await p.waitForFunction(() => t.wait.length === 2)
  await button('Close recording').click()
  await p.evaluate(() => t.release())
  await silent()
  assert.equal((await starts()).length, before)
  await door.click()
  await play()
  await lens.press('Escape')
  await silent()
  assert.ok(await door.evaluate((el) => document.activeElement === el))
  await door.click()
  await play()
  await button('Meet').click()
  await silent()
  assert.equal(await card.count(), 0)
})
