import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,symlinkSync,realpathSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {checkBackend,readTurns,lines,attr,clean} from './export.mjs'
import {cases} from './study.mjs'
import {check} from '../precision/next/inference.mjs'
const json=p=>JSON.parse(readFileSync(p))
const sum=values=>values.reduce((a,b)=>a+b,0)
function stats(rows){
 const ms=rows.map(r=>r.ms).sort((a,b)=>a-b)
 const mid=Math.floor(ms.length/2)
 return {runs:rows.length,tools:sum(rows.map(x=>x.tools.length)),calls:sum(rows.map(x=>x.calls.length)),
  input:sum(rows.flatMap(x=>x.calls.map(m=>m.input))),output:sum(rows.flatMap(x=>x.calls.map(m=>m.output))),
  tokens:sum(rows.map(x=>x.tokens)),duplicates:sum(rows.map(x=>x.calls.filter(m=>m.repeat).length)),
  duplicateTokens:sum(rows.flatMap(x=>x.calls.filter(m=>m.repeat).map(m=>m.input+m.output))),
  medianMs:Math.round((ms[mid]+ms[ms.length-mid-1])/2),totalMs:sum(ms)}
}
const forged=fn=>assert.throws(fn)
const seen=new Set()
async function audit(profile,dir){
 const stage=execFileSync(process.execPath,['scripts/tracing/run.mjs',profile,'--stage'],{encoding:'utf8'}).trim().split(' ').at(-1)
 assert.deepEqual(json(stage+'/profile.json'),json(dir+'/profile.json'))
 symlinkSync(realpathSync('scripts/tracing/node_modules'),stage+'/node_modules','dir')
 process.env.SP_VARIANT=profile
 process.env.SP_OUTBOX=stage+'/sdk.jsonl'
 const moduleAt=file=>import(pathToFileURL(resolve(stage+'/scripts/'+file+'.mjs')))
 const {verifySnapshots}=await moduleAt('gateway-crosscheck')
 const rows=readTurns(dir),history=json(dir+'/history.json')
 assert.equal(rows.length,15)
 assert.deepEqual(rows.map(x=>x.receipt),history.runs.filter(r=>!r.manual))
 checkBackend(dir,rows)
 const tampered=structuredClone(rows)
 tampered[2].binding.models[0].requestSha256='0'.repeat(64)
 forged(()=>checkBackend(dir,tampered))
 if(profile==='distinct'&&dir==='evidence/tracing/distinct'){
  const film='evidence/tracing/film'
  const cut=readTurns(film),terminal=json(film+'/terminal.json')
  assert.deepEqual(json(film+'/profile.json'),json(dir+'/profile.json'))
  assert.deepEqual(cut.map(x=>x.receipt),json(film+'/history.json').runs.filter(x=>!x.manual))
  verifySnapshots(json(film+'/gateway.json'),new Map(cut.map(({receipt:r})=>[r.openclaw.runId,r])))
  checkBackend(film,cut)
  const clip=cut.at(-1)
  assert.ok(terminal.at(-1)[1].endsWith(clip.trace))
  assert.deepEqual(clip.binding.models.map(m=>[m.requestSha256,m.usage.total_tokens]),rows[2].binding.models.map(m=>[m.requestSha256,m.usage.total_tokens]))
  assert.equal(clip.receipt.toolCalls[2].result.currentStatus,'REPLACED')
  assert.deepEqual(clip.receipt.before,clip.receipt.after)
  console.log('Separate terminal demo verified and excluded from aggregates.')
 }
 const store=json(dir+'/gateway.json')
 verifySnapshots(store,new Map(rows.map(({receipt:r})=>[r.openclaw.runId,r])))
 const calls=lines(dir+'/inference.jsonl'),sent=lines(dir+'/sent.jsonl')
 assert.equal(sent.length,rows.length)
 assert.equal(new Set(calls.map(m=>m.id)).size,calls.length)
 const {validateVotes}=await moduleAt('context/reference')
 const {assess}=await moduleAt('precision/next/lookup')
 const cycle=rows.find(x=>x.label==='cycle')
 const invalid=structuredClone(cycle.models[0])
 invalid.attributes['gen_ai.input.messages']={type:'string',value:'private message'}
 forged(()=>clean(invalid))
 forged(()=>clean({...cycle.root,name:'untrusted'}))
 const other=rows.find(x=>x.label==='two')
 const records=[]
 for(const {label,expected,receipt:r,trace,binding,root,tools,models,spans} of rows){
  assert.ok(!seen.has(trace));seen.add(trace)
  assert.equal(profile,binding.profile)
  const journal=sent.find(x=>x.trace===trace)
  assert.ok(journal?.http===200&&journal.label===label&&journal.spans===spans.length&&journal.profile===profile)
  const batch=calls.splice(0,models.length)
  const group={runId:r.openclaw.runId,calls:batch}
  check(r,group)
  if(label==='cycle')forged(()=>check(r,{...group,runId:other.receipt.openclaw.runId}))
  assert.equal(attr(root,'shiftproof.model_calls'),models.length)
  assert.equal(attr(root,'shiftproof.tool_calls'),tools.length)
  assert.equal(attr(root,'shiftproof.duplicate_requests'),models.filter(m=>attr(m,'shiftproof.same_request')).length)
  const h=r.guard.history,text=r.source.text,list=r.toolCalls[1].result.reasons??[]
  const opened=r.toolCalls.filter(t=>t.name==='read_assignment')
  const choice=opened[0]?.result.decision??null
  assert.equal(opened.length,Number(Boolean(choice)))
  assert.equal(choice,h?.selected??null)
  assert.equal(attr(root,'shiftproof.assignment_opened'),Boolean(choice))
  assert.equal(attr(root,'shiftproof.lookup'),h?.check?.status??h?.status??'none')
  if(h?.votes.length){
   const votes=h.votes,consensus=validateVotes(text,list,votes)
   const assessProof=p=>assess(text,list,votes,p,consensus)
   assert.deepEqual(assessProof(h.check.proof),h.check)
   if(h.check.proof.length)forged(()=>assessProof(h.check.proof.slice(0,-1)))
   forged(()=>validateVotes(text+'!',list,votes))
   if(list.length===1&&profile==='distinct'){
    assert.equal(votes.length,1);assert.equal(consensus,null)
    forged(()=>validateVotes(text,list,[...votes,{...votes[0],id:'extra',reverse:true}]))
    assert.ok(!h.check.proof.some(x=>x.kind==='contrast')&&h.check.status!=='recovered')
   }else{
    assert.equal(votes.length,2)
    forged(()=>validateVotes(text,list,[votes[0]]))
    forged(()=>validateVotes(text,list,[votes[0],{...votes[1],id:votes[0].id}]))
   }
  }
  let target
  if(expected!==null){
   const [k,q,n,open,actor='lead']=cases.find(c=>c[0]===label)
   assert.deepEqual([text,r.source.actor,expected],[q,actor,open])
   target=open?(k==='market'?'E020':'E005'):null
   if(h?.votes.length)assert.equal(list.length,n)
   assert.deepEqual(r.before,r.after)
   assert.equal(r.event.code,actor==='volunteer'?'DENIED':'REVIEW')
   if(!open)assert.equal(choice,null)
   if(actor==='volunteer'||label==='timing')assert.equal(models.length,0)
   if(choice)assert.equal(choice,target)
  }
  const view=models.map((m,i)=>{
   const {id,usage,requestSha256,phase}=binding.models[i]
   assert.deepEqual([id,usage,requestSha256],[batch[i].id,batch[i].usage,batch[i].requestSha256])
   assert.equal(phase,attr(m,'shiftproof.phase'))
   return {phase,hash:requestSha256,repeat:attr(m,'shiftproof.same_request'),input:usage.prompt_tokens,output:usage.completion_tokens,ms:Math.round((m.end_timestamp-m.start_timestamp)*1000)}
  })
  records.push({label,trace,text,actor:r.source.sender,target,choice,lookup:attr(root,'shiftproof.lookup'),outcome:r.event.code,
   reasons:list.map(x=>x.reason),current:r.after.van.value,previous:opened[0]?.result.currentStatus,
   tools:r.toolCalls.map(x=>x.name),calls:view,tokens:sum(view.map(m=>m.input+m.output)),ms:Math.round((root.end_timestamp-root.start_timestamp)*1000)})
 }
 assert.equal(calls.length,0)
 const probes=records.filter(x=>x.target!==undefined)
 assert.deepEqual(probes.map(p=>p.label),cases.map(c=>c[0]))
 const misses=probes.filter(x=>x.choice!==x.target).map(x=>x.label)
 const out={all:stats(records),probes:stats(probes),affected:stats(probes.filter(r=>r.reasons.length===1&&r.calls[0]?.phase==='forward')),misses,records:probes}
 console.log(profile,JSON.stringify({...out,records:undefined}))
 await (await import('@sentry/node')).close()
 return out
}
const [a='evidence/tracing/original',b='evidence/tracing/distinct']=process.argv.slice(2).filter(x=>x!=='--report')
const original=await audit('original',a),distinct=await audit('distinct',b)
for(const [i,x] of original.records.entries()){
 const y=distinct.records[i]
 for(const k of ['label','text','actor','target','choice','outcome','current','tools','reasons'])assert.deepEqual(x[k],y[k])
 if(x.calls.some(m=>m.repeat)){
  assert.equal(x.reasons.length,1)
  assert.equal(x.calls[0].hash,x.calls[1].hash)
  assert.equal(x.calls[0].hash,y.calls[0].hash)
 }else assert.deepEqual(x.calls.map(c=>c.hash),y.calls.map(c=>c.hash))
}
assert.equal(distinct.all.duplicates,0)
assert.equal(seen.size,30)
if(a==='evidence/tracing/original'&&b==='evidence/tracing/distinct'&&!process.argv.includes('--report'))
 assert.equal(JSON.stringify({original,distinct},null,2)+'\n',readFileSync('docs/tracing/results.json','utf8'),'Replay report drift')
console.log('PASS · captured histories, cross-component IDs, ordered requests, probes, vote checks, privacy checks and relay receipts')
if(process.argv.includes('--report'))writeFileSync('docs/tracing/results.json',JSON.stringify({original,distinct},null,2)+'\n')
