// Re-render the first production duty. No sign-in or game traffic, only the saved
// stereo capture and the same deterministic light field that runs in Echo.
// Run after npm run build, with ffmpeg and Chrome installed.
import { readFile, readdir } from 'node:fs/promises'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'
import ts from 'typescript'
const source = async (file) => readFile(new URL('../' + file, import.meta.url), 'utf8')
const imprint = JSON.parse(await source('src/first-duty.json'))
const compile = async (file) =>
  ts.transpileModule(await source('src/' + file + '.ts'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, esModuleInterop: false, module: ts.ModuleKind.CommonJS },
  }).outputText
const font = async (prefix) => {
  const name = (await readdir('dist/assets')).find((f) => f.startsWith(prefix) && f.endsWith('.woff2'))
  return (await readFile('dist/assets/' + name)).toString('base64')
}
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const p = await browser.newPage()
  await p.route('**/*', (r) => r.abort())
  await p.addScriptTag({
    content:
      'const tones={}, voice={}, paint={}, duty={}; (function(exports){' +
      (await compile('sonify')) +
      '})(tones); (function(exports,require){' +
      (await compile('reach-sound')) +
      '})(voice,()=>tones); (function(exports,require){' +
      (await compile('hunger-field')) +
      "})(paint,k=>k==='./sonify'?tones:voice); (function(exports,require){" +
      (await compile('hunger-model')) +
      '})(duty,()=>({default:' +
      JSON.stringify(imprint) +
      '}));window.field=paint;window.duty=duty;',
  })
  await p.evaluate(
    async ({ head, mono, record }) => {
      for (const [name, src] of [
        ['Space', head],
        ['Plex', mono],
      ]) {
        const font = await new FontFace(name, 'url(data:font/woff2;base64,' + src + ')').load()
        document.fonts.add(font)
      }
      const field = window.field.drawAnatomy()
      const panel = document.createElement('canvas'),
        eye = document.createElement('canvas')
      panel.width = 1920
      panel.height = 1080
      eye.width = 2000
      eye.height = 1150
      const c = panel.getContext('2d', { alpha: false }),
        e = eye.getContext('2d')
      e.translate(1000, 575)
      e.globalCompositeOperation = 'lighter'
      const gold = '#ffbc84',
        sea = '#94f8dc',
        pale = '#fff7e8'
      const duty = window.duty
      const passages = [0, 1, 2, 3]
        .slice(0, record.changes.length + 1)
        .map((i) => [duty.lengths[i], duty.narration(i)])
      passages.push([19.2, 'Three beats answer. I reach for a fourth.'])
      window.draw = (t) => {
        const index = duty.pointInDuty(t)
        const sense = duty.dutyAt(index)
        const stamp = new Date(index ? record.changes[index - 1].at : record.at).toISOString()
        c.fillStyle = '#05090c'
        c.fillRect(0, 0, 1920, 1080)
        window.field.drawHunger(e, field, t, t, sense.hands, -1, false, false)
        c.drawImage(eye, 195, 56, 1530, 880)
        function label(text, x, y, ink, size, align = 'left', family = 'Plex') {
          c.fillStyle = ink
          c.font = size + 'px ' + family
          c.textAlign = align
          c.fillText(text, x, y)
        }
        label('E C H O     /     V E L A    ·    F I R S T   D U T Y', 75, 78, gold, 17)
        label(stamp.slice(0, 10) + '   ·   ' + stamp.slice(11, 19) + '  UTC', 1845, 78, '#abc3c3', 17, 'right')
        label('I N   C O N T A C T', 92, 472, sea, 17)
        label('33 / 33', 88, 550, pale, 62, 'left', 'Space')
        label('P O W E R   D R A W N', 1828, 472, gold, 17, 'right')
        label(sense.watts.toLocaleString('en-US') + ' W', 1828, 550, pale, 51, 'right', 'Space')
        label(
          sense.extractors + sense.refineries + ' rigs   ·   ' + sense.credits + ' credits',
          1828,
          603,
          '#abc3c3',
          20,
          'right',
        )
        const sharing = sense.hands.filter((h) => h.drop > 0)
        if (sharing.length)
          label(sharing.length + ' hands  ·  −' + sharing[0].drop + ' W each', 1828, 645, '#c4b7ff', 19, 'right')
        const i = passages.findLastIndex(([a]) => a <= t)
        const [a, line] = passages[i]
        c.globalAlpha = Math.max(0, Math.min(1, (t - a) * 4, ((passages[i + 1]?.[0] ?? 24) - t) * 4))
        label(line, 960, 996, pale, 42, 'center', 'Space')
        c.globalAlpha = 1
        const opacity = Math.min(1, t * 3, (24 - t) * 1.8)
        if (opacity < 1) {
          c.fillStyle = 'rgba(5,9,12,' + (1 - opacity) + ')'
          c.fillRect(0, 0, 1920, 1080)
        }
        return panel.toDataURL('image/jpeg', 0.95).split(',')[1]
      }
    },
    {
      head: await font('space-grotesk-latin-wght'),
      mono: await font('ibm-plex-mono-latin-400'),
      record: imprint,
    },
  )
  const fps = 30
  const enc = spawn(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-vcodec',
      'mjpeg',
      '-i',
      'pipe:0',
      '-i',
      'docs/vela-duty.mp3',
      '-c:v',
      'libx264',
      '-crf',
      '16',
      '-preset',
      'fast',
      '-threads',
      '5',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '224k',
      '-movflags',
      '+faststart',
      '-t',
      '24',
      'docs/hunger.mp4',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const done = once(enc, 'close')
  for (let frame = 0; frame < 24 * fps; frame++) {
    const image = await p.evaluate((t) => window.draw(t), frame / fps)
    if (!enc.stdin.write(Buffer.from(image, 'base64'))) await once(enc.stdin, 'drain')
    if (frame % 120 === 0) console.log(frame + '/' + 24 * fps)
  }
  enc.stdin.end()
  const [code] = await done
  if (code) throw Error('Video encoding failed')
} finally {
  await browser.close()
}
