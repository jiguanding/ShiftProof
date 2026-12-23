import {directive} from '../history.mjs';
import {tasks, domain, blank, scope, encode, parse} from '../intent.mjs';

export const actors={lead:{sender:'Maya',role:'Dispatch lead'},volunteer:{sender:'Sofia',role:'Volunteer'}};
export const label=(task,value)=>domain[task].labels[domain[task].options.indexOf(value)]??(value==='cancel'?'Cancel':'No active slip');
export const active=t=>t.slips.find(s=>s.status==='VALID');
export function snapshot(state){
 return Object.fromEntries(tasks.map(k=>{
  const t=state.tracks[k], slip=active(t);
  return [k,{value:slip?.value??null,receiptId:slip?.id??null,watermark:t.watermark,anchor:t.anchor,closed:t.closed}];
 }));
}
const nextId=s=>'E'+String(s.events.length+1).padStart(3,'0');
export const pending=s=>s.events.filter(e=>e.code==='REVIEW'&&!s.events.some(x=>x.resolves===e.id));
export const find=(s,id)=>s.events.find(e=>e.id===id);
const summary=e=>e?{id:e.id,revision:e.revision,text:e.text,sender:e.sender,role:e.role,stamp:e.stamp,code:e.code,reason:e.reason,ref:e.ref}:null;
export const evidence=(s,e)=>[...new Set([...e.links,e.id])].map(id=>summary(find(s,id)));

export function checkSlip(state,id){
 const current=snapshot(state);
 for(const task of tasks){
  const s=state.tracks[task].slips.find(x=>x.id===id);
  if(!s)continue;
  const end=find(state,s.ended);
  return {id,task,value:s.value,status:s.status,usable:s.status==='VALID'&&current[task].receiptId===id,
   issued:summary(find(state,s.issued)),ended:summary(end),replacement:s.replacement??null,
   current:current[task],latest:summary(find(state,current[task].anchor)),reason:end?.reason??'Current instruction'};
 }
 return {id,status:'UNKNOWN',usable:false,reason:'This history has no matching slip.'};
}

// These are the only commands permitted to commit without a second human act.
// Broader natural language and all multi-task requests require confirmation.
export function literal(text){
 const p=blank(), route=directive(text);
 const key=text.trim().match(/^(?:Give|Assign) (?:the )?storage key to (Dev|Lena)[.!]?$/i);
 const shift=text.trim().match(/^(?:Move|Set) (?:the )?evening shift to (5|7) ?pm[.!]?$/i);
 if(route)p.van=route;
 else if(key)p.key=key[1].toLowerCase();
 else if(shift)p.shift=shift[1]+'pm';
 else if(/^Cancel (?:the )?evening shift[.!]?$/i.test(text.trim()))p.shift='cancel';
 else if(/^Cancel (?:the )?storage key handoff[.!]?$/i.test(text.trim()))p.key='cancel';
 return p;
}
function apply(state,e){
 const changes=[];
 for(const task of scope(e.plan)){
  const t=state.tracks[task], old=active(t), value=e.plan[task];
  t.watermark=e.revision;
  t.anchor=e.id;
  const code=value==='cancel'?'REVOKED':old?.value===value?'UNCHANGED':old?'REPLACED':'ISSUED';
  e.outcomes[task]=code;
  if(code==='UNCHANGED')continue;
  const id=task+'-'+e.revision+'@'+state.id;
  if(old){
   old.status=code;
   old.ended=e.id;
   if(code==='REPLACED')old.replacement=id;
  }
  if(code==='REVOKED')t.closed=true;
  else t.slips.push({id,value,issued:e.id,status:'VALID'});
  changes.push(domain[task].name+' '+(t.closed?'canceled':'→ '+label(task,value)));
 }
 const codes=Object.values(e.outcomes);
 e.code=codes.length===1?codes[0]:changes.length?'UPDATED':'UNCHANGED';
 e.reason=changes.length?e.sender+' · '+changes.join(' · '):'Confirmed in place. The existing slip still works.';
}
function link(state,e,task){
 const t=state.tracks[task];
 for(const id of [active(t)?.issued,t.anchor])if(id&&!e.links.includes(id))e.links.push(id);
}
// Preflight every task before changing any of them. A fresh approval cannot
// silently overwrite a confirmation that arrived after its source message.
function blocker(state,e,list){
 for(const k of list)link(state,e,k);
 for(const k of list){
  const t=state.tracks[k];
  if(t.closed)return ['CLOSED',domain[k].name+' was canceled at '+t.anchor+'. Start a new shift.'];
  if(t.watermark>=e.revision)return ['STALE',domain[k].name+' already confirmed at revision '+t.watermark+' ('+t.anchor+').'];
  if(e.plan[k]==='cancel'&&!active(t))return ['REVIEW','There is no active '+domain[k].name+' slip to cancel.'];
 }
}
export function validateInput({text,actor,revision}){
 if(!Object.hasOwn(actors,actor)||typeof actor!=='string'||typeof text!=='string'||!text.trim()||text.length>600||!Number.isSafeInteger(revision)||revision<9||revision>999999)
  throw Error('Use a sandbox sender, revision 9–999999 and a message of 1–600 characters.');
}
export function decide(state,source,plan){
 validateInput(source);
 const {actor,text,revision,stamp,ref=null}=source;
 const e={id:nextId(state),kind:'message',...actors[actor],text,revision,stamp,ref,plan:parse(encode(plan),false),links:[],outcomes:{}};
 const prior=state.events.find(x=>x.kind==='message'&&x.revision===revision&&x.sender===e.sender);
 const target=literal(text);
 const selected=[...new Set([...scope(target),...scope(plan)])];
 for(const task of selected)link(state,e,task);
 if(prior){
  e.links=[...new Set([...e.links,prior.id])];
  e.code=prior.text===text?'DUPLICATE':'CONFLICT';
  e.reason=(e.code==='DUPLICATE'?'Already received at ':'Revision already used with different text at ')+prior.id;
 }else if(actor!=='lead'){
  e.code='DENIED';e.reason='Only the dispatch lead may change this shift.';
 }else if(!scope(target).length||encode(target)!==encode(plan)){
  e.code='REVIEW';
  e.reason=scope(target).length?'The proposal differs from the explicit command.':'Check the original wording and confirm the affected tasks.';
 }else{
  const issue=blocker(state,e,selected);
  if(issue)[e.code,e.reason]=issue;else apply(state,e);
 }
 state.events.push(e);
 return e;
}
export function resolveReview(state,{target,action,actor,note,plan,stamp,ref=null}){
 if(actor!=='lead')throw Error('Only the dispatch lead may resolve a review.');
 const original=pending(state).find(e=>e.id===target);
 if(!original)throw Error('This review is already closed or does not exist.');
 if(!['approve','reject'].includes(action)||typeof note!=='string'||!note.trim()||note.length>300)throw Error('Select approve or reject and give a short reason.');
 const choice=action==='reject'?blank():parse(plan,false);
 const event={id:nextId(state),...actors.lead,kind:action,resolves:target,revision:original.revision,text:note.trim(),
  stamp,ref,plan:choice,links:[target],outcomes:{}};
 if(action==='reject'){
  event.code='REJECTED';event.reason='Lead declined the draft. No slip changed.';
 }else{
  if(!scope(choice).length)throw Error('Choose at least one task to approve, or decline this draft.');
  const stop=blocker(state,event,scope(choice));
  if(stop)throw Error(stop[1]+' Decline the old draft or correct its scope.');
  apply(state,event);
 }
 state.events.push(event);
 return event;
}

export function createState(id,mode='issued'){
 if(!['issued','fresh','matrix','pair'].includes(mode))throw Error('Unknown shift type');
 const state={id,mode,tracks:Object.fromEntries(tasks.map(k=>[k,{watermark:0,anchor:null,closed:false,slips:[]}])),events:[]};
 for(const [k,v,revision,text] of [
  ['key','dev',4,'Give the storage key to Dev.'],['shift','5pm',7,'Set the evening shift to 5 pm.'],['van','north',9,'Move pickup to North.']
 ]){
  if(k==='van'&&mode==='fresh')continue;
  const e={id:nextId(state),kind:'seed',...actors.lead,revision,text,stamp:null,ref:null,plan:{...blank(),[k]:v},links:[],outcomes:{}};
  apply(state,e);state.events.push(e);
 }
 return state;
}
