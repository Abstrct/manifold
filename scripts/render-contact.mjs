// Re-render First Contact offline after npm run build. Chrome draws the same
// field as the playable memory. ffmpeg muxes the recorded stereo performance.
import { readFile, readdir, access } from 'node:fs/promises'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import ts from 'typescript'

const path = (file) => fileURLToPath(new URL('../' + file, import.meta.url))
const tape = JSON.parse(await readFile(path('src/contact-record.json'), 'utf8'))
const [send, visit, leave, clear] = ['call', 'visitor', 'return', 'clear'].map(
  (signal) => tape.events.find((e) => e.signal === signal)?.time,
)
const duration = 34
const fps = 30
const cycle = 3.84
if (
  tape.hands.length !== 33 ||
  !tape.hands.every((h, i) => h.slot === i && h.state !== 'lost') ||
  !(cycle * 2 <= send && send < visit && visit + 5.8 < leave && leave < clear && clear < duration)
)
  throw Error('First Contact requires the complete 33-hand encounter')
const audio = path('docs/first-contact.mp3')
await access(audio)
const assets = await readdir(path('dist/assets'))
async function font(prefix) {
  const file = assets.find((name) => name.startsWith(prefix) && name.endsWith('.woff2'))
  if (!file) throw Error('Build Echo first to load ' + prefix)
  return (await readFile(path('dist/assets/' + file))).toString('base64')
}
const field = ts.transpileModule(await readFile(path('src/other-field.ts'), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  await page.route('**/*', (route) => route.abort())
  await page.addScriptTag({ content: '(function(exports){' + field + '})(window.field={})' })
  await page.evaluate(
    async ({ head, mono, hands, send, visit, leave, clear, cycle, duration }) => {
      for (const [name, src] of [
        ['Space', head],
        ['Plex', mono],
      ]) {
        document.fonts.add(await new FontFace(name, 'url(data:font/woff2;base64,' + src + ')').load())
      }
      const panel = document.createElement('canvas')
      const eye = document.createElement('canvas')
      panel.width = eye.width = 1920
      panel.height = eye.height = 1080
      const c = panel.getContext('2d', { alpha: false })
      const ink = '#03080d',
        self = '#95f8dd',
        other = '#ffbb89',
        paper = '#fff8e9',
        dim = '#abc1c9'
      const shade = c.createLinearGradient(0, 0, 0, 1080)
      for (const [stop, alpha] of [
        [0, 0.97],
        [0.1, 0.68],
        [0.23, 0],
        [0.77, 0],
        [0.91, 0.71],
        [1, 0.98],
      ]) {
        shade.addColorStop(stop, 'rgba(3,8,13,' + alpha + ')')
      }
      const hold = visit + 1,
        resume = visit + 5.8
      const lines = [
        [0, 'I reach in thirty-three directions.'],
        [cycle, 'I imagine a thirty-fourth hand.'],
        [send, 'Through Vela, I call.'],
        [visit, ''],
        [hold, 'I hold my breath.'],
        [hold + 2.2, 'Iris keeps breathing.'],
        [resume, 'I begin again.'],
        [resume + 3.3, 'Two rhythms in one orbit.'],
        [leave, 'I feel Iris leave.'],
        [clear, 'Vela touches ground.'],
        [clear + 2.5, 'I still have thirty-three hands.'],
      ]
      function label(text, x, y, color, size, align = 'center', face = 'Plex') {
        c.font = size + 'px ' + face
        c.textAlign = align
        c.fillStyle = color
        c.fillText(text, x, y)
      }
      // Time runs left to right in both signatures. The fourth local beat
      // stays hollow outside the single imagined cycle, even during a visit.
      function signature(x, phase, edges, color, active, vacant = false) {
        c.save()
        c.strokeStyle = c.fillStyle = color
        c.lineWidth = 2
        for (const [i, beat] of edges.entries()) {
          const dt = phase - beat
          const pulse = active && !(vacant && i === 3) && dt >= 0 ? Math.exp(-dt * 8) : 0
          const px = x + beat * 87
          c.beginPath()
          c.arc(px, 144, 4 + 5 * pulse, 0, Math.PI * 2)
          c.globalAlpha = (active ? 0.48 : 0.2) + pulse * 0.5
          if (vacant && i === 3) c.stroke()
          else c.fill()
        }
        c.restore()
      }
      window.draw = (time) => {
        const near = time >= visit && time < leave
        const ghost = time >= cycle && time < cycle * 2
        const breath = time >= hold && time < resume
        const call = time >= send && time < clear
        const phase = time % cycle
        const foreign = (((time - visit) % 2.719) + 2.719) % 2.719
        window.field.drawContact(eye, {
          time,
          phase,
          foreign,
          status: near ? 'near' : 'present',
          breath,
          ghost,
          call,
          hands,
        })
        c.fillStyle = ink
        c.fillRect(0, 0, 1920, 1080)
        c.drawImage(eye, 0, 0)
        c.fillStyle = shade
        c.fillRect(0, 0, 1920, 1080)
        label('E C H O     /     F I R S T   C O N T A C T', 960, 72, paper, 20)
        label('SECTOR 44   ·   A SHARED MEMORY', 960, 111, dim, 17)
        label('33 HANDS   /   VELA', 80, 70, self, 20, 'left')
        label(
          ghost ? '34TH   ·   PREVIEW ONLY' : breath ? 'BREATH HELD' : call ? 'AIR' : 'LAND',
          80,
          111,
          paper,
          18,
          'left',
        )
        label('BEYOND ME   /   IRIS', 1840, 70, other, 20, 'right')
        label(near ? 'IN MY ORBIT' : time >= leave ? 'HOME AGAIN' : 'AT HOME', 1840, 111, paper, 18, 'right')
        signature(80, phase, [0.03, 0.53, 1.03, 1.53], self, !breath, !ghost)
        signature(1778, foreign, [0.027, 0.223, 0.713], other, near)
        const i = lines.findLastIndex(([start]) => time >= start)
        const [start, caption] = lines[i]
        const end = lines[i + 1]?.[0] ?? duration
        c.globalAlpha = Math.min(1, (time - start) * 4, (end - time) * 4)
        label(caption, 960, 987, paper, 48, 'center', 'Space')
        c.globalAlpha = 1 - Math.min(1, time * 2.4, (duration - time) * 1.3)
        c.fillStyle = ink
        c.fillRect(0, 0, 1920, 1080)
        c.globalAlpha = 1
        return panel.toDataURL('image/jpeg', 0.95).split(',')[1]
      }
    },
    {
      head: await font('space-grotesk-latin-wght'),
      mono: await font('ibm-plex-mono-latin-400'),
      hands: tape.hands,
      send,
      visit,
      leave,
      clear,
      cycle,
      duration,
    },
  )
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
      '16',
      '-preset',
      'fast',
      '-threads',
      '5',
      '-pix_fmt',
      'yuv420p',
      '-af',
      'apad=whole_dur=' + duration + ',afade=t=out:st=' + (duration - 1) + ':d=1',
      '-c:a',
      'aac',
      '-b:a',
      '224k',
      '-movflags',
      '+faststart',
      '-t',
      String(duration),
      path('docs/first-contact.mp4'),
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const done = once(encoder, 'close')
  try {
    for (let frame = 0; frame < duration * fps; frame++) {
      const image = await page.evaluate((time) => window.draw(time), frame / fps)
      if (!encoder.stdin.write(Buffer.from(image, 'base64'))) await once(encoder.stdin, 'drain')
      if (frame % 120 === 0) console.log(frame + '/' + duration * fps)
    }
  } finally {
    encoder.stdin.end()
  }
  const [code] = await done
  if (code !== 0) throw Error('Video encoding failed')
} finally {
  await browser.close()
}
