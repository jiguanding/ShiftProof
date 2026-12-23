// One cached import of the installed OpenClaw SDK per local reviewer.
// The SDK still sends an individual agent request for each CLI-equivalent
// invocation. No tool, target, record or inference is implemented here.
import {randomUUID} from 'node:crypto';
import {realpathSync,readFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
assert.ok(process.send&&process.platform==='linux');
const home=dirname(realpathSync(process.argv[2]));
const pkg=JSON.parse(readFileSync(join(home,'package.json'),'utf8'));
assert.equal(pkg.name,'openclaw');assert.equal(pkg.version,'2026.12.17');
const entry=pkg.exports['./plugin-sdk/gateway-runtime'].default;
const {callGatewayFromCli}=await import(pathToFileURL(resolve(home,entry)).href);
assert.equal(typeof callGatewayFromCli,'function');
process.on('disconnect',()=>process.exit(0));
let running=false;
process.on('message',async args=>{
 if(running)throw Error('One local turn at a time');
 running=true;
 const session=args[2],message=args.at(-1);
 try{
  assert.deepEqual(args,['agent','--session-id',session,'--thinking','off','--json','--timeout','110','--message',message]);
  assert.match(session,/^shiftproof-[a-f0-9]{16}$/);
  assert.ok(typeof message==='string'&&message.length<=1000);
  const params={message,sessionId:session,createSessionIfMissing:true,thinking:'off',deliver:false,
   timeout:110,idempotencyKey:randomUUID()};
  const reply=await callGatewayFromCli('agent',{timeout:'125000',expectFinal:true,json:true},params,
   {progress:false,expectFinal:true,clientName:'cli',mode:'cli'});
  process.send({session,params,body:JSON.stringify(reply)});
 }catch(err){
  console.error('Gateway API failed',err.name,String(err.message).replace(/[A-Za-z0-9_=-]{24,}/g,'[id]').slice(0,220));
  process.send({session,error:true});
 }finally{running=false}
});
process.send({ready:true,entry,version:pkg.version});
