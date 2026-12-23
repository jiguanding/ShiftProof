import {isDeepStrictEqual} from 'node:util';
import {domain,parse,scope,bind,encode,tasks} from '../intent.mjs';
import {actors,decide,checkSlip,validateInput,evidence,snapshot,find} from './ledger.mjs';

const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
export const dispatchSchemas=[
 {name:'inspect_update',description:'Read the untrusted pantry message and sender metadata.',inputSchema:object({})},
 {name:'read_tasks',description:'Read the actual records for tasks named by the proposed change. Empty focus means no task selected.',inputSchema:object({focus:{type:'string'}})},
 {name:'apply_decision',description:'Submit a bounded proposal. Policy validates authority, wording, and task revisions. Never issue a change by prose.',inputSchema:object({intent:{type:'string'},draft:{type:'string'}})},
 {name:'verify_slips',description:'Check all previous and current IDs and report unchanged tasks.',inputSchema:object({})}
];
export function verifyTransition(state,before){
 const after=snapshot(state);
 const checks=tasks.map(task=>{
  const old=before[task].receiptId,now=after[task].receiptId;
  const prior=old?checkSlip(state,old):null;
  if(state.tracks[task].slips.filter(x=>x.status==='VALID').length>1||
   (old&&prior.usable!==(old===now))||(now&&!checkSlip(state,now).usable))throw Error('Slip invariant failed');
  return {task,old,oldStatus:prior?.status??'NONE',current:now,usable:!!now,changed:old!==now};
 });
 return {after,checks};
}
export function newDispatch(body,base,planFactory=null){
 validateInput(body);
 const {text,actor,revision,stamp,ref=null}=body;
 const source={text,actor,revision,stamp,ref,...actors[actor]};
 const state=structuredClone(base),before=snapshot(state),calls=[];
 const plan=planFactory?.(source,state);
 let event,context,verification,intent;
 function prepare(raw){
  if(calls.length!==1||intent)throw Error('Classify once, after inspection.');
  intent=plan?plan.prepare(raw===null?null:parse(raw)):parse(raw);
 }
 function focus(){return plan?.guard?.requested??scope(intent)}
 function next(){
  if(verification)return null;
  if(!calls.length)return ['inspect_update',{}];
  if(!context)return intent?['read_tasks',{focus:focus().join('+')||'none'}]:null;
  if(plan?.options)return null;
  if(plan?.fetchArgs)return ['read_assignment',{...plan.fetchArgs}];
  if(!event)return ['apply_decision',{intent:encode(intent),draft:encode(bind(intent,context))}];
  return ['verify_slips',{}];
 }
 function tool(name,args={}){
  const expected=next();
  if(!expected||!isDeepStrictEqual([name,args],expected))return {error:'Call must match the next stage and its authorized arguments.'};
  let result;
  if(name==='inspect_update'){
   result={source,available:tasks.map(t=>domain[t].name)};
  }else if(name==='read_tasks'){
   context={};
   for(const task of focus()){
    const row=before[task],anchor=find(state,row.anchor);
    context[task]={...row,confirmation:anchor?.text??null,choices:domain[task].options};
   }
   result=plan?plan.afterRead(context):{context};
   if(plan)intent=plan.guard.intent;
  }else if(name==='read_assignment'){
   result=plan.fetch(args);
   intent=plan.guard.intent;
  }else if(name==='apply_decision'){
   event=decide(state,source,parse(args.draft,false));
   const selected=plan?.guard.history?.selected;
   if(selected){
    if(event.code!=='REVIEW')throw Error('Prior decisions require a new review');
    if(!event.links.includes(selected))event.links.push(selected);
   }
   result={code:event.code,reason:event.reason,plan:event.plan,links:event.links,outcomes:event.outcomes};
  }else{
   verification=verifyTransition(state,before);result=verification;
  }
  calls.push({name,args:structuredClone(args),result:structuredClone(result)});
  return structuredClone(result);
 }
 function finish(){
  return {ok:!!verification,shift:state.id,mode:state.mode,source,before,intent,event,
   evidence:event?evidence(state,event):[],...verification,toolCalls:calls};
 }
 return {state,tool,prepare,next,finish,plan};
}
