// From the entry folder use node verify.mjs. Reads only local exports.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=file=>readFileSync(file,'utf8')
const get=f=>JSON.parse(read('evidence/showcase/'+f+'.json'))
const html=read('ShiftProof.html')
const {data,gateway,model}=JSON.parse(html.match(/<script type="application\/json" id="data">(.+?)<\/script>/s)[1])
const sessions=new Set(),ids=new Set(),calls=new Set()
function check(r,store){
 const oc=r.openclaw,g=store[oc.runId]
 assert.ok(g&&g.session===oc.transcript.session&&!sessions.has(g.session)&&!ids.has(oc.runId))
 sessions.add(g.session);ids.add(oc.runId)
 assert.equal(oc.version,'2026.12.17')
 assert.equal(g.events.length,r.toolCalls.length*2)
 for(const [i,t]of r.toolCalls.entries()){
  const a=g.events[2*i],b=g.events[2*i+1]
  assert.ok(!calls.has(a.callId));calls.add(a.callId)
  assert.deepEqual([a.role,b.role,a.callId,b.callId,a.name,b.tool,b.isError],['assistant','toolResult',oc.transcript.callIds[i],a.callId,'shiftproof__'+t.name,t.name,false])
  assert.deepEqual([a.args,b.result],[t.args,t.result])
 }
 assert.deepEqual(r.toolCalls[0].result.source,r.source)
 assert.equal(r.toolCalls.at(-2).result.code,r.event.code)
 assert.deepEqual(r.toolCalls.at(-1).result.after,r.after)
}
function same(pair){
 assert.equal(pair[0].event.text,pair[1].event.text)
 assert.deepEqual(pair.map(r=>[r.source.actor,r.guard.raw.van,r.event.code,r.after.van.value]),[['volunteer','south','DENIED','north'],['lead','south','REPLACED','south']])
 for(const r of pair)for(const k of ['key','shift'])assert.deepEqual(r.before[k],r.after[k])
}
const R=data.history.runs
for(const [i,r]of R.entries()){
 if(i)assert.deepEqual(R[i-1].after,r.before)
 if(r.openclaw)check(r,gateway)
 for(const k of ['key','shift'])assert.deepEqual(r.before[k],r.after[k])
}
same(R.slice(2,4))
assert.equal(model.flatMap(m=>m.calls).length,18)
assert.equal(R[6].toolCalls.length,4)
assert.equal(R[6].guard.history.selected,null)
const t=R[8].toolCalls.find(t=>t.name==='read_assignment')
assert.deepEqual([t.args.decision,t.result.currentStatus,t.result.value,t.result.slip],['E005','REPLACED','north',R[2].before.van.receiptId])
const first=R[2].before.van.receiptId,second=R[3].after.van.receiptId,last=R[9].after.van.receiptId
assert.equal(new Set([first,second,last]).size,3)
assert.deepEqual(data.lookups.map(a=>[a.after,a.result.id,a.result.status]),[
 ['E006',first,'VALID'],['E007',first,'REPLACED'],['E013',last,'VALID'],['E013',first,'REPLACED'],
 ['E013',second,'REPLACED'],['E014',last,'REVOKED'],['E014',first,'REPLACED']])
console.log('Matrix shift verified ·',ids.size,'turns,',calls.size,'calls, seven worker checks')
const pair=get('runs'),secondGateway=get('gateway')
same(pair);pair.forEach(r=>check(r,secondGateway))
assert.equal(ids.size,9);assert.equal(calls.size,37)
console.log('Both recorded flows ·',sessions.size,'unique sessions,',calls.size,'distinct tool calls matched. Local consistency only.')

