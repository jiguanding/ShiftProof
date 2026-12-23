import {randomBytes} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {createState,snapshot,evidence,resolveReview,checkSlip} from './ledger.mjs';
import {verifyTransition,dispatchSchemas} from './turn.mjs';

import {matches} from '../context/provenance.mjs';

export function attested(r){
 const names=dispatchSchemas.map(x=>x.name);
 if(['context-v4','context-v5','precision-v6','precision-v7','precision-rules'].includes(r.guard?.version)&&r.guard?.history?.selected)names.splice(2,0,'read_assignment');
 return r.ok&&/^[a-f0-9-]{36}$/.test(r.openclaw?.runId??'')&&
  isDeepStrictEqual(r.openclaw.successfulToolNames,names.map(name=>'shiftproof__'+name))&&
  isDeepStrictEqual(r.toolCalls?.map(x=>x.name),names)&&
  (!['context-v4','context-v5','precision-v6','precision-v7','precision-rules'].includes(r.guard?.version)||matches(r));
}
export function repository(dir){
 mkdirSync(dir,{recursive:true,mode:0o700});
 function path(id){
  if(typeof id!=='string'||!/^[a-f0-9]{16}$/.test(id))throw Error('Invalid shift ID');
  return join(dir,id+'.json');
 }
 function read(id){
  try{return JSON.parse(readFileSync(path(id),'utf8'))}catch{throw Error('No such local shift. Start a new shift.')}
 }
 function create(mode){
  const state=createState(randomBytes(8).toString('hex'),mode);
  const doc={state,runs:[]};
  writeFileSync(path(state.id),JSON.stringify(doc),{flag:'wx',mode:0o600,flush:true});
  return doc;
 }
 function persist(doc,base,next,result){
  if(!isDeepStrictEqual(doc.state,base)||next.events.length!==base.events.length+1||
     next.id!==base.id||!isDeepStrictEqual(next.events.at(-1),result.event))throw Error('This shift changed. Reload before retrying.');
  const target=path(base.id);
  writeFileSync(target+'.tmp',JSON.stringify({state:next,runs:[...doc.runs,result]}),{mode:0o600,flush:true});
  renameSync(target+'.tmp',target);
 }
 function commit(base,next,result){
  if(!attested(result))throw Error('Missing complete Gateway receipt');
  persist(read(base.id),base,next,result);
 }
 function resolve(id,input){
  const doc=read(id),base=doc.state, state=structuredClone(base);
  const before=snapshot(base);
  const event=resolveReview(state,input);
  const r={ok:true,shift:id,mode:state.mode,manual:true,event,evidence:evidence(state,event),before,...verifyTransition(state,before)};
  persist(doc,base,state,r);
  return r;
 }
 function lookup(id){
  if(typeof id!=='string'||!/^(van|key|shift)-[1-9][0-9]{0,5}@[a-f0-9]{16}$/.test(id))return {id,status:'UNKNOWN',usable:false};
  const state=read(id.split('@')[1]).state;
  const info=checkSlip(state,id);
  if(state.mode==='pair')return {id,status:'SIMULATION',usable:false};
  return info;
 }
 return {read,create,commit,resolve,lookup};
}
