// Deterministic generative state-machine checks. No model or remote service.
import assert from 'node:assert/strict';
import {createState,checkSlip,snapshot,literal,decide,pending,resolveReview} from './dispatch/ledger.mjs';
import {tasks,blank,domain,encode,scope} from './intent.mjs';
let seed=1943919;
const next=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const pick=arr=>arr[Math.floor(next()*arr.length)];
const text={
 van:['Move pickup to North.','Move pickup to South.','Cancel pickup.'],
 key:['Assign storage key to Dev.','Give the storage key to Lena.','Cancel storage key handoff.'],
 shift:['Set evening shift to 5pm.','Move evening shift to 7 pm.','Cancel evening shift.']
};
const decisions={},counter={attempts:0,blockedApprovals:0,lookups:0};
const wrong=new Set(['REVIEW','DENIED','STALE','DUPLICATE','CONFLICT','CLOSED','REJECTED']);
function randomPlan(){
 const plan=blank();
 for(const k of tasks)if(next()<0.47)plan[k]=pick([...domain[k].options,'cancel']);
 return plan;
}
for(let i=1;i<=240;i++){
 const id=i.toString(16).padStart(16,'0');
 const state=createState(id,i%2?'issued':'fresh'),retired=new Map();
 for(let j=0;j<50;j++){
  const before=snapshot(state),tracks=structuredClone(state.tracks),queue=pending(state);
  const n=state.events.length,actor=next()<0.24?'volunteer':'lead';
  counter.attempts++;
  let e;
  if(queue.length&&next()<.27){
   const target=pick(queue).id,action=next()<.25?'reject':'approve',plan=encode(randomPlan());
   const args={target,actor,action,plan,note:'Explicit simulated lead decision',stamp:String(j)};
   try{e=resolveReview(state,args)}catch(err){
    assert.match(err.message,/Only the dispatch lead|Choose at least|already confirmed|was canceled|no active/);
    assert.equal(state.events.length,n);
    assert.deepEqual(state.tracks,tracks);
    counter.blockedApprovals++;continue;
   }
   assert.equal(actor,'lead');
   assert.throws(()=>resolveReview(state,args),/already closed/);
   assert.equal(state.events.length,n+1);
  }else{
   const k=pick(tasks);
   let message=next()<.24?'Should the '+k+' change?':pick(text[k]);
   let revision=Math.max(9,9+j-Math.floor(next()*9));
   const prev=state.events.filter(e=>e.kind==='message'&&e.sender===(actor==='lead'?'Maya':'Sofia'));
   if(prev.length&&next()<.13){const p=pick(prev);revision=p.revision;message=p.text}
   const proposed=next()<.18?randomPlan():literal(message);
   e=decide(state,{revision,text:message,actor,stamp:String(j)},proposed);
   if(actor!=='lead')assert.ok(['DENIED','CONFLICT','DUPLICATE'].includes(e.code));
   if(!wrong.has(e.code)){
    assert.equal(actor,'lead');assert.deepEqual(e.plan,literal(message));assert.equal(scope(e.plan).length,1);
   }
  }
  assert.equal(state.events.length,n+1);
  decisions[e.code]=(decisions[e.code]??0)+1;
  const after=snapshot(state);
  if(wrong.has(e.code))assert.deepEqual(state.tracks,tracks);
  for(const t of tasks){
   if(!Object.hasOwn(e.outcomes,t))assert.deepEqual(state.tracks[t],tracks[t]);
   else{
    assert.ok(e.revision>before[t].watermark);
    assert.equal(after[t].watermark,e.revision);assert.equal(after[t].anchor,e.id);
    assert.equal(after[t].value,e.plan[t]==='cancel'?null:e.plan[t]);
   }
   if(before[t].closed)assert.deepEqual(state.tracks[t],tracks[t]);
   const slips=state.tracks[t].slips;
   assert.ok(slips.filter(s=>s.status==='VALID').length<=1);
   assert.equal(new Set(slips.map(s=>s.id)).size,slips.length);
   for(const slip of slips){
    counter.lookups++;
    const result=checkSlip(state,slip.id);
    assert.equal(result.usable,slip.id===after[t].receiptId);
    if(retired.has(slip.id))assert.deepEqual(slip,retired.get(slip.id));
    if(!result.usable){
     assert.ok(result.ended);
     if(slip.status==='REPLACED')assert.ok(slips.some(s=>s.id===slip.replacement));
     retired.set(slip.id,structuredClone(slip));
    }
   }
  }
 }
}
for(const code of ['ISSUED','REPLACED','REVOKED','UPDATED','STALE','CLOSED','CONFLICT','DENIED','REJECTED','DUPLICATE','UNCHANGED','REVIEW'])assert.ok(decisions[code],code);
console.log('Generative checks passed',JSON.stringify({seed:1943919,...counter,decisions}));
