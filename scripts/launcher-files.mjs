import { readFile, readdir, lstat } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const site = fileURLToPath(new URL('../dist/', import.meta.url))
const rebuild =
  'I need a complete local copy of Manifold. Run npm run build from the game folder, then open it again.'

export function entrance(room) {
  return ['other', 'awaken', 'hunger', 'birth', 'dream', 'inhabit', 'become', 'metabolism'].includes(room)
    ? room
    : 'reach'
}

// Capture this installation only once. Rebuilding the game while it is in use
// must leave even the lazily loaded rooms of a night in progress undisturbed.
export async function sessionAssets(dir = site) {
  const assets = new Map()
  try {
    if (!(await lstat(dir)).isDirectory()) throw Error(rebuild)
    async function capture(folder) {
      for (const file of await readdir(join(dir, folder), { withFileTypes: true })) {
        const name = join(folder, file.name)
        if (file.isDirectory()) await capture(name)
        else if (file.isFile()) assets.set('/' + name.split(sep).join('/'), await readFile(join(dir, name)))
      }
    }
    await capture('')
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') throw Error(rebuild)
    throw error
  }
  const html = assets.get('/index.html')?.toString() ?? ''
  const entries = Array.from(html.matchAll(/(?:src|href)="\.(\/assets\/index-([a-zA-Z0-9_-]+)\.(?:js|css))"/g))
  const entry = entries.find(([, path]) => path.endsWith('.js'))
  if (!entry || !entries.every(([, path]) => assets.get(path)?.length)) throw Error(rebuild)
  return { assets, build: entry[2] }
}
