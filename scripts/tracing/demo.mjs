// A short, new local shift. Run once on a fresh reviewer, no relay.
import {study} from './study.mjs'
import {readTurns,attr} from './export.mjs'
import {post} from '../dispatch/client.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir=process.argv[2],stop=Symbol(),frames=[]
let zero,example
const print=text=>{
 console.log(text)
 frames.push([Math.round(performance.now()-zero),text])
}
try{
 await study(dir,e=>{
  if(e.pending==='cycle'){
   zero=performance.now()
   print('Maya  >  '+e.text)
   print('OpenClaw  /  checking approved reasons ...')
  }
  if(e.done==='cycle'){example=e.r;throw stop}
 })
}catch(e){if(e!==stop)throw e}
const row=readTurns(dir).at(-1)
assert.equal(row.label,'cycle')
const r=row.receipt
assert.equal(example.openclaw.runId,r.openclaw.runId)
const q=r.toolCalls.find(c=>c.name==='read_assignment').result
assert.deepEqual(r.before,r.after)
print('')
print('Qwen  >  '+row.models.map(m=>attr(m,'shiftproof.phase')).join(' / '))
print(row.models.length+' calls    '+row.models.reduce((n,m)=>n+attr(m,'gen_ai.usage.total_tokens'),0)+' tokens    '+attr(row.root,'shiftproof.duplicate_requests')+' repeats')
print('MCP   >  read_assignment   '+q.decision+'   '+q.value.toUpperCase())
print('Old slip  '+q.currentStatus+'    Pickup now  '+r.after.van.value.toUpperCase())
print('Decision  '+r.event.code+'    No task changed')
print('Trace  '+row.trace)
writeFileSync(dir+'/terminal.json',JSON.stringify(frames,null,2),{flag:'wx'})
writeFileSync(dir+'/history.json',JSON.stringify(await post('history',{id:r.shift.id??r.shift}),null,2),{flag:'wx'})
