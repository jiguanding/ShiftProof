import {randomBytes} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync, renameSync} from 'node:fs';
import {join} from 'node:path';

export const initialInbox=[
 ['#001','Maya','Sign printing confirmed at four.'],
 ['#002','Noah','Original van plan says North.'],
 ['#003','Sofia','Driver mentions South, awaiting lead.'],
 ['#004','Dev','Storage key is with me.'],
 ['#005','Lena','Can pick up the key later.'],
 ['#006','Ben','Around forty boxes, unconfirmed.'],
 ['#007','Leah','Still counting boxes.'],
 ['#008','Sofia','Hold until Maya checks.']
];
export const entry=e=>[e.id,e.sender,e.text];
export function fresh(id=null){
 return {id,watermark:8,closed:false,slips:[],events:[],storage:{id:'storage-key:4',holder:'Dev',state:'READY'}};
}
export const active=s=>s.slips.find(x=>x.status==='VALID');
export function snapshot(s){
 const slip=active(s);
 return {route:slip?.route??null,receiptId:slip?.id??null};
}
export function lookup(s,id){
 const slip=s.slips.find(x=>x.id===id);
 return {id,usable:slip?.status==='VALID',status:slip?.status??'UNKNOWN',
   issued:slip?.issued??null,ended:slip?.ended??null,reason:slip?.reason??'No such slip in this history.',
   replacement:slip?.replacement??null,current:snapshot(s),storage:s.storage};
}
export function directive(text){
 const t=text.trim();
 if(/^Cancel (?:the )?pickup[.!]?$/i.test(t))return 'cancel';
 const m=t.match(/^(?:Driver update: )?(?:Move|Switch|Change|Reroute) (?:(?:this|the) )?pickup to (?:the )?(North|South)(?: entrance)?[.!]?(?: (North|South) is (?:canceled|cancelled)\.)?$/i);
 if(!m||m[1].toLowerCase()===m[2]?.toLowerCase())return null;
 return m[1].toLowerCase();
}
// One source sequence per task. Only explicit, authorized and matched events
// advance the watermark. A repeated confirmation still fences off older mail.
export function decide(s,e,proposal){
 const old=active(s), target=directive(e.text);
 const prior=s.events.find(x=>x.revision===e.revision && x.sender===e.sender);
 let code,reason;
 if(prior){
  [code,reason]=prior.text===e.text ? ['DUPLICATE','Already processed this message'] : ['CONFLICT','Same sender and revision, different text'];
 }else if(e.role!=='Dispatch lead'){
  [code,reason]=['DENIED','Only the dispatch lead may change pickup'];
 }else if(e.revision<=s.watermark){
  [code,reason]=['STALE','Already confirmed revision '+s.watermark];
 }else if(s.closed){
  [code,reason]=['CLOSED','Pickup canceled. Start a new handoff'];
 }else if(!target||target!==proposal){
  [code,reason]=['REVIEW',target?'Model disagrees with the explicit instruction':'No supported, explicit instruction'];
 }else if(target==='cancel'&&!old){
  [code,reason]=['REVIEW','No active pickup to cancel'];
 }else{
  s.watermark=e.revision;
  if(target==='cancel'){
   [code,reason]=['REVOKED','Maya canceled pickup at '+e.id];
   Object.assign(old,{status:code,ended:e,reason});
   s.closed=true;
  }else{
   const route=target==='north'?'North entrance':'South entrance';
   if(route===old?.route){
    [code,reason]=['UNCHANGED','Confirmed the current route. No new slip'];
   }else{
    const id='pantry-van:'+e.revision+(s.id?'@'+s.id:'');
    if(old){
     [code,reason]=['REPLACED','Maya moved pickup to '+route+' at '+e.id];
     Object.assign(old,{status:code,ended:e,reason,replacement:id});
    }else [code,reason]=['ISSUED','Maya confirmed '+route+' at '+e.id];
    s.slips.push({id,route,issued:e,status:'VALID',reason:'Current pickup instruction'});
   }
  }
 }
 s.events.push({...e,proposal,code,reason});
 return {code,policy:code+' · '+reason};
}
export function original(){
 const s=fresh();
 decide(s,{id:'#009',sender:'Maya',role:'Dispatch lead',revision:9,text:'Move pickup to North.'},'north');
 return s;
}
// The HTTP service runs one turn at a time. Publish the candidate only after
// terminal attestation. An interrupted write leaves the last snapshot readable.
export function histories(dir){
 mkdirSync(dir,{recursive:true,mode:0o700});
 function path(id){
  if(typeof id!=='string'||!/^[a-f0-9]{12}$/.test(id))throw Error('Invalid history ID');
  return join(dir,id+'.json');
 }
 return {
  create(){
   const state=fresh(randomBytes(6).toString('hex'));
   writeFileSync(path(state.id),JSON.stringify({state,runs:[]}),{flag:'wx',mode:0o600});
   return state;
  },
  read(id){return JSON.parse(readFileSync(path(id),'utf8'))},
  commit(id,candidate,result){
   const {state,runs}=this.read(id);
   if(!result.ok||candidate.id!==id||candidate.events.length!==state.events.length+1||
      !result.openclaw?.runId)throw Error('Incomplete or outdated turn');
   const file=path(id);
   writeFileSync(file+'.tmp',JSON.stringify({state:candidate,runs:[...runs,result]}),{mode:0o600,flush:true});
   renameSync(file+'.tmp',file);
  }
 };
}
