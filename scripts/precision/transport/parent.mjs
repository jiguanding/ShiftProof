// The worker receives only the standard arguments for the pinned
// OpenClaw agent call. The invocation, response and session are bound
// in a separate local journal. A transport failure never submits twice.
import {fork} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const hash=s=>createHash('sha256').update(s).digest('hex');
export function rpcClient(executable,env){
 let child,meta;
 const stop=()=>{if(child&&!child.killed)child.kill('SIGTERM');child=null;meta=null};
 function wait(ms,args){
  const p=child;
  return new Promise((resolve,reject)=>{
   const clear=()=>{clearTimeout(timer);p.off('message',ok);p.off('error',bad);p.off('exit',bad)};
   const ok=x=>{clear();resolve(x)};
   const bad=()=>{clear();reject(Error('Gateway client process unavailable.'))};
   const timer=setTimeout(bad,ms);
   p.once('message',ok);p.once('error',bad);p.once('exit',bad);
   if(args)p.send(args,e=>{if(e)bad()});
  });
 }
 async function start(){
  if(child?.connected&&meta)return;
  stop();
  child=fork(new URL('./rpc.mjs',import.meta.url),[executable],{execArgv:[],env,stdio:['ignore','ignore','inherit','ipc']});
  child.on('error',()=>{});
  try{
   meta=await wait(600000);
   assert.equal(meta.version,'2026.12.17');assert.ok(meta.ready);
   console.log('OpenClaw Gateway client ready',meta.version,meta.entry);
  }catch(e){stop();throw e}
 }
 async function submit(args){
  try{
   await start();
   const started=Date.now();
   const result=await wait(127000,args);
   if(result.error)throw Error('Gateway RPC failed.');
   assert.equal(result.session,args[2]);
   const idempotencyKey=result.params.idempotencyKey;
   assert.deepEqual(result.params,{message:args.at(-1),sessionId:args[2],createSessionIfMissing:true,thinking:'off',deliver:false,timeout:110,idempotencyKey});
   const reply=JSON.parse(result.body);
   const run=reply.result?.meta?.agentMeta?.terminalReceipt?.runId;
   const proof={version:meta.version,entry:meta.entry,method:'agent',session:args[2],messageSha256:hash(args.at(-1)),deliver:false,thinking:'off',
    idempotencyKey,runId:run??null,replySha256:hash(result.body),started,ended:Date.now()};
   appendFileSync('.runtime/rpc.jsonl',JSON.stringify(proof)+'\n',{flush:true,mode:0o600});
   if(!run)console.error('Missing terminal receipt',Object.keys(reply).join(','));
   return {status:0,out:result.body,err:''};
  }catch(e){
   stop();console.error('OpenClaw request did not complete',e.message.slice(0,100));
   return {status:1,out:'',err:'Unverified Gateway response'};
  }
 }
 return {start,submit,stop};
}
