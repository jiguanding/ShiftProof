// One local, private socket. No TCP listener, shell, file read, or URL
// supplied by a client is accepted. Only the fixed inference path forwards.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {appendFileSync,statSync} from 'node:fs';
import {inferBytes} from './local.mjs';
import {hash} from '../context/model.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
const target=process.env.SP_SOCKET,container=process.env.REVIEW_CONTAINER??'shiftproof-review';
const log=process.argv[2];
assert.match(container,/^shiftproof-[a-zA-Z0-9_-]+$/);
assert.ok(target.endsWith('.sock')&&statSync(target).isSocket());
let child;
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{child?.kill();process.exit(0)});
for(let retries=0;retries<360;retries++){
 child=spawn('docker',['exec','-i',container,'node','/work/scripts/precision/native-child.mjs','--link'],{stdio:['pipe','pipe','pipe']});
 child.stdin.on('error',()=>{});
 let error='';
 child.stderr.on('data',d=>error+=d);
 for await(const line of createInterface({input:child.stdout,crlfDelay:Infinity})){
  const {id,body}=JSON.parse(line);
  retries=0;
  try{
   const input=JSON.parse(body);
   assert.ok(input.model==='shiftproof-local'&&input.stream===false&&input.max_tokens<=64&&body.length<=65536);
   const raw=await inferBytes(body,target,{timeout:110000});
   if(log){
    const {id:modelId,created,model,usage,choices}=JSON.parse(raw);
    assert.equal(choices.length,1);
    appendFileSync(log,JSON.stringify({id:modelId,created,model,usage,finish:choices[0].finish_reason,raw:choices[0].message.content,requestSha256:hash(body),responseSha256:hash(raw)})+'\n',{flush:true,mode:0o600});
   }
   child.stdin.write(JSON.stringify({id,raw})+'\n');
  }catch(e){
   console.error('Inference failed',e.message);
   child.stdin.write(JSON.stringify({id,raw:null})+'\n');
  }
 }
 if(retries===359)throw Error('No local inference channel. '+error.slice(0,200));
 await delay(500);
}
