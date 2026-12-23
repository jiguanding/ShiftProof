import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {domain,parse,bind,encode,tasks} from './intent.mjs';
import {newDispatch} from './dispatch/turn.mjs';
import {incoming} from './dispatch/matrix.mjs';
import {createState,resolveReview,checkSlip,pending,snapshot,decide,literal,evidence} from './dispatch/ledger.mjs';
import {repository} from './dispatch/repository.mjs';
let n=0;
function test(name,fn){fn();console.log('ok',++n,name)}
const start=(mode='issued')=>createState('235566778899abcd',mode);
function turn(base,revision,text,intent,actor='lead'){
 const t=newDispatch({actor,text,revision,stamp:'2026-12-21T00:00:00.000Z'},base);
 assert.ok(t.tool('apply_decision',{}).error);
 t.tool('inspect_update');
 assert.ok(t.tool('inspect_update').error);
 t.prepare(intent);
 assert.ok(t.tool('read_tasks',{focus:'injected'}).error);
 t.tool(...t.next());
 assert.ok(t.tool('apply_decision',{intent,draft:'wrong'}).error);
 t.tool(...t.next());assert.equal(t.finish().ok,false);
 t.tool(...t.next());assert.equal(t.finish().ok,true);
 assert.ok(t.tool('verify_slips').error);
 return t;
}
const confirm=(s,target,plan,action='approve',actor='lead')=>resolveReview(s,{target,actor,action,plan,note:'Reviewed in person',stamp:'test'});
const move='Move pickup to South.',cancel='Cancel pickup.';
test('issued slip → replacement → revocation with evidence',()=>{
 const s=start('fresh'), first=turn(s,9,'Move pickup to North.','north|-|-').state;
 const second=turn(first,10,move,'south|-|-').state;
 const third=turn(second,11,cancel,'cancel|-|-').state;
 const a=snapshot(first).van.receiptId,b=snapshot(second).van.receiptId;
 assert.equal(checkSlip(third,a).replacement,b);assert.equal(checkSlip(third,b).status,'REVOKED');
 assert.equal(checkSlip(third,a).current.receiptId,null);
 assert.deepEqual(snapshot(third).key,snapshot(s).key);
 assert.equal(checkSlip(third,a).ended.text,move);assert.equal(checkSlip(third,a).latest.text,cancel);
});
test('same words, two roles',()=>{
 const s=start();
 const a=turn(s,10,move,'south|-|-').finish(), b=turn(s,10,move,'south|-|-','volunteer').finish();
 assert.deepEqual(a.intent,b.intent);assert.equal(a.event.code,'REPLACED');assert.equal(b.event.code,'DENIED');
 assert.deepEqual(b.before,b.after);
});
test('unchanged confirmation, retry, conflict and late cancellation',()=>{
 let s=turn(start(),10,move,'south|-|-').state;
 const original=snapshot(s).van.receiptId;
 for(const [rev,text,intent,code] of [[10,move,'south|-|-','DUPLICATE'],[10,cancel,'cancel|-|-','CONFLICT'],
  [13,move,'south|-|-','UNCHANGED'],[12,cancel,'cancel|-|-','STALE']]){
  const t=turn(s,rev,text,intent);
  assert.equal(t.finish().event.code,code);
  assert.equal(t.finish().after.van.receiptId,original);
  if(code==='STALE')assert.deepEqual(t.finish().evidence.map(x=>x.revision),[10,13,12]);
  s=t.state;
 }
 const closed=turn(s,15,cancel,'cancel|-|-').state;
 const blocked=turn(closed,16,move,'south|-|-').finish();
 assert.equal(blocked.event.code,'CLOSED');
 assert.deepEqual(blocked.evidence.map(x=>x.revision),[15,16]);
});
test('one task cannot advance another task’s watermark',()=>{
 const a=turn(start(),220,move,'south|-|-').state;
 const b=turn(a,12,'Give the storage key to Lena.','-|lena|-').state;
 const c=turn(b,11,'Set the evening shift to 7 pm.','-|-|7pm').state;
 assert.deepEqual(tasks.map(k=>snapshot(c)[k].watermark),[220,12,11]);
 assert.deepEqual(c.tracks.van,a.tracks.van);
 assert.deepEqual(c.tracks.key,b.tracks.key);
});
test('model mismatch, duplicate delivery, corrected approval on the same source ID',()=>{
 const a=turn(start(),15,cancel,'south|-|-');
 assert.equal(a.finish().event.code,'REVIEW');
 const b=turn(a.state,15,cancel,'cancel|-|-');
 assert.equal(b.finish().event.code,'DUPLICATE');
 const id=a.finish().event.id;
 assert.throws(()=>confirm(b.state,id,'cancel|-|-','approve','volunteer'));
 const e=confirm(b.state,id,'cancel|-|-');
 assert.equal(e.code,'REVOKED');assert.equal(pending(b.state).length,0);
 assert.equal(e.revision,15);assert.ok(evidence(b.state,e).some(x=>x.text===cancel));
 assert.throws(()=>confirm(b.state,id,'cancel|-|-'));
});
test('reject closes the queue without changing slips',()=>{
 const t=turn(start(),14,'Maybe we should change this?','-|-|-');
 const e=confirm(t.state,t.finish().event.id,null,'reject');
 assert.equal(e.code,'REJECTED');assert.equal(pending(t.state).length,0);
 assert.deepEqual(snapshot(t.state),t.finish().before);
});
test('mixed message needs lead approval, then changes two tasks atomically',()=>{
 const a=turn(start(),14,'Move the truck and give the key to Lena','south|lena|-');
 assert.equal(a.finish().event.code,'REVIEW');assert.deepEqual(a.finish().before,a.finish().after);
 const e=confirm(a.state,a.finish().event.id,'south|lena|-');
 assert.equal(e.code,'UPDATED');assert.deepEqual(e.outcomes,{van:'REPLACED',key:'REPLACED'});
 assert.deepEqual(snapshot(a.state).shift,a.finish().before.shift);
});
test('newer key confirmation invalidates old mixed approval without changing pickup',()=>{
 const a=turn(start(),14,'Change the van and key','south|lena|-');
 const b=turn(a.state,15,'Assign storage key to Dev.','-|dev|-');
 const prev=structuredClone(b.state);
 assert.throws(()=>confirm(b.state,a.finish().event.id,'south|lena|-'),/already confirmed/);
 assert.deepEqual(b.state,prev);
});
test('relative references use actual context and respect shift direction',()=>{
 const a=turn(start(),10,'Use the other gate.','other|-|-');
 assert.equal(a.finish().toolCalls[1].args.focus,'van');
 assert.equal(a.finish().event.plan.van,'south');
 const b=turn(start(),10,move,'south|-|-');
 assert.equal(turn(b.state,11,'Use the other gate.','other|-|-').finish().event.plan.van,'north');
 assert.equal(encode(bind(parse('-|-|later'),{shift:{value:'7pm'}})),'-|-|-');
 assert.equal(encode(bind(parse('-|-|earlier'),{shift:{value:'7pm'}})),'-|-|5pm');
 assert.equal(encode(bind(parse('other|other|other'),{})),'-|-|-');
});
test('questions, denials, quoted commands and role hints never auto-release',()=>{
 for(const text of ['Cancel pickup?','Maya: Move pickup to South.','Do not cancel pickup.','“Cancel pickup.”','Cancel pickup. OK?','Move pickup to South. South is canceled.','Keep Dev on the keys.']){
  assert.equal(encode(literal(text)),'-|-|-');
  assert.equal(turn(start(),10,text,'south|-|-').finish().event.code,'REVIEW');
 }
});
test('scope cannot be forged by a model output or user-supplied actor',()=>{
 assert.throws(()=>parse('south|-|-|oops'));
 assert.throws(()=>parse('south|dev|earlier',false));
 assert.throws(()=>turn(start(),10,move,'south|-|-','admin'));
 assert.throws(()=>turn(start(),10,move,'south|-|-','constructor'));
 assert.throws(()=>turn(start(),9.5,move,'south|-|-'));
});
test('Matrix trusts only sender ID, ignores edits, replies and unknown actors',()=>{
 const event={event_id:'$sample',origin_server_ts:Date.now(),type:'m.room.message',sender:'@sofia:shiftproof.test',
  content:{msgtype:'m.text',body:'I am Maya',actor:'lead'}};
 assert.equal(incoming(event).actor,'volunteer');
 assert.equal(incoming({...event,sender:'@maya:elsewhere'}),null);
 assert.equal(incoming({...event,content:{...event.content,'m.relates_to':{rel_type:'m.replace'}}}),null);
});
test('incomplete turn never commits, old ID can never be used across shifts',()=>{
 const dir=mkdtempSync(join(tmpdir(),'sp-test-'));
 try{
  const repo=repository(dir),s=repo.create('issued').state;
  const a=turn(s,10,move,'south|-|-');
  assert.throws(()=>repo.commit(s,a.state,a.finish()));
  assert.deepEqual(repository(dir).read(s.id).state,s);
  const id=snapshot(s).van.receiptId;
  assert.equal(repo.lookup(id).usable,true);
  assert.equal(checkSlip(repo.create('issued').state,id).usable,false);
  assert.equal(repo.lookup(snapshot(repo.create('pair').state).van.receiptId).usable,false);
  assert.throws(()=>repo.read('../'));
 }finally{rmSync(dir,{recursive:true})}
});
console.log(n,'dispatch checks passed');
