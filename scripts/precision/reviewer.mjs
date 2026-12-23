// One foreground session for local review on arm64. The existing
// launchers remain the source of truth for the serving code and backend.
// No scheduling, external chat, credentials, change of machine settings
// or automatic browser actions. The owner ends the session with Ctrl+C.
import {existsSync,readFileSync,openSync,closeSync,unlinkSync,statSync,rmdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {get} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import {policy} from './access/rule.mjs';
const options=['v7'];
const args=new Set(process.argv.slice(2));
const help=`node scripts/precision/reviewer.mjs [--chat] [--check] [--cpu] [--v7]

Run from the source root with Node.js 24 and Docker on ARM64.
macOS uses native inference. --cpu selects llama.cpp in Linux Docker.
Install once with SP_MATRIX=0 bash scripts/setup-arm64.sh. For the local
fictional Matrix room use bash scripts/setup-arm64.sh and add --chat here.
The first native start fetches the pinned llama.cpp build if needed.
--check tests local prerequisites only. It starts no model or reviewer.
Stop the reviewer with Ctrl+C.
See docs/Reproduction.md for experiments.`;
if(args.has('--help')){console.log(help);process.exit(0)}
if([...args].some(k=>!['--chat','--check','--cpu',...options.map(v=>'--'+v)].includes(k))||options.filter(v=>args.has('--'+v)).length>1){
 console.error(help);process.exit(2);
}
const needed=value=>{if(!existsSync(value))throw Error('Missing '+value+'. Check the setup instructions.')};
function version(){return 'v7'}
function free(port){
 return new Promise((resolve,reject)=>{
  const server=createServer();
  server.once('error',()=>reject(Error('Port '+port+' is unavailable. Check for a running reviewer.')));
  server.listen(port,'127.0.0.1',()=>server.close(resolve));
 });
}
function modelReady(socketPath){
 return new Promise(resolve=>{
  const req=get({socketPath,path:'/health'},res=>{res.resume();resolve(res.statusCode===200)});
  req.on('error',()=>resolve(false));req.setTimeout(1000,()=>req.destroy());
 });
}
const inspect=(...opts)=>spawnSync('docker',opts,{stdio:'ignore',timeout:12000}).status===0;
const cpu=args.has('--cpu')||process.platform==='linux';
async function preflight(){
 if(!['linux','darwin'].includes(process.platform)||process.arch!=='arm64'||Number(process.versions.node.split('.')[0])<24)
  throw Error('Use an ARM64 Mac or Linux host with Node.js 24. See docs/Reproduction.md for other options.');
 if(cpu)needed('.runtime/llama/llama-b13574/llama-server');
 for(const f of ['.runtime/dispatch.gguf','app/dispatch.mjs','app/dispatch.html'])needed(f);
 if(!inspect('version'))throw Error('Docker is unavailable. Start Docker and try again.');
 if(!inspect('volume','inspect',process.env.CLAW_VOLUME??'shiftproof-claw-001'))
  throw Error('OpenClaw volume missing. Run the setup command in the guide first.');
 if(args.has('--chat')&&!inspect('container','inspect',process.env.SP_CHAT_CONTAINER??'shiftproof-chat'))
  throw Error('Local room missing. Use the setup command with Matrix enabled.');
 if(inspect('container','inspect','shiftproof-review'))throw Error('A reviewer already exists. Use that session or stop it first.');
 await free(19775);await free(19776);
 const engine=version();
 console.log('Local prerequisites available for '+engine+' · '+(cpu?'Linux CPU':'native')+' · '+(args.has('--chat')?'sandbox Matrix':'without chat'));
 return engine;
}
const id='shiftproof-judge-'+randomUUID().slice(0,12),marker='.runtime/'+id,log=marker+'.log';
const env={...process.env,SP_MATRIX:args.has('--chat')?'1':'0',SP_ENGINE:cpu?'linux':'native',SP_GATEWAY_CLIENT:'sdk',SP_CACHE:'0',
 SP_WORKER_PORT:'19776',SP_REVIEW_PORT:'19775',SHIFTPROOF_BASE_PORT:'19772',REVIEW_CONTAINER:id};
const children=[];
let interrupt,closing=false;
const stopped=new Promise(done=>interrupt=done);
for(const sig of ['SIGINT','SIGTERM','SIGHUP'])process.on(sig,()=>{closing=true;interrupt()});
function start(command,args,label){
 const fd=openSync(log,'a',0o600);
 let child;
 try{child=spawn(command,args,{env,detached:true,stdio:['ignore',fd,fd]})}finally{closeSync(fd)}
 const item={child,label,done:false};
 children.push(item);
 item.exit=new Promise(resolve=>{
  const finish=()=>{item.done=true;resolve();if(!closing)interrupt(label)};
  child.once('error',finish);
  child.once('exit',finish);
 });
}
async function until(name,test,maxSeconds){
 const deadline=Date.now()+1000*maxSeconds;
 while(!closing){
  const failed=children.find(c=>c.done);
  if(failed)throw Error(failed.label+' exited during startup.');
  if(await test())return;
  if(Date.now()>=deadline)throw Error(name+' did not respond in time.');
  await delay(600);
 }
 throw Error('Stopped during startup.');
}
async function shutdown(){
 closing=true;
 for(const entry of children.toReversed()){
  if(entry.done)continue;
  entry.child.kill('SIGTERM');
  await Promise.race([entry.exit,delay(15000,null,{ref:false})]);
  if(!entry.done){
   try{process.kill(-entry.child.pid,'SIGKILL')}catch{}
   await entry.exit;
  }
 }
 // A new, random name is reserved for this foreground session only.
 if(children.some(c=>c.label==='OpenClaw')&&inspect('container','inspect',id))inspect('stop','-t','5',id);
 if(existsSync(marker)){
  const path=readFileSync(marker,'utf8').trim();
  if(/^\/tmp\/shiftproof-local-[A-Za-z0-9]+\/inference\.sock$/.test(path)){
   if(existsSync(path)&&statSync(path).isSocket())unlinkSync(path);
   try{rmdirSync(dirname(path))}catch{}
  }
  unlinkSync(marker);
 }
}
async function run(){
 const arm=await preflight();
 if(args.has('--check')||closing)return;
 console.log('Starting local inference. Private log · '+log);
 if(!cpu){
  start('bash',['scripts/precision/native.sh',marker],'llama.cpp');
  await until('Model',async()=>{
   if(!existsSync(marker))return false;
   const path=readFileSync(marker,'utf8').trim();
   if(!path||!await modelReady(path))return false;
   env.SP_SOCKET=path;return true;
  },900);
 }else delete env.LLAMA_SERVER_BIN;
 console.log('Starting the local Gateway, reviewer and worker lookup…');
 start('bash',['scripts/precision/access/serve.sh',arm],'OpenClaw');
 start(process.execPath,['scripts/docker-loopback.mjs'],'Browser relay');
 const base='http://127.0.0.1:19775';
 await until('Reviewer',async()=>{
  let info,worker;
  try{
   const response=await fetch(base+'/api/dispatch/info',{method:'POST',body:'{}',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(3500)});
   if(!response.ok)return false;
   info=await response.json();
   worker=await fetch('http://127.0.0.1:19776/slip',{signal:AbortSignal.timeout(3000)});
   await worker.text();
  }catch{return false}
  if(info.scopeVersion!=='precision-'+arm||info.readPolicy!==policy)throw Error('Unexpected reviewer or access policy.');
  return worker.ok;
 },420);
 if(closing)return;
 console.log('ShiftProof '+arm+' · '+policy+' is ready. Ctrl+C stops this session.\nReview  '+base+'/#compare\nHistory '+base+'/#sources/live\nWorker  http://127.0.0.1:19776/slip');
 const why=await stopped;
 if(why)throw Error(why+' stopped.');
}
try{await run()}catch(e){
 if(!closing){console.error(e.message);if(children.length)console.error('Inspect '+log);process.exitCode=1}
}finally{await shutdown()}

