// The transport keeps only bounded responses and per-payload digests.
// Rebuild each request from the same message and MCP reason set. The
// service cannot select a test case or affect which outcomes are scored.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {question,hash} from '../context/model.mjs';
import {checkRequest} from './verify-match.mjs';
import {domain,tasks,encode} from '../intent.mjs';
const adapter=readFileSync('scripts/intent.mjs','utf8');
const system=adapter.split('const system=`')[1].split('`;')[0];
const grammar='root ::= '+tasks.map((t,i)=>JSON.stringify(['Pickup=',', Key=',', Shift='][i])+' ('+['none',...domain[t].options,'other',...(t==='shift'?['later','earlier']:[]),'cancel'].map(v=>JSON.stringify(v)).join(' | ')+')').join(' ');
export function ordinaryRequest(text){
 const messages=[{role:'system',content:system},{role:'user',content:JSON.stringify(text)+' =>'}];
 return {model:'shiftproof-local',messages,grammar,max_tokens:36,temperature:0,seed:42,stream:false};
}
export function expected(r){
 const {guard:g,source:{text}}=r;
 if(!g.history){
  return [{kind:'dispatch',requestSha256:hash(JSON.stringify(ordinaryRequest(text))),proposal:encode(g.raw)}];
 }
 const index=r.toolCalls[1].result.reasons;
 const calls=g.history.votes.map(v=>({kind:v.reverse?'reverse':'forward',request:question(text,index,v.reverse),reply:v}));
 for(const reply of g.history.check?.proof??[]){
  const note=index.find(x=>x.decision===reply.decision);
  calls.push({kind:reply.kind,request:checkRequest(reply.kind,g.history.check.span.quote,note.reason),reply});
 }
 return calls.map(({kind,request,reply})=>{
  const h=hash(JSON.stringify(request));
  assert.equal(h,reply.requestSha256);
  const {id,created,usage,model,raw}=reply;
  return {kind,requestSha256:h,id,created,usage,model,raw};
 });
}
export const lines=file=>readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));
export function check(r,row){
 const spec=expected(r);
 assert.equal(row.runId,r.openclaw.runId);assert.equal(row.calls.length,spec.length);
 for(const [i,q]of spec.entries()){
  const item=row.calls[i];
  assert.equal(item.requestSha256,q.requestSha256);
  assert.match(item.responseSha256,/^[a-f0-9]{64}$/);
  assert.equal(item.finish,'stop');
  assert.ok(item.id&&item.created>0&&item.model==='shiftproof-local');
  assert.ok(item.usage.completion_tokens>0&&item.usage.prompt_tokens>0);
  assert.equal(item.usage.total_tokens,item.usage.prompt_tokens+item.usage.completion_tokens);
  if(q.kind==='dispatch')assert.equal(item.raw.trim().replace(/^Pickup=/,'').replace(', Key=','|').replace(', Shift=','|').replaceAll('none','-'),q.proposal);
  else for(const key of ['id','created','usage','raw','model'])assert.deepEqual(item[key],q[key]);
 }
}
export function bindLog(records,logs){
 const attached=[];let cursor=logs.length;
 // Walk backwards. A failed, uncommitted transport attempt must never
 // replace the final successful request, even for identical message text.
 for(const r of [...records].reverse()){
  const calls=[];
  for(const q of expected(r).reverse()){
   let item;
   while(cursor>0){
    const candidate=logs[--cursor];
    if(candidate.requestSha256===q.requestSha256&&(!q.id||candidate.id===q.id)){item=candidate;break}
   }
   assert.ok(item,'Missing inference transport record for '+r.openclaw.runId+' '+q.kind);
   calls.unshift(item);
  }
  const group={runId:r.openclaw.runId,calls};
  check(r,group);attached.unshift(group);
 }
 return attached;
}
