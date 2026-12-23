// The mounted OpenClaw tool sources must match the recorded release.
import {readFileSync, writeFileSync, mkdirSync, chmodSync} from 'node:fs'
import {dirname} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const base = '.runtime/precision-review-v7-050353f4cf5e'
const files = new Map()
for (const group of ['serving', 'client']) {
  const manifest = group + '.sha256'
  const data = readFileSync('engine/' + manifest)
  files.set(manifest, data)
  for (const line of data.toString().trim().split('\n')) {
    const [, digest, path] = /^([0-9a-f]{64})  (scripts\/(?:[\w-]+\/)*[\w-]+\.(?:mjs|c))$/.exec(line) ?? []
    assert.ok(path, 'Invalid release manifest entry')
    const bytes = readFileSync(path)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), digest, path)
    files.set(path, bytes)
  }
}
files.set('live.sh', readFileSync('engine/live.sh'))
for (const [path, bytes] of files) {
  const destination = base + '/' + path
  mkdirSync(dirname(destination), {recursive:true})
  writeFileSync(destination, bytes)
}
chmodSync(base + '/scripts/precision/native-child.mjs', 0o755)
console.log(base)
