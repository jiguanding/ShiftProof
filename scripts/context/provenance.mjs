// This is a consistency check against an independent component of the local
// runner. It isn't a signature or remote attestation. A host owner could edit
// both stores. Match IDs, sequence and contents before publishing the change.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
 return value;
}
function binding(runId,session,callIds,toolCalls){
 return createHash('sha256').update(JSON.stringify(canonical({runId,session,callIds,toolCalls}))).digest('hex');
}
export function reference(runId,row,toolCalls){
 const session=row.session,callIds=row.events.filter(e=>e.role==='assistant').map(e=>e.callId);
 return {session,callIds,sha256:binding(runId,session,callIds,toolCalls)};
}
export function matches(r,row=null){
 const {runId,transcript}=r.openclaw??{};
 if(!transcript||!/^shiftproof-[a-f0-9]{16}$/.test(transcript.session))return false;
 const {session,callIds,sha256}=transcript;
 return Array.isArray(callIds)&&callIds.length===r.toolCalls.length&&
  new Set(callIds).size===callIds.length&&callIds.every(id=>/^call_[a-f0-9]{24}$/.test(id))&&
  sha256===binding(runId,session,callIds,r.toolCalls)&&
  (!row||isDeepStrictEqual(reference(runId,row,r.toolCalls),transcript));
}
