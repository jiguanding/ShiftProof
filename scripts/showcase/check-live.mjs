// Against a running local reviewer only. Creates two fresh sandbox shifts.
import assert from 'node:assert/strict'
import {matches} from '../context/provenance.mjs'

const origin = 'http://127.0.0.1:19777'
async function post(url, body) {
  const result = await fetch(url, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(300000),
    headers:{'content-type':'application/json', origin:new URL(url).origin},
    body:JSON.stringify(body)
  })
  assert.ok(result.ok, url + ' returned ' + result.status)
  return result.json()
}

const text = 'Move pickup to South.'
const pair = await post(origin + '/compare', {text})
assert.equal(pair.length, 2)
assert.notEqual(pair[0].shift, pair[1].shift)
for (const [index, r] of pair.entries()) {
  const lead = index === 1
  assert.ok(matches(r))
  assert.equal(r.source.text, text)
  assert.equal(r.source.actor, lead ? 'lead' : 'volunteer')
  assert.equal(r.guard.raw.van, 'south')
  assert.equal(r.event.code, lead ? 'REPLACED' : 'DENIED')
  assert.deepEqual(r.before.key, r.after.key)
  assert.deepEqual(r.before.shift, r.after.shift)
  assert.equal(r.before.van.value, 'north')
  assert.equal(r.after.van.value, lead ? 'south' : 'north')
  for (const phase of ['before','after']) {
    const slip = r[phase].van.receiptId
    const check = await post('http://127.0.0.1:19776/api/dispatch/lookup', {slip})
    const replaced = lead && phase === 'before'
    assert.equal(check.id, slip)
    assert.equal(check.usable, !replaced)
    assert.equal(check.status, replaced ? 'REPLACED' : 'VALID')
    console.log(r.source.sender, r.guard.raw.van, r.event.code, phase, check.status)
  }
}
