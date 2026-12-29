// Compare every body against the browser model, with no network access.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const source = readFileSync(new URL('../src/season.ts', import.meta.url), 'utf8')
const scenePath = new URL('../src/season.json', import.meta.url)
const json = JSON.parse(readFileSync(scenePath, 'utf8'))
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const model = {}
compileFunction(outputText, ['exports', 'require'])(model, (name) => {
  assert.equal(name, './season.json')
  return { __esModule: true, default: json }
})
const native = JSON.parse(
  execFileSync(process.argv[2], ['--states', fileURLToPath(scenePath)], { encoding: 'utf8' }),
)
const expected = [true, false].flatMap((care) =>
  [false, true].flatMap((cut) =>
    json.map((_, i) => {
      const { bodies, exposed, silent, asks } = model.episode(32, i, care, cut)
      const projected = bodies.map(({ slot, cue, detail, live, load, free }) => ({
        slot,
        cue,
        detail,
        live,
        ...(live ? { load, free } : {}),
      }))
      return { bodies: projected, exposed, silent, asks }
    }),
  ),
)
assert.deepEqual(native, expected)
console.log('Matched ' + expected.length + ' scenes and ' + expected.length * 32 + ' body readings.')
