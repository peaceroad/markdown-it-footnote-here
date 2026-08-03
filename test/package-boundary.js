import assert from 'assert'
import { execFileSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const npmExecPath = process.env.npm_execpath
if (!npmExecPath) {
  throw new Error('Run the package boundary test through an npm script so npm_execpath is available.')
}
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-it-footnote-here-package-'))

const runNpm = (args, options = {}) => execFileSync(
  process.execPath,
  [npmExecPath, ...args],
  {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  }
)

try {
  const packOutput = JSON.parse(runNpm(
    ['pack', '--json', '--pack-destination', tempDir],
    { cwd: rootDir }
  ))
  const packResult = Array.isArray(packOutput)
    ? packOutput[0]
    : packOutput['@peaceroad/markdown-it-footnote-here'] || Object.values(packOutput)[0]
  assert.ok(packResult)
  assert.ok(packResult.files.some((file) => file.path === 'note-grammar.js'))

  const consumerDir = path.join(tempDir, 'consumer')
  fs.mkdirSync(consumerDir)
  const tarballPath = path.join(tempDir, packResult.filename)
  runNpm(
    ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--no-save', '--package-lock=false', tarballPath],
    { cwd: consumerDir }
  )

  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      "import { scanNoteDefinitionMarker, scanNoteReferenceMarker } from '@peaceroad/markdown-it-footnote-here/note-grammar.js'; if (scanNoteReferenceMarker('[^a]', 0)?.label !== 'a' || scanNoteDefinitionMarker('[^a]:', 0)?.label !== 'a') process.exit(1)",
    ],
    {
      cwd: consumerDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  )

  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      "import plugin from '@peaceroad/markdown-it-footnote-here'; if (typeof plugin !== 'function') process.exit(1)",
    ],
    {
      cwd: consumerDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  )
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true })
}

console.log('Passed package boundary tests.')
