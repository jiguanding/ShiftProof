// Host-side relay for the isolated SDK. Only the explicit --send command
// can send. Group streamed fragments for one completed run by trace ID.
import {readFileSync,appendFileSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs'
import {makeNodeTransport} from '@sentry/node'
import {getEnvelopeEndpointWithUrlEncodedAuth,makeDsn} from '@sentry/core'
import assert from 'node:assert/strict'
import {check} from '../precision/next/inference.mjs'
import {matches} from '../context/provenance.mjs'
export const lines=file=>readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l))
export const attr=(s,k)=>s.attributes[k]?.value
const names=new Set(['inspect_update','read_tasks','read_assignment','apply_decision','verify_slips'])
const allowed={
 'gen_ai.operation.name':/^(invoke_agent|execute_tool|chat)$/,
 'gen_ai.agent.name':/^ShiftProof$/,
 'gen_ai.conversation.id':/^shift-[a-f0-9]{16}$/,
 'gen_ai.tool.name':x=>names.has(x),
 'gen_ai.tool.type':/^function$/,
 'gen_ai.provider.name':/^llama\.cpp$/,
 'gen_ai.request.model':/^shiftproof-local$/,
 'gen_ai.response.model':/^shiftproof-local$/,
 'shiftproof.model':/^Qwen3-4B-Instruct-2507$/,
 'shiftproof.variant':/^(original|distinct)$/,
 'shiftproof.phase':/^(forward|reverse|scan|compatible|support|facts|entail|contrast|intent|recheck)$/,
 'shiftproof.lookup':/^(single|none|unrelated|unsupported|scope|confirmed|resolved|recovered|ambiguous|authority|disagreement|contradiction|incomplete|empty|revision|closed)$/,
 'shiftproof.outcome':/^(DENIED|REVIEW|UNCHANGED|REPLACED|STALE|ISSUED|REVOKED|DUPLICATE|HELD)$/,
 'sentry.origin':/^manual$/,
 'sentry.op':/^gen_ai\.(invoke_agent|chat|execute_tool)$/,
 'sentry.segment.id':/^[a-f0-9]{16}$/,
 'sentry.segment.name':/^invoke_agent ShiftProof$/,
 'sentry.segment.name.source':/^custom$/,
 'sentry.sdk.name':/^sentry\.javascript\.node$/,
 'sentry.sdk.version':/^11\.29\.0$/,
 'sentry.environment':/^sandbox$/,
 'sentry.trace_lifecycle':/^stream$/
}
for(const k of ['same_request','assignment_opened','gateway_verified'])allowed['shiftproof.'+k]=x=>typeof x==='boolean'
for(const k of ['sentry.sample_rate',...['model_calls','tool_calls','duplicate_requests','ordinal','reason_count'].map(x=>'shiftproof.'+x),
 ...['input','output','total'].map(x=>'gen_ai.usage.'+x+'_tokens')])allowed[k]=x=>Number.isSafeInteger(x)&&x>=0&&x<100000
export function clean(s){
 const {name,span_id,trace_id,parent_span_id,start_timestamp,end_timestamp,is_segment,status}=s
 assert.match(span_id,/^[0-9a-f]{16}$/);assert.match(trace_id,/^[0-9a-f]{32}$/)
 assert.ok(typeof is_segment==='boolean'&&status==='ok'&&Number.isFinite(start_timestamp)&&Number.isFinite(end_timestamp)&&end_timestamp>=start_timestamp)
 if(!is_segment)assert.match(parent_span_id,/^[0-9a-f]{16}$/)
 else assert.equal(parent_span_id,undefined)
 assert.ok(['invoke_agent ShiftProof','chat shiftproof-local',...[...names].map(n=>'execute_tool '+n)].includes(name))
 const attributes={}
 for(const [key,{type,value}] of Object.entries(s.attributes)){
  if(key==='sentry.sdk.integrations')continue
  const validate=allowed[key]
  assert.ok(Object.hasOwn(allowed,key)&&(validate instanceof RegExp?typeof value==='string'&&validate.test(value):validate(value)),'Unexpected attribute '+key)
  assert.ok(['string','boolean','integer','double'].includes(type))
  attributes[key]={value,type}
 }
 return {name,span_id,trace_id,...parent_span_id?{parent_span_id}:{},start_timestamp,end_timestamp,is_segment,status,attributes}
}
export function readTurns(dir){
 const bound=lines(dir+'/bindings.jsonl'),fragments=lines(dir+'/sdk.jsonl')
 const out=lines(dir+'/turns.jsonl').map(({label,profile,expected,receipt:r})=>{
  const map=bound.filter(b=>b.run===r.openclaw.runId)
  assert.equal(map.length,1)
  const binding=map[0],trace=binding.traceId
  assert.ok(matches(r)&&binding.profile===profile)
  const spans=fragments.flatMap(e=>e[1].flatMap(i=>i[1].items)).filter(s=>s.trace_id===trace).map(clean).sort((a,b)=>a.start_timestamp-b.start_timestamp)
  const root=spans.find(s=>s.is_segment)
  assert.ok(root&&attr(root,'shiftproof.gateway_verified')&&attr(root,'shiftproof.outcome')===r.event.code)
  const models=spans.filter(s=>s.name.startsWith('chat ')),tools=spans.filter(s=>s.name.startsWith('execute_tool '))
  assert.equal(spans.length,1+models.length+tools.length)
  assert.equal(new Set(spans.map(s=>s.span_id)).size,spans.length)
  for(const s of spans){
   assert.equal(attr(s,'gen_ai.conversation.id'),binding.conversation)
   assert.equal(attr(s,'shiftproof.variant'),profile)
   if(s!==root)assert.ok(s.parent_span_id===root.span_id&&s.start_timestamp>=root.start_timestamp&&s.end_timestamp<=root.end_timestamp)
  }
  assert.deepEqual(tools.map(t=>attr(t,'gen_ai.tool.name')),r.toolCalls.map(c=>c.name))
  assert.deepEqual(tools.map(t=>t.span_id),binding.tools.map(t=>t.span))
  assert.deepEqual(models.map(s=>s.span_id),binding.models.map(m=>m.span))
  for(const [i,s] of models.entries()){
   const m=binding.models[i]
   assert.equal(attr(s,'gen_ai.usage.input_tokens'),m.usage.prompt_tokens)
   assert.equal(attr(s,'gen_ai.usage.output_tokens'),m.usage.completion_tokens)
   assert.equal(attr(s,'gen_ai.usage.total_tokens'),m.usage.prompt_tokens+m.usage.completion_tokens)
   assert.equal(attr(s,'shiftproof.same_request'),binding.models.slice(0,i).some(x=>x.requestSha256===m.requestSha256))
  }
  assert.equal(attr(root,'shiftproof.model_calls'),models.length)
  assert.equal(attr(root,'shiftproof.tool_calls'),tools.length)
  assert.equal(attr(root,'shiftproof.duplicate_requests'),models.filter(m=>attr(m,'shiftproof.same_request')).length)
  assert.equal(attr(root,'shiftproof.assignment_opened'),tools.some(t=>attr(t,'gen_ai.tool.name')==='read_assignment'))
  assert.equal(attr(root,'shiftproof.lookup'),r.guard.history?.check?.status??r.guard.history?.status??'none')
  return {label,profile,expected,receipt:r,binding,trace,spans,root,models,tools}
 })
 assert.equal(new Set(out.map(x=>x.trace)).size,out.length)
 return out
}
// Verify the independent llama.cpp log even if the SDK buffer was edited.
export function checkBackend(dir,rows){
 const file=existsSync(dir+'/inference.jsonl')?dir+'/inference.jsonl':dir.replace('sp-observe-','sp-observe-log-')+'.jsonl'
 const log=lines(file)
 assert.equal(new Set(log.map(x=>x.id)).size,log.length)
 for(const {receipt:r,binding:b} of rows){
  const calls=log.splice(0,b.models.length)
  check(r,{runId:r.openclaw.runId,calls})
  for(const [i,m] of b.models.entries()){
   assert.deepEqual([m.id,m.requestSha256,m.usage],[calls[i].id,calls[i].requestSha256,calls[i].usage])
  }
 }
 assert.equal(log.length,0,'Unused inference records')
}
export function envelope(row,key){
 const {trace,spans}=row
 return [{sent_at:new Date().toISOString(),trace:{environment:'sandbox',public_key:key,trace_id:trace,transaction:'invoke_agent ShiftProof',sampled:'true',sample_rate:'1'},
 sdk:{name:'sentry.javascript.node',version:'11.29.0'}},[[{type:'span',item_count:spans.length,content_type:'application/vnd.sentry.items.span.v2+json'},{version:2,items:spans}]]]
}
export async function send(dir,subset=[]){
 const rows=readTurns(dir)
 checkBackend(dir,rows)
 const destination=(process.env.SENTRY_DSN??readFileSync('.shiftproof-sentry-dsn','utf8')).trim()
 assert.ok(/^https:\/\/[a-f0-9]{24,64}@o\d+\.ingest(?:\.[a-z0-9-]+)?\.sentry\.io\/\d+$/.test(destination),'Check the Sentry project DSN')
 const dsn=makeDsn(destination),url=getEnvelopeEndpointWithUrlEncodedAuth(dsn)
 const log=dir+'/sent.jsonl',lock=dir+'/exporting'
 const fd=openSync(lock,'wx',0o600)
 try{
  const sent=existsSync(log)?lines(log):[]
  const tr=makeNodeTransport({url,headers:{'Content-Type':'application/x-sentry-envelope'},recordDroppedEvent:reason=>console.error('Transport dropped:',reason)})
  for(const row of rows){
   if(subset.length&&!subset.includes(row.label))continue
   if(sent.some(x=>x.trace===row.trace))continue
   let result
   try{result=await tr.send(envelope(row,dsn.publicKey))}
   catch(e){throw Error('Sentry connection failed: '+(e.code??'network'))}
   if(!(result?.statusCode>=200&&result?.statusCode<300))throw Error('Ingestion returned '+result?.statusCode)
   const item={trace:row.trace,label:row.label,profile:row.profile,http:result.statusCode,spans:row.spans.length,at:new Date().toISOString()}
   appendFileSync(log,JSON.stringify(item)+'\n',{flush:true,mode:0o600})
   console.log(item.label,item.trace,item.http,item.spans)
  }
  await tr.flush(10000)
 }finally{closeSync(fd);unlinkSync(lock)}
}
if(import.meta.main){
 const [dir,mode,...labels]=process.argv.slice(2)
 if(mode==='--send')await send(dir,labels)
 else for(const row of readTurns(dir))console.log(row.label,row.trace,row.models.length,row.tools.length,attr(row.root,'shiftproof.duplicate_requests'))
}
