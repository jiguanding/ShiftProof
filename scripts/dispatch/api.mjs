import {limit,policy as readPolicy} from '../precision/access/rule.mjs';
import {withAdvice} from './advice.mjs';
import {screen,version,withScopedAdvice} from './scope.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {connectMatrix} from './matrix.mjs';
import {repository} from './repository.mjs';
import {newDispatch,dispatchSchemas} from './turn.mjs';
import {infer,encode} from '../intent.mjs';
import {resolve} from 'node:path';
import {planner,priorTool} from '../context/reference.mjs';
import {planner as release,version as releaseVersion} from '../context/release.mjs';
import {chooseBoth} from '../context/model.mjs';
import {version as contextVersion} from '../context/language.mjs';
import {planner as precision,version as preciseVersion} from '../precision/next/plan.mjs';
import {select as selectIncidents} from '../precision/next/lookup.mjs';
const precise=()=>process.env.SP_PRECISION==='1'&&(process.env.SP_DISPATCH_MODE??'release')==='release';
const files=new Map([
 ['/','dispatch.html'],['/dispatch.css','dispatch.css'],['/dispatch.mjs','dispatch.mjs'],
 ['/slip','check.html'],['/check.mjs','check.mjs'],['/room','room.html'],['/room.mjs','room.mjs'],
 ['/vendor/jsQR.js','vendor/jsQR.js'],['/vendor/qrcode.mjs','vendor/qrcode.mjs'],['/recorded','../ShiftProof-Scope.html']
]);
export function fileResponse(req,res){
 const path=req.url.split('?')[0];
 const contextual=['release','context'].includes(process.env.SP_DISPATCH_MODE??'release');
 const enhanced=precise()&&existsSync('app/precision-data.json');
 const name=enhanced&&path==='/recorded'&&existsSync('ShiftProof-Precision.html')?'../ShiftProof-Precision.html':
  enhanced&&path==='/dispatch.mjs'?'precision.mjs':contextual&&path==='/recorded'&&existsSync('ShiftProof-Context.html')?'../ShiftProof-Context.html':files.get(path);
 const archive=enhanced?'app/precision-data.json':contextual&&existsSync('app/context-data.json')?'app/context-data.json':'app/dispatch-data.json';
 if(!name||req.method!=='GET')return false;
 let data;
 try{data=readFileSync('app/'+name)}catch{res.writeHead(404);res.end('Missing local file.');return true}
 if(name==='dispatch.html'&&existsSync(archive)){
  data=data.toString().replace('id="archive">null',()=>'id="archive">'+readFileSync(archive,'utf8'));
 }
 const kind=name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript';
 res.writeHead(200,{'content-type':kind+'; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',
  'referrer-policy':'no-referrer','content-security-policy':"default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"+(name.startsWith('..')?"; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'":"")});
 res.end(data);return true;
}

export function dispatchApi({dir,run,idle,modelPort,model,withRoom}){
 const legacy=process.env.SP_DISPATCH_MODE==='legacy';
 const contextual=['release','context'].includes(process.env.SP_DISPATCH_MODE??'release');
 const isRelease=(process.env.SP_DISPATCH_MODE??'release')==='release';
 const edition=process.env.SP_DISPATCH_MODE==='v1'?'scope-v1':process.env.SP_DISPATCH_MODE==='v2'?'scope-v2':version;
 const repo=repository(resolve(dir,'dispatch'));
 let room=null,monitor=null;
 async function review(body,fromRoom=false){
  if(!idle())throw Error('A turn is in progress. Please retry.');
  const base=repo.read(body.id).state;
  if((base.mode==='matrix')!==fromRoom)throw Error('This shift accepts only authenticated room events.');
  if(base.mode==='pair'&&base.events.length>3)throw Error('Paired runs start from a fresh snapshot.');
  const stamp=new Date().toISOString();
  const turn=newDispatch({text:body.text,revision:body.revision,actor:body.actor,stamp,ref:fromRoom?body.ref:null},base,contextual?(precise()?limit(precision):isRelease?release:planner):null);
  const start=performance.now();
  let guard;
  monitor={id:base.id,turn,start};
  try{
   const required=()=>turn.plan?.guard?.history?.selected?
    [...dispatchSchemas.slice(0,2),priorTool,...dispatchSchemas.slice(2)]:dispatchSchemas;
   const result=await run(turn,contextual?required:dispatchSchemas,async()=>{
    const {source,toolCalls}=turn.finish();
    if(toolCalls.length===1&&!turn.next()){
     const raw=turn.plan?.req?null:await infer(source.text,modelPort);
     if(!legacy&&!contextual)guard=screen(source.text,raw,edition);
     turn.prepare(raw===null?null:encode(guard?.intent??raw));
     if(precise())await turn.plan.reconsider(modelPort);
    }
    if(turn.plan?.options){
     const list=turn.plan.options;
     if(precise())turn.plan.choose(...await selectIncidents(source.text,list,modelPort));
     else turn.plan.choose(await chooseBoth(source.text,list,modelPort));
    }
    return turn.next();
   });
   if(!result.ok)return result;
   if(contextual)guard=turn.plan.guard;
   const receipt={...result,...(guard?{guard}:{}),model,elapsedMs:Math.round(performance.now()-start)};
   repo.commit(base,turn.state,receipt);
   return receipt;
  }finally{monitor=null}
 }
 async function api(path,body,req){
  const session=req.headers['x-room-session'];
  if(path==='/info')return {readPolicy,model,room:room?.status()??null,busy:!idle(),scopeVersion:legacy?'legacy':precise()?preciseVersion:isRelease?releaseVersion:contextual?contextVersion:edition};
  if(path==='/progress'){
   if(!monitor||body.id!==monitor.id)return {active:false};
   // Only successful local MCP calls are counted. Nothing is committed yet.
   return {active:true,elapsedMs:Math.round(performance.now()-monitor.start),
    completed:monitor.turn.finish().toolCalls.map(c=>c.name)};
  }
  if(path==='/lookup')return repo.lookup(body.slip);
  if(path==='/start'){
   if(!['fresh','issued','pair'].includes(body.mode))throw Error('Choose an issued or a fresh shift.');
   return repo.create(body.mode);
  }
  if(path==='/history')return (legacy?withAdvice:withScopedAdvice)(repo.read(body.id));
  if(path==='/review')return review(body);
  if(path==='/resolve'){
   const {id,target,action,note,plan}=body;
   const isRoom=repo.read(id).state.mode==='matrix';
   const user=isRoom?await room?.auth(session):null;
   if(isRoom&&(!user||id!==room.status().id))throw Error('Authenticate with the bound room.');
   if(!idle())throw Error('A turn is in progress. Please retry.');
   return repo.resolve(id,{target,action,note,plan,actor:isRoom?user.actor:body.actor,stamp:new Date().toISOString(),
    ref:isRoom?{channel:'matrix-login',sender:user.id}:null});
  }
  if(!room)throw Error('Local room is not configured.');
  if(path==='/login')return room.signIn(body.user,body.password);
  if(path==='/send')return room.send(session,body.text);
  if(path==='/logout')return room.signOut(session);
  throw Error('Unknown request.');
 }
 return {api,stop:()=>room?.stop(),async start(){
  if(withRoom)room=await connectMatrix({repo,review,idle});
 }};
}
