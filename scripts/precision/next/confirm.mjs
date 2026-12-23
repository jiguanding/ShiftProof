// A check on a hidden proposal can only affect a lead's review draft.
// The normal task focus, model output and proposal to MCP stay identical.
// The first two prompts do not reveal the first reader's chosen option.
import assert from 'node:assert/strict';
import {query,validate} from '../second/questions.mjs';
import {question,accepts} from './reading.mjs';
import {opportunities} from './role.mjs';
import {outside} from './activity.mjs';

function* classify(source,guard){
 const result=[];
 for(const option of opportunities(source,guard)){
  if(outside(source,guard,option))continue;
  const {task,value}=option;
  const step=mode=>({mode,task,request:question(mode,source.text,task,value)});
  const fields=[];
  const ask=function*(m){const answer=yield step(m);fields.push(m);return answer};
  const agree=(yield* ask('focus'))&&(yield* ask('target'))&&
    ((yield* ask('binary'))||(yield* ask('entail')))&&(yield* ask('meaning'));
  result.push({...option,agree,fields});
 }
 return result;
}
function accepted({mode,request},record,original){
 validate(request,record);
 return accepts(mode,record.raw,original);
}
export async function readAgain(source,guard,port,ask=query){
 const stream=classify(source,guard);
 const answers=[];
 let next=stream.next();
 while(!next.done){
  const step=next.value;
  const response=await ask(step.request,port);
  answers.push(response);
  next=stream.next(accepted(step,response,guard.raw[step.task]));
 }
 return answers;
}
export function complete(source,guard,answers){
 assert.ok(Array.isArray(answers));
 assert.ok(!guard.exact&&!guard.history&&!guard.confirmation&&source.actor==='lead');
 const stream=classify(source,guard),ids=new Set();
 let next=stream.next();
 const trace=[];
 for(const response of answers){
  assert.ok(!next.done&&!ids.has(response.id));
  const step=next.value;
  ids.add(response.id);
  const pass=accepted(step,response,guard.raw[step.task]);
  trace.push({task:step.task,mode:step.mode,pass,response});
  next=stream.next(pass);
 }
 assert.ok(next.done,'Incomplete verification of a withheld option');
 const checks=next.value;
 const original=structuredClone(guard.fields);
 for(const check of checks){
  if(!check.agree)continue;
  const {task,value,spans}=check;
  assert.ok(guard.raw[task]===value&&guard.intent[task]==='-'&&guard.fallback[task]==='-');
  assert.ok(!guard.requested.includes(task));
  guard.fallback[task]=value;
  guard.fields[task]={reason:'supplement',spans,note:'The original model reading was held back. Further checks supported this option for review only. Confirm the task and wording independently.'};
 }
 guard.confirmation={checks,original:Object.fromEntries(checks.map(t=>[t.task,original[t.task]])),trace};
 return guard;
}
