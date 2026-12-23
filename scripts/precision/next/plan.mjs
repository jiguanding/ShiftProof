import {planner as build} from '../../context/reference.mjs';
import {extendPolicy} from './syntax.mjs';
import {reference} from './reference.mjs';
import {readAgain,complete} from './confirm.mjs';
import {assess} from './lookup.mjs';
export const version='precision-v7';
export function planner(source,state){
 const plan=build(source,state,{version,extendPolicy,reference,assess});
 let checked=false;
 const permitted=()=>!plan.req&&source.actor==='lead'&&!plan.guard.exact;
 function confirm(answers){
  if(checked)throw Error('Duplicate confirmation');
  checked=true;
  if(!permitted()){
   if(answers!==undefined)throw Error('Unexpected dispatch confirmation');
   return;
  }
  complete(source,plan.guard,answers);
 }
 async function reconsider(port){
  const answers=permitted()?await readAgain(source,plan.guard,port):undefined;
  confirm(answers);
 }
 return Object.assign(plan,{confirm,reconsider});
}
