// Offline film of the playable opening. Build first so the web and film
// renderers share the same Space Grotesk font, art and sensory clock.
import { access, readdir, readFile, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import ts from 'typescript'

const path = (file) => fileURLToPath(new URL('../' + file, import.meta.url))
const audio = path('docs/awakening.wav')
await access(audio)
const fonts = await readdir(path('dist/assets'))
const filename = fonts.find((file) => /^space-grotesk-latin-wght-.*\.woff2$/.test(file))
if (!filename) throw Error('Build Manifold first to load Space Grotesk.')
const face = (await readFile(path('dist/assets/' + filename))).toString('base64')
async function compile(name) {
  return ts.transpileModule(await readFile(path('src/' + name + '.ts'), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
}
const [timing, art] = await Promise.all([compile('awakening-time'), compile('awakening-art')])
const lead = 3
const fps = 30
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  await page.route('**/*', (r) => r.abort())
  await page.addScriptTag({
    content: `
      ((exports) => { ${timing} })(window.clock = {});
      ((exports, require) => { ${art} })(window.light = {}, (name) => {
        if (name === './awakening-time') return window.clock;
        throw Error('Unexpected film dependency ' + name);
      });
    `,
  })
  const duration = await page.evaluate(
    async ({ face, lead, mark }) => {
      const { duration, captionAt, ease } = window.clock
      const { drawAwakening } = window.light
      if (!Number.isFinite(duration) || duration <= 0 || !drawAwakening) throw Error('Incomplete awakening')
      const font = new FontFace('Space', 'url(data:font/woff2;base64,' + face + ')', { weight: '300 700' })
      document.fonts.add(await font.load())
      const title = new Image()
      title.src = 'data:image/svg+xml;base64,' + mark
      await title.decode()
      const eye = document.createElement('canvas')
      eye.width = 1920
      eye.height = 1080
      const c = eye.getContext('2d', { alpha: false })
      const shade = c.createLinearGradient(0, 744, 0, 1080)
      shade.addColorStop(0, '#02050900')
      shade.addColorStop(0.53, '#020509cf')
      shade.addColorStop(1, '#020509ee')
      function lettering(text, y, size, tracking, opacity, ink = '#fffaf0') {
        c.save()
        c.globalAlpha = opacity
        c.fillStyle = ink
        c.font = '300 ' + size + 'px Space'
        c.textAlign = 'center'
        c.letterSpacing = tracking + 'px'
        c.shadowBlur = 14
        c.shadowColor = '#020509'
        c.fillText(text, 960 + tracking / 2, y)
        c.restore()
      }
      window.draw = (frameTime) => {
        // Advance through negative time on the title so every filament
        // arrives at exactly the pose of the first frame of the awakening.
        const t = frameTime - lead
        drawAwakening(eye, t, t < 0)
        c.save()
        c.globalAlpha = 1
        if (t < 0) {
          const fade = ease((-t - 0.14) / 0.63)
          c.globalAlpha = fade * ease(frameTime / 0.55)
          c.drawImage(title, 684, 421, 552, 54)
          c.globalAlpha = 1
          lettering('How many of you are you?', 547, 34, 1.4, fade * ease((frameTime - 0.32) / 0.69), '#d2eae6')
        } else {
          const words = captionAt(t)
          const closing = ease((t - duration + 2.68) / 0.92) * ease((duration - t) / 0.66)
          const opacity = words ? ease((t - words.start) / 0.31) * ease((words.end - t) / 0.38) : 0
          c.globalAlpha = Math.max(opacity, closing)
          c.fillStyle = shade
          c.fillRect(0, 744, 1920, 336)
          if (words) lettering(words.words, 921, 49, 0.5, opacity)
          if (closing) lettering('manifold.you', 921, 27, 3.2, closing, '#ddf8f2')
        }
        if (frameTime < 0.42) {
          c.globalAlpha = 1 - ease(frameTime / 0.42)
          c.fillStyle = '#020509'
          c.fillRect(0, 0, 1920, 1080)
        }
        c.restore()
        return eye.toDataURL('image/jpeg', 0.96).split(',')[1]
      }
      window.poster = () => {
        window.draw(1.3)
        const card = document.createElement('canvas')
        card.width = 1200
        card.height = 630
        card.getContext('2d').drawImage(eye, 0, 36, 1920, 1008, 0, 0, 1200, 630)
        return card.toDataURL('image/jpeg', 0.95).split(',')[1]
      }
      return duration + lead
    },
    { face, lead, mark: (await readFile(path('public/manifold.svg'))).toString('base64') },
  )
  await writeFile(path('public/manifold.jpg'), Buffer.from(await page.evaluate(() => window.poster()), 'base64'))
  const encoder = spawn(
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
      audio,
      '-c:v',
      'libx264',
      '-crf',
      '20',
      '-preset',
      'fast',
      '-threads',
      '5',
      '-pix_fmt',
      'yuv420p',
      '-af',
      'adelay=' + lead * 1000 + ':all=1',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-movflags',
      '+faststart',
      '-t',
      String(duration),
      path('docs/manifold.mp4'),
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const done = once(encoder, 'close')
  try {
    for (let frame = 0; frame < duration * fps; frame++) {
      const jpeg = await page.evaluate((t) => window.draw(t), frame / fps)
      if (!encoder.stdin.write(Buffer.from(jpeg, 'base64'))) await once(encoder.stdin, 'drain')
      if (frame % 120 === 0) console.log(frame + '/' + duration * fps)
    }
  } finally {
    encoder.stdin.end()
  }
  const [code] = await done
  if (code !== 0) throw Error('Could not encode Manifold.')
} finally {
  await browser.close()
}
