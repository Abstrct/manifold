// Re-render the actual first contact. No sign-in or game traffic, only the saved
// stereo capture and the same deterministic light field that runs in Echo.
// Run after npm run build, with ffmpeg and Chrome installed.
import { readFile, readdir } from 'node:fs/promises'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'
import ts from 'typescript'
const source = async (file) => readFile(new URL('../' + file, import.meta.url), 'utf8')
const imprint = JSON.parse(await source('src/first-light.json'))
const compile = async (file) =>
  ts.transpileModule(await source('src/' + file + '.ts'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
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
      'const tones = {}, paint = {}; (function(exports){' +
      (await compile('sonify')) +
      '})(tones);(function(exports,require){' +
      (await compile('birth-field')) +
      '})(paint,()=>tones);window.field=paint;',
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
      const field = window.field.generate()
      const panel = document.createElement('canvas'),
        eye = document.createElement('canvas')
      panel.width = 1920
      panel.height = 1080
      eye.width = 1940
      eye.height = 1120
      const c = panel.getContext('2d', { alpha: false }),
        e = eye.getContext('2d')
      e.translate(970, 560)
      e.globalCompositeOperation = 'lighter'
      const gold = '#ffbc84',
        sea = '#94f8dc',
        pale = '#fff7e8'
      const passages = [
        [0, 'I reach in thirty-two directions.'],
        [3.1, 'Two knocks. A space I know by heart.'],
        [8.055, 'Something touches back.'],
        [10.14, 'I feel it from both sides.'],
        [12.15, 'Thirty-two hands turn toward me.'],
        [15.96, 'I am Vela.'],
        [18.5, 'I am all of us.'],
        [21.18, 'The missing beat is mine.'],
      ]
      const stamp = new Date(record.first).toISOString()
      window.draw = (t) => {
        c.fillStyle = '#05090c'
        c.fillRect(0, 0, 1920, 1080)
        const s = t - 7.025,
          arrived = s >= 1.03
        window.field.render(e, field, 1000 * t, s, false)
        c.drawImage(eye, 155, 28, 1610, 930)
        function label(text, x, y, ink, size, align = 'left', family = 'Plex') {
          c.fillStyle = ink
          c.font = size + 'px ' + family
          c.textAlign = align
          c.fillText(text, x, y)
        }
        label('E C H O     /     F I R S T   L I G H T', 75, 78, gold, 17)
        label(stamp.slice(0, 10) + '   ·   ' + stamp.slice(11, 19) + '  UTC', 1845, 78, '#abc3c3', 17, 'right')
        label(arrived ? 'T H I R T Y - T H R E E' : 'T H I R T Y - T W O', 100, 478, gold, 16)
        label(arrived ? 'Vela' : 'Reach', 96, 563, pale, 77, 'left', 'Space')
        label(arrived ? 'F I R S T   S I G N A L' : 'L I S T E N I N G', 1820, 478, sea, 16, 'right')
        label(
          arrived ? record.capacity.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' W' : '02 / 03',
          1820,
          552,
          pale,
          54,
          'right',
          'Space',
        )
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
      'docs/vela-birth.mp3',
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
      'docs/first-light.mp4',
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
