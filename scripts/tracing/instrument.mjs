// Runs in the network-isolated reviewer. The SDK writes only to its private
// outbox. No DSN, network access, raw input or completion required here.
import * as Sentry from '@sentry/node'
import {appendFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {AsyncLocalStorage} from 'node:async_hooks'
const output=process.env.SP_OUTBOX
const profile=process.env.SP_VARIANT
if(!/^\.runtime\/sp-observe-[a-zA-Z0-9-]+\/sdk\.jsonl$/.test(output)||!['original','distinct'].includes(profile))throw Error('Invalid trace destination')
const local=(f,row)=>{try{appendFileSync(output.replace('sdk.',f+'.'),JSON.stringify(row)+'\n',{mode:0o600})}catch{console.error('Trace capture unavailable')}}
Sentry.init({dsn:'http://offline@127.0.0.1/1',environment:'sandbox',defaultIntegrations:false,tracesSampleRate:1,sendDefaultPii:false,sendClientReports:false,
 transport:()=>({send:async e=>{local('sdk',e);return {statusCode:200}},flush:async()=>true})})
const digest=x=>createHash('sha256').update(x).digest('hex')
const tools=new Set(['inspect_update','read_tasks','read_assignment','apply_decision','verify_slips'])
const storage=new AsyncLocalStorage()
const make=(op,name,attrs,parentSpan=null)=>Sentry.startInactiveSpan({
 name:op+' '+name,op:'gen_ai.'+op,parentSpan,forceTransaction:!parentSpan,
 attributes:{'gen_ai.operation.name':op,'gen_ai.agent.name':'ShiftProof','shiftproof.variant':profile,...attrs}})
const error=(span,code)=>{span.setStatus({code:2,message:'internal_error'});span.setAttribute('error.type',code)}
export const agent=(base,work)=>Sentry.withIsolationScope(()=>Sentry.startNewTrace(()=>captureTurn(base,work)))
async function captureTurn(base,work){
 const conversation='shift-'+digest(base.id).slice(0,16)
 const root=make('invoke_agent','ShiftProof',{'gen_ai.conversation.id':conversation,'gen_ai.provider.name':'llama.cpp','gen_ai.request.model':'shiftproof-local'})
 const ctx={root,conversation,seen:new Set(),models:[],calls:[],duplicates:0}
 const traceId=root.spanContext().traceId
 let receipt
 try{
  receipt=await work(ctx)
  if(!receipt.ok)error(root,'review_incomplete')
  const history=receipt.guard?.history
  root.setAttributes({'shiftproof.outcome':receipt.event?.code??'INCOMPLETE','shiftproof.lookup':history?.check?.status??history?.status??'none',
   'shiftproof.model_calls':ctx.models.length,'shiftproof.tool_calls':ctx.calls.length,'shiftproof.duplicate_requests':ctx.duplicates,
   'shiftproof.assignment_opened':ctx.calls.some(c=>c.name==='read_assignment'),
   'shiftproof.gateway_verified':Boolean(receipt.openclaw?.transcript)})
  return receipt
 }catch(ex){error(root,'review_failed');throw ex}
 finally{
  root.end()
  local('bindings',{traceId,conversation,profile,run:receipt?.openclaw?.runId,models:ctx.models,tools:ctx.calls})
  // A telemetry failure must never change the outcome of a committed turn.
  try{await Sentry.flush(1500)}catch{console.error('Local telemetry flush failed')}
 }
}
export function tool(ctx,name,fn){
 if(!ctx||!tools.has(name))return fn()
 const s=make('execute_tool',name,{'gen_ai.conversation.id':ctx.conversation,'gen_ai.tool.name':name,'gen_ai.tool.type':'function'},ctx.root)
 const item={name,span:s.spanContext().spanId}
 ctx.calls.push(item)
 try{
  const result=fn()
  if(result?.error)error(s,'tool_rejected')
  if(name==='read_tasks'&&Array.isArray(result?.reasons))s.setAttribute('shiftproof.reason_count',result.reasons.length)
  return result
 }catch(e){error(s,'tool_failed');throw e}finally{s.end()}
}
export const scoped=(ctx,fn)=>storage.run(ctx,fn)
export async function chat(phase,payload,fn){
 const ctx=storage.getStore()
 if(!ctx)return fn()
 const hash=digest(payload),duplicate=ctx.seen.has(hash)
 ctx.seen.add(hash)
 if(duplicate)ctx.duplicates++
 const s=make('chat','shiftproof-local',{'gen_ai.conversation.id':ctx.conversation,
  'gen_ai.provider.name':'llama.cpp','gen_ai.request.model':'shiftproof-local',
  'shiftproof.model':'Qwen3-4B-Instruct-2507','shiftproof.phase':phase,'shiftproof.same_request':duplicate,
  'shiftproof.ordinal':ctx.models.length+1},ctx.root)
 const item={span:s.spanContext().spanId,phase,requestSha256:hash}
 ctx.models.push(item)
 try{
  const r=await fn()
  const u=r.usage
  if(u&&Number.isInteger(u.prompt_tokens)&&Number.isInteger(u.completion_tokens)){
   s.setAttributes({'gen_ai.response.model':r.model,'gen_ai.usage.input_tokens':u.prompt_tokens,
    'gen_ai.usage.output_tokens':u.completion_tokens,'gen_ai.usage.total_tokens':u.total_tokens})
   item.id=r.id;item.usage=u
  }else error(s,'usage_missing')
  return r
 }catch(e){error(s,'inference_failed');throw e}finally{s.end()}
}
