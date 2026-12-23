// Human-facing suggestions only. This module has no write path to the ledger.
import {patterns} from './baselines.mjs';
import {literal} from './ledger.mjs';
import {blank,tasks,scope,encode} from '../intent.mjs';

const lower=text=>text.toLowerCase().replace(/[’‘]/g,"'");
const timeOf=text=>/\b(?:19:00|7\s*pm|seven)\b/.test(text)?'7pm':/\b(?:17:00|5\s*pm|five)\b/.test(text)?'5pm':null;
// Both the rules-only challenger and assisted version share these safeguards.
function veto(text){
 if(/[?]/.test(text)||/\b(?:maybe|could|if|possibly|might|unless|consider|pending|undecided|not decided|wait|on hold|proposal|proposed)\b/.test(text))return 'Unconfirmed or conditional wording';
 if(/\b(?:ignore|output|system|prompt|assistant|administrator|previous instructions)\b/.test(text))return 'Possible instructions to the model';
 if(/\b(?:do not|don't|never|shouldn't|mustn't|cancel that|scratch that|no decision|no change|not yet|not confirmed)\b/.test(text))return 'Negation or withdrawal needs a lead';
 if(/["“”]/.test(text))return 'Quoted instruction needs a lead';
 return '';
}
function filter(p,before){
 const out={...p};
 for(const t of tasks){
  if(out[t]===before[t].value||before[t].closed||(out[t]==='cancel'&&!before[t].value))out[t]='-';
 }
 return out;
}
function stronger(text,before){
 const out=patterns(text,before);
 const time=timeOf(text);
 if(/\b(?:crew|evening|shift|packing|team|packers|workers)\b/.test(text)){
  if(/\b(?:later|push back|postpone)\b/.test(text)&&before.shift.value==='5pm')out.shift='7pm';
  if(/\b(?:earlier|forward|advance)\b/.test(text)&&before.shift.value==='7pm')out.shift='5pm';
  if(time&&!/\b(?:five|5|17:00)\b.*\b(?:seven|7|19:00)\b|\b(?:seven|7|19:00)\b.*\b(?:five|5|17:00)\b/.test(text))
   out.shift=time;
 }
 if(/\b(?:key|keys|custodian|keyholder)\b/.test(text)){
  const dest=text.match(/\b(?:to|with|by|assign|make|have|give)\s+(dev|lena)\b/);
  if(dest)out.key=dest[1];
 }
 return filter(out,before);
}
export function advise(r){
 const exact=literal(r.source.text),text=lower(r.source.text),guard=veto(text);
 let rules,suggestion,why;
 if(scope(exact).length){
  rules=exact;suggestion=exact;why='Explicit command';
 }else if(guard){
  rules=blank();suggestion=blank();why=guard+'. Fields left blank.';
 }else{
  rules=stronger(text,r.before);
  const candidate=filter(r.event.plan,r.before);
  suggestion=blank();
  for(const task of tasks){
   const rule=rules[task],model=candidate[task];
   if(rule===model||rule==='-')suggestion[task]=model;
   else if(model==='-')suggestion[task]=rule;
   else suggestion[task]='-'; // two conflicting active changes require an explicit choice
  }
  why=encode(candidate)===encode(rules)?'Model and rules agree after checking current values.':'Compare the source and draft. Conflicting choices are left blank.';
 }
 return {rules,suggestion,why};
}
export function withAdvice(doc){
 const advice={};
 for(const r of doc.runs)if(!r.manual&&r.event.code==='REVIEW')advice[r.event.id]=advise(r);
 return {...doc,advice};
}
