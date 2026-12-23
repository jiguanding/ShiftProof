// Build the ordered request list from the transcript and the recorded
// original inputs. A trace cannot assert that another prompt was answered.
import assert from 'node:assert/strict';
import {expected as previous,lines} from '../inference.mjs';
import {hash,question as options} from '../../context/model.mjs';
import {question} from './reading.mjs';
import {body} from './lookup.mjs';
export {lines};
const expectedOne=(kind,request,reply)=>{
 const h=hash(JSON.stringify(request));
 assert.equal(h,reply.requestSha256);
 const {id,created,usage,model,raw,responseSha256}=reply;
 return {kind,requestSha256:h,id,created,usage,model,raw,responseSha256};
};
export function expected(r){
 const {guard:g,source:{text}}=r;
 if(g.version==='precision-rules')return [];
 if(g.version!=='precision-v7')return previous(r);
 if(!g.history){
  const fields=g.confirmation?.trace??[];
  return [...previous(r),...fields.map(({mode,task,response})=>expectedOne(mode,question(mode,text,task,g.raw[task]),response))];
 }
 const index=r.toolCalls[1].result.reasons;
 const calls=g.history.votes.map(v=>expectedOne(v.reverse?'reverse':'forward',options(text,index,v.reverse),v));
 for(const reply of g.history.check?.proof??[]){
  const note=index.find(x=>x.decision===reply.decision);
  calls.push(expectedOne(reply.kind,body(reply.kind,g.history.check.span.quote,note.reason),reply));
 }
 return calls;
}
export function check(r,row){
 const spec=expected(r);
 assert.equal(row.runId,r.openclaw.runId);
 assert.equal(row.calls.length,spec.length);
 for(const [i,q]of spec.entries()){
  const item=row.calls[i];
  assert.equal(item.requestSha256,q.requestSha256);
  assert.match(item.responseSha256,/^[a-f0-9]{64}$/);
  if(q.responseSha256)assert.equal(item.responseSha256,q.responseSha256);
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
