// An offline performance of Fold time. No build, profile or game connection.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { constants, existsSync } from 'node:fs'
import { access, copyFile, mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { parseArgs } from 'node:util'
import { compileFunction } from 'node:vm'
import { chromium } from '@playwright/test'
import ts from 'typescript'

const usage = 'node scripts/nocturne-film.mjs night.svg film.mp4 [--wav mix.wav] [--fps 24|30]'
const local = (name) => readFile(new URL('../' + name, import.meta.url))

// Use exactly the same set of pure game modules on both sides of the
// renderer. Only trusted source code from this checkout is ever compiled.
async function gameCode() {
  const code = ['const m = Object.create(null), require = key => m[key];']
  for (const file of [
    'sonify',
    'dream-sound',
    'nocturne',
    'nocturne-art',
    'nocturne-cues',
    'nocturne-fold',
    'fold-light',
  ]) {
    const src = await local('src/' + file + '.ts')
    const js = ts.transpileModule(src.toString(), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    code.push('(function(exports, require){\n' + js + '\n})(m["./' + file + '"] = {}, require);')
  }
  return '(() => {\n' + code.join('\n') + '\nreturn m; })()'
}

async function bounded(path, extension, limit) {
  if (extname(path).toLowerCase() !== extension) throw Error('Expected a local ' + extension + ' file.')
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const stats = await handle.stat()
    if (!stats.isFile() || stats.size > limit)
      throw Error('Expected a regular ' + extension + ' file within the game limit.')
    const data = Buffer.alloc(stats.size)
    if ((await handle.read(data)).bytesRead !== stats.size) throw Error('Incomplete input.')
    return data
  } finally {
    await handle.close()
  }
}

async function performanceAudio(game, night, duration, wav) {
  const { foldWav, foldSound } = game['./nocturne-fold']
  if (wav === undefined) return Buffer.from(foldWav(foldSound(night)))
  // Save sound emits one canonical, metadata-free PCM layout. Check the
  // entire header and frame count before passing anything to the encoder.
  const blank = new Float32Array(game['./sonify'].sampleRate * duration)
  const reference = Buffer.from(foldWav({ left: blank, right: blank }))
  const track = await bounded(wav, '.wav', reference.length)
  if (track.length !== reference.length || !track.subarray(0, 44).equals(reference.subarray(0, 44)))
    throw Error('Expected a ' + duration + ' second, 32 kHz stereo WAV from Save sound.')
  return track
}

// Executed once in an offline, disposable page. Supply the validated numbers
// only. The one image of the watch is freshly drawn with the game's plate().
async function prepare({ night, face, mark, fps }) {
  const { plate } = window.game['./nocturne-art']
  const { foldPlan, original } = window.game['./nocturne-fold']
  const { illuminate } = window.game['./fold-light']
  const plan = foldPlan(night)
  const size = 1080
  function layer(scale = 1, alpha = false) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size * scale
    return canvas.getContext('2d', { alpha, willReadFrequently: true })
  }
  async function image(url) {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  }
  document.fonts.add(await new FontFace('Plex', 'url(data:font/woff2;base64,' + face + ')').load())
  const logo = await image('data:image/svg+xml;base64,' + mark)
  const record = await image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(plate(night)))
  // Resolve the fine grooves at twice the output resolution, once.
  const print = layer(2)
  print.scale(2, 2)
  print.fillStyle = '#040810'
  print.fillRect(0, 0, size, size)
  const air = print.createLinearGradient(0, 160, size, size)
  air.addColorStop(0, '#13193394')
  air.addColorStop(0.6, '#13193300')
  air.addColorStop(1, '#24342e54')
  print.fillStyle = air
  print.fillRect(0, 0, size, size)
  print.drawImage(record, 0, 0, size, size)
  print.drawImage(logo, 44, 42, 198, 19.55)
  print.font = '19px Plex'
  print.letterSpacing = '3px'
  print.fillStyle = '#aec9db'
  print.fillText(night.hands.length + (night.hands.length === 1 ? ' HAND' : ' HANDS'), 44, 1035)
  print.textAlign = 'right'
  print.fillStyle = '#f6eedd'
  print.letterSpacing = '5px'
  print.fillText('NOCTURNE', 1041, 59)
  const base = layer()
  base.imageSmoothingQuality = 'high'
  base.drawImage(print.canvas, 0, 0, size, size)
  const lights = layer(1, true)
  const film = layer()
  film.font = '19px Plex'
  film.textAlign = 'right'
  film.letterSpacing = '2px'
  const two = (value) => String(value).padStart(2, '0')
  window.draw = (frame) => {
    const at = frame / fps
    const elapsed = original(at, plan, night)
    const t = Math.floor(elapsed)
    const clock = [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map(two).join(' : ')
    film.drawImage(base.canvas, 0, 0)
    illuminate(lights.canvas, night, plan, at, false)
    film.drawImage(lights.canvas, 0, 0)
    // This second hand follows Dream time and rests on the last reading.
    const end = at >= plan.join
    film.fillStyle = end ? '#a4ffe6' : '#ffdfad'
    film.fillText(clock, 1038, 1035)
    if (night.span) {
      const start = -Math.PI / 2
      const angle = start + (2 * Math.PI * elapsed) / night.span
      film.beginPath()
      film.arc(540, 540, 512, start, angle)
      film.strokeStyle = end ? '#94e3d478' : '#bbdaf85e'
      film.lineWidth = 1.5
      film.stroke()
      film.beginPath()
      film.arc(540 + 512 * Math.cos(angle), 540 + 512 * Math.sin(angle), 3.5, 0, Math.PI * 2)
      film.fill()
    }
    return film.canvas.toDataURL('image/jpeg', 0.98).split(',')[1]
  }
}

async function encode(page, fps, duration, audio, movie) {
  const count = duration * fps
  async function* frames() {
    // Let the canvas draw while preceding frames cross the page boundary.
    // Order is fixed. Only four frames can be in flight at a time.
    for (let i = 0; i < count; i += 4) {
      const batch = Array.from({ length: Math.min(4, count - i) }, (_, k) =>
        page.evaluate((frame) => window.draw(frame), i + k),
      )
      for (const jpeg of await Promise.all(batch)) {
        if (!jpeg?.startsWith('/9j/')) throw Error('Unable to capture the light field.')
        yield Buffer.from(jpeg, 'base64')
      }
      if ((i + 4) % (fps * 10) === 0) console.log((i + 4) / fps + ' / ' + duration + ' s')
    }
  }
  const encoder = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-n',
      '-xerror',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-c:v',
      'mjpeg',
      '-i',
      'pipe:0',
      '-f',
      'wav',
      '-i',
      audio,
      '-map_metadata',
      '-1',
      '-vf',
      'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:v',
      'libx264',
      '-crf',
      '15',
      '-preset',
      'veryfast',
      '-threads',
      '5',
      '-c:a',
      'aac',
      '-b:a',
      '224k',
      '-movflags',
      '+faststart',
      movie,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  try {
    const [[code]] = await Promise.all([once(encoder, 'close'), pipeline(frames(), encoder.stdin)])
    if (code !== 0) throw Error('ffmpeg failed to encode the performance.')
  } finally {
    if (encoder.exitCode === null) encoder.kill()
  }
}

async function main() {
  const start = performance.now()
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { fps: { type: 'string', default: '30' }, wav: { type: 'string' }, help: { type: 'boolean' } },
  })
  if (values.help) return console.log(usage)
  if (positionals.length !== 2 || !['24', '30'].includes(values.fps)) throw Error(usage)
  const fps = Number(values.fps)
  const target = resolve(positionals[1])
  if (extname(target).toLowerCase() !== '.mp4' || existsSync(target)) throw Error('Choose a new .mp4 path.')
  await access(dirname(target), constants.W_OK)
  const code = await gameCode()
  const game = compileFunction('return ' + code)()
  const { readNight, imageLimit } = game['./nocturne']
  const night = readNight((await bounded(positionals[0], '.svg', imageLimit)).toString())
  if (!night) throw Error('This picture has no valid Manifold Nocturne score.')
  const { duration } = game['./nocturne-fold'].foldPlan(night)
  const track = await performanceAudio(game, night, duration, values.wav)
  const count = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's')
  console.log(
    [
      count(night.hands.length, 'hand'),
      count(night.notes.length, 'note'),
      duration + ' s',
      duration * fps + ' frames',
    ].join(' · '),
  )
  const folder = await mkdtemp(join(tmpdir(), 'manifold-film-'))
  const movie = join(folder, 'film.mp4')
  const audio = join(folder, 'sound.wav')
  try {
    await writeFile(audio, track)
    const executablePath = process.env.CHROMIUM_PATH
    const browser = await chromium.launch({
      executablePath,
      channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
    })
    try {
      const page = await browser.newPage({ offline: true, serviceWorkers: 'block' })
      await page.route('**/*', (r) => r.abort())
      await page.routeWebSocket('**/*', (socket) => socket.close())
      await page.addScriptTag({ content: 'window.game = ' + code })
      const face = await local(
        'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
      )
      const mark = await local('public/manifold.svg')
      await page.evaluate(prepare, { night, fps, face: face.toString('base64'), mark: mark.toString('base64') })
      await encode(page, fps, duration, audio, movie)
    } finally {
      await browser.close()
    }
    await copyFile(movie, target, constants.COPYFILE_EXCL)
    console.log('Rendered in ' + ((performance.now() - start) / 1000).toFixed(1) + ' s')
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
