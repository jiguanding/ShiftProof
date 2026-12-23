// A Matrix Client-Server API consumer. Only a private, local room is supported.
// The event's server-assigned sender ID is the sole authority for incoming mail.
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const home='http://127.0.0.1:8008/_matrix/client/v3';
const ids={maya:'@maya:shiftproof.test',sofia:'@sofia:shiftproof.test',clerk:'@clerk:shiftproof.test'};
const actorOf=id=>id===ids.maya?'lead':id===ids.sofia?'volunteer':null;
export async function matrixApi(path,token,body,method=body?'POST':'GET',retries=2){
 const response=await fetch(home+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
 const result=await response.json();
 if(response.status===429&&retries>0){
  const ms=Number(result.retry_after_ms??(Number(response.headers.get('retry-after'))*1000||7000));
  if(ms>0&&ms<=30000){await delay(ms+250);return matrixApi(path,token,body,method,retries-1)}
 }
 if(!response.ok)throw Error('Matrix request failed ('+response.status+' '+String(result.errcode??'unknown')+').');
 return result;
}
export async function login(user,password){
 if(!Object.hasOwn(ids,user)||typeof password!=='string'||!password)throw Error('Invalid Matrix user.');
 const result=await matrixApi('/login',null,{type:'m.login.password',identifier:{type:'m.id.user',user},password,
  initial_device_display_name:'ShiftProof loopback'});
 if(result.user_id!==ids[user]||!result.access_token)throw Error('Unexpected Matrix identity.');
 return {token:result.access_token,id:result.user_id};
}
export async function localLogin(user){
 if(!Object.hasOwn(ids,user))throw Error('Unknown test actor.');
 const file='.runtime/private/device-'+user+'.json';
 if(existsSync(file)){
  const {token}=JSON.parse(readFileSync(file));
  try{
   const {user_id}=await matrixApi('/account/whoami',token);
   if(user_id===ids[user])return {token,id:user_id};
  }catch(e){if(!e.message.includes('401'))throw e}
 }
 const result=await login(user,readFileSync('.runtime/private/'+user+'.txt','utf8').trim());
 writeFileSync(file,JSON.stringify(result),{mode:0o600});
 return result;
}
const enc=encodeURIComponent;
export function sendText(room,token,text,txn=randomUUID()){
 if(typeof text!=='string'||!text.trim()||text.length>600)throw Error('Enter a message of 1–600 characters.');
 return matrixApi('/rooms/'+enc(room)+'/send/m.room.message/'+enc(txn),token,{msgtype:'m.text',body:text},'PUT');
}
export function incoming(event){
 if(event.type!=='m.room.message'||event.content?.msgtype!=='m.text'||event.content?.['m.relates_to']||
    typeof event.event_id!=='string'||!event.event_id.startsWith('$')||!actorOf(event.sender))return null;
 const text=event.content.body;
 if(typeof text!=='string'||text.length>600||!text.trim())return null;
 return {actor:actorOf(event.sender),text,ref:{channel:'matrix',id:event.event_id,
  sender:event.sender,at:new Date(event.origin_server_ts).toISOString()}};
}
export async function connectMatrix({repo,review,idle}){
 const file='.runtime/private/matrix.json';
 const sessions=new Map();
 const clerk=await localLogin('clerk');
 let cfg=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;
 function save(){
  writeFileSync(file+'.tmp',JSON.stringify(cfg),{mode:0o600,flush:true});
  renameSync(file+'.tmp',file);
 }
 if(!cfg){
  const {room_id:room}=await matrixApi('/createRoom',clerk.token,{name:'Pantry dispatch',preset:'private_chat',
   creation_content:{'m.federate':false},invite:[ids.maya,ids.sofia]});
  const id=repo.create('matrix').state.id;
  cfg={room,id,cursor:null};
  save();
 }
 const path='/rooms/'+enc(cfg.room);
 for(const user of ['maya','sofia']){
  const p=await localLogin(user);
  await matrixApi(path+'/join',p.token,{});
 }
 if(repo.read(cfg.id).state.mode!=='matrix')throw Error('Invalid room binding.');
 let problem='',closed=false,processing=false;
 // Read backwards to a durable cursor, then deliver in server order. Save cursor
 // only after commit. A crash between commit and cursor is safe by event ID.
 async function poll(){
  let from=null,found=false;
  const stack=[];
  do{
   const params=new URLSearchParams({dir:'b',limit:'60',filter:JSON.stringify({types:['m.room.message']})});
   if(from)params.set('from',from);
   const {chunk,end}=await matrixApi(path+'/messages?'+params,clerk.token);
   for(const e of chunk){
    if(e.event_id===cfg.cursor){found=true;break}
    stack.push(e);
   }
   if(found||!end||end===from)break;
   from=end;
  }while(!closed);
  if(cfg.cursor&&!found)throw Error('Matrix history gap. Processing paused.');
  for(const event of stack.reverse()){
   if(closed||!idle())return;
   const data=incoming(event);
   const doc=repo.read(cfg.id);
   if(data&&!doc.state.events.some(e=>e.ref?.id===data.ref.id)){
    processing=true;
    try{
     const revision=1+Math.max(...doc.state.events.map(e=>e.revision));
     const result=await review({...data,revision,id:cfg.id},true);
     if(!result.ok)throw Error('OpenClaw did not finish. Retrying Matrix event.');
    }finally{processing=false}
   }
   cfg.cursor=event.event_id;save();
  }
  problem='';
 }
 async function run(){
  while(!closed){
   try{if(idle())await poll()}catch(e){problem=e.message;console.error('Matrix intake:',problem)}
   await delay(problem?5000:1500);
  }
 }
 void run();
 return {
  status:()=>({id:cfg.id,room:cfg.room,problem,processing}),
  stop(){closed=true},
  async signIn(user,password){
   if(!['maya','sofia'].includes(user))throw Error('Use a local Matrix test account.');
   const p=await login(user,password);
   const session=randomUUID();
   sessions.set(session,{...p,until:Date.now()+3600000});
   return {session,id:p.id};
  },
  async auth(session){
   const s=sessions.get(session);
   if(!s||s.until<Date.now())throw Error('Sign in to the local room.');
   const {user_id}=await matrixApi('/account/whoami',s.token);
   if(s.id!==user_id)throw Error('Account changed. Please sign in again.');
   return {actor:actorOf(s.id),token:s.token,id:s.id};
  },
  async send(session,text){
   const s=await this.auth(session);
   return sendText(cfg.room,s.token,text);
  },
  async signOut(session){
   const s=sessions.get(session);
   sessions.delete(session);
   if(s)await matrixApi('/logout',s.token,{});
   return {ok:true};
  }
 };
}
