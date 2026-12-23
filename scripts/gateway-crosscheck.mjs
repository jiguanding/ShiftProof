// Compare ShiftProof's MCP-side observations with OpenClaw's own agent
// transcript. Read only the standalone, disposable reviewer's session store.
// Never bundle a database, full transcript, prompt or an arbitrary log.
import assert from 'node:assert/strict';
import {reference,matches} from './context/provenance.mjs';
import {readFileSync,readdirSync,existsSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {zstdDecompressSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
const root='evidence/dispatch/';
const read=f=>JSON.parse(readFileSync(f,'utf8'));
function runs(custom=null){
 const found=new Map();
 function visit(item){
  if(Array.isArray(item)){for(const row of item)visit(row);return}
  if(item.openclaw?.runId){
   const id=item.openclaw.runId;
   if(found.has(id))assert.deepEqual(found.get(id),item,'Conflicting exported run ID');
   found.set(id,item);
  }else if(item.runs)visit(item.runs);
  else if(item.histories)visit(Object.values(item.histories));
  else if(item.results)visit(item.results);
  else if(item.history){if(item.pair)visit(item.pair);visit(item.history)}
  else if(!item.manual)throw Error('Expected a dispatch receipt or a history export.');
 }
 if(custom)visit(read(custom));
 else for(const name of ['pair','control','history','reviews','matrix','study','replication','film','stress']){
  visit(read(root+name+'.json'));
 }
 assert.ok(found.size>0);
 return found;
}
export function verifySupplement(file,excerpts){
 verifySnapshots(read(excerpts),runs(file));
}
function collect(db,expected,store,session=null){
 const toolCalls=db.prepare("SELECT session_id,seq,event_json,event_zstd FROM transcript_events WHERE message_role IN ('assistant','toolResult') AND session_id "+(session?'= ?':"GLOB 'shiftproof-*'")+" ORDER BY session_id,seq");
 for(const row of toolCalls.iterate(...(session?[session]:[]))){
  const raw=row.event_zstd?zstdDecompressSync(row.event_zstd).toString('utf8'):row.event_json;
  const {message:m,timestamp}=JSON.parse(raw);
  const id=m?.__openclaw?.runId;
  if(!expected.has(id))continue;
  const base={sequence:row.seq,timestamp};
  let evt;
  if(m.role==='assistant'&&m.content?.[0]?.type==='toolCall'){
   assert.equal(m.content.length,1);
   const c=m.content[0];
   evt={...base,role:m.role,callId:c.id,name:c.name,args:c.arguments};
  }else if(m.role==='toolResult'){
   evt={...base,role:m.role,callId:m.toolCallId,name:m.toolName,server:m.details.mcpServer,
    tool:m.details.mcpTool,isError:m.isError,result:m.details.structuredContent};
  }else continue;
  const record=store[id]??={session:row.session_id,events:[]};
  assert.equal(record.session,row.session_id);
  record.events.push(evt);
 }
}
export function verifySnapshots(store,expected,initial=false){
 const ids=new Set(),sessions=new Set();
 for(const [id,r] of expected){
  const row=store[id];
  assert.ok(row,'Missing Gateway transcript for '+id);
  assert.match(row.session,/^shiftproof-[a-f0-9]{16}$/);
  assert.ok(!sessions.has(row.session),'Session reused');sessions.add(row.session);
  const names=['inspect_update','read_tasks','apply_decision','verify_slips'];
  if(['context-v4','context-v5','precision-v6','precision-v7','precision-rules'].includes(r.guard?.version)&&r.guard.history?.selected)names.splice(2,0,'read_assignment');
  assert.equal(row.events.length,names.length*2);
  if(!initial&&['context-v4','context-v5','precision-v6','precision-v7','precision-rules'].includes(r.guard?.version))assert.ok(matches(r,row),'Receipt references a different Gateway session or call');
  assert.deepEqual(r.toolCalls.map(c=>c.name),names);
  let n=-1;
  for(const [i,c] of r.toolCalls.entries()){
   const a=row.events[2*i],b=row.events[2*i+1],name='shiftproof__'+c.name;
   assert.ok(a.sequence>n&&b.sequence>a.sequence);n=b.sequence;
   assert.ok(Number.isFinite(Date.parse(a.timestamp))&&Number.isFinite(Date.parse(b.timestamp)));
   assert.match(a.callId,/^call_[a-f0-9]{24}$/);
   assert.ok(!ids.has(a.callId),'Call ID reused');ids.add(a.callId);
   assert.deepEqual([a.role,b.role,a.name,b.name,b.callId,b.server,b.tool,b.isError],
    ['assistant','toolResult',name,name,a.callId,'shiftproof',c.name,false]);
   assert.deepEqual(a.args,c.args);
   assert.ok(isDeepStrictEqual(b.result,c.result),'Gateway result mismatch in '+id+' '+c.name);
   assert.equal(r.openclaw.successfulToolNames[i],name);
  }
 }
 assert.equal(Object.keys(store).length,expected.size);
 if(!initial)console.log('Gateway transcript matched',sessions.size,'sessions,',ids.size,'unique tool call IDs, arguments and structured results.');
}
// Check just the newly completed session before the staged state is committed.
export async function crosscheckSession(file,session,r,captured=null){
 const {DatabaseSync}=await import('node:sqlite');
 const expected=new Map([[r.openclaw.runId,r]]),store={};
 const db=new DatabaseSync(file,{readOnly:true,timeout:3000});
 try{collect(db,expected,store,session)}finally{db.close()}
 verifySnapshots(store,expected,true);
 if(captured){
  const id=r.openclaw.runId;
  assert.match(id,/^[a-f0-9-]{36}$/);
  writeFileSync(join(captured,id+'.json'),JSON.stringify(store[id])+'\n',{flag:'wx',mode:0o600,flush:true});
 }
 return reference(r.openclaw.runId,store[r.openclaw.runId],r.toolCalls);
}
export async function extract(expected,live=false){
 const {DatabaseSync}=await import('node:sqlite');
 const store={};
 const current=new Set([...expected].filter(([,r])=>['context-v5','precision-v6','precision-v7','precision-rules'].includes(r.guard?.version)).map(([id])=>id));
 for(const dir of readdirSync('.runtime').filter(d=>/^review-[a-zA-Z0-9]+$/.test(d))){
  const folder=join('.runtime',dir,'sessions');
  if(current.size&&existsSync(folder)){
   for(const name of readdirSync(folder)){
    const id=name.slice(0,-5);
    if(!name.endsWith('.json')||!current.has(id))continue;
    assert.ok(!store[id],'Duplicate exported session.');
    store[id]=read(join(folder,name));
   }
  }
  if(current.size===expected.size)continue;
  const file=join('.runtime',dir,'state/agents/main/agent/openclaw-agent.sqlite');
  if(!existsSync(file))continue;
  const db=new DatabaseSync(file,{readOnly:true,timeout:5000});
  try{collect(db,expected,store)}finally{db.close()}
 }
 verifySnapshots(store,expected);
 if(live){
  assert.equal(process.platform,'linux','Use docker exec in the isolated reviewer.');
  const fresh={};
  for(const dir of readdirSync('/tmp').filter(d=>/^shiftproof-review-[a-zA-Z0-9]+$/.test(d))){
   const file=join('/tmp',dir,'agents/main/agent/openclaw-agent.sqlite');
   if(!existsSync(file))continue;
   const db=new DatabaseSync(file,{readOnly:true,timeout:5000});
   try{collect(db,expected,fresh)}finally{db.close()}
  }
  const n=Object.keys(fresh).length;
  assert.ok(n>0,'No requested sessions found in this container.');
  for(const [id,row] of Object.entries(fresh))assert.deepEqual(row,store[id],'Native transcript changed since commit.');
  console.log('Re-read',n,'of',expected.size,'selected sessions directly from this running Gateway database.');
 }
 return store;
}
if(import.meta.main){
 const args=process.argv.slice(2);
 const custom=args[0]==='--history'?args[1]:null;
 if(args[0]==='--history'&&!custom)throw Error('Supply a receipt or exported history JSON.');
 const expected=runs(custom),target=root+'gateway-excerpts.json';
 if(args.includes('--extract')||custom){
  const store=await extract(expected,args.includes('--native'));
  if(args.includes('--extract')&&!custom)writeFileSync(target,JSON.stringify(store,null,2)+'\n',{flag:'wx'});
  else if(custom&&args[2]&&!args[2].startsWith('--'))writeFileSync(args[2],JSON.stringify(store,null,2)+'\n',{flag:'wx'});
 }else verifySnapshots(read(target),expected);
}
