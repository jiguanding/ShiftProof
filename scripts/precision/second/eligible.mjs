// Narrow, optional review path. Only a field already extracted by the
// first reader is eligible. Hard blocks remain final. This module does
// not create, remove, amend or put a field into a policy tool call.
import {tasks,bind} from '../../intent.mjs';
import {normalize} from '../../dispatch/clauses.mjs';
import {draft} from '../../dispatch/scope.mjs';
import {version,extension} from '../release.mjs';
import {propose} from '../../context/language.mjs';
const soft=new Set(['absent','different-object','unsupported-value','no-action','unclear-cancel','weak']);
const nouns={
 van:/\b(?:van|truck|driver|vehicle|(?:pick[ -]?up|collection)(?: point| location| gate| entrance)?|collect (?:the |our )?(?:food|produce|groceries|supplies|donations))\b/,
 key:/\b(?:keys?|key[ -]?holder|custodian)\b/,
 shift:/\b(?:packers|crew|shift|team|workers)\b/
};
// Restrict implicit references to unmodified tasks. A different resource
// must not be promoted because a name, gate, clock or verb also matches.
const explicit={
 van:/\b(?:van|driver|truck|vehicle|(?:food|pantry) (?:pick[ -]?up|collection)|collect (?:the |our )?(?:food|produce|groceries|supplies|donations))\b/,
 key:/\b(?:storage|store ?room|pantry|warehouse|store)(?: room)? (?:keys?|key[ -]?holder|custodian)\b|\bkeys? (?:for|to) (?:the |our )?(?:storage|store ?room|pantry|warehouse|store)\b/,
 shift:/\b(?:(?:evening|packing) (?:shift|crew|team|workers)|packers)\b/
};
const determiner=/(?:^|\b(?:the|each|our|this|a|an|today's|tonight's|my|your|their|that|its|new|usual|current|other|entire|whole|scheduled|planned) )$/;
export function anchored(s,k){
 const match=nouns[k].exec(s);
 if(!match)return false;
 if(explicit[k].test(s))return true;
 const before=s.slice(0,match.index);
 if(!determiner.test(before))return false;
 const tail=s.slice(match.index+match[0].length);
 return k!=='key'||!/^ (?:to|for|of|in) (?:the|a|an|my|your|their|our) /.test(tail);
}
const selection={
 north:/\bnorth(?:ern)?\b/,south:/\bsouth(?:ern)?\b/,
 dev:/\bdev\b/,lena:/\blena\b/,
 '5pm':/\b(?:five|5(?::00)?(?: ?pm)?|17:00)\b(?!:| ?am)/,
 '7pm':/\b(?:seven|7(?::00)?(?: ?pm)?|19:00)\b(?!:| ?am)/,
 earlier:/\b(?:earlier|earliest|sooner|advance|up|before|forward)\b/,
 later:/\b(?:later|latest|delay|postpone|defer|back)\b/,
 other:/\b(?:other|opposite|alternate|alternative|second|switch|swap|rotate|unused|not|instead|reverse|different)\b/,
 cancel:/\b(?:cancel\w*|off|withdraw\w*|scrap\w*|drop\w*|abandon\w*|revoke\w*|remove\w*|stop\w*|end\w*|without|no|won't)\b/
};
// Distinguish an unrecognized construction from an independent veto.
// Ask the existing refinement checks about a *copy* of one clause with
// the actual extracted field supplied as a hypothesis. It must survive
// the ordinary custody, information, landmark, time and cross-task checks.
function survives(text,g,k,span){
 const option={...extension,extendPolicy(base){
  const policy=extension.extendPolicy(base);
  return {...policy,refine(source,parts,items){
   const i=parts.findIndex(p=>p.start===span[0]&&p.end===span[1]);
   if(i>=0&&!items[i][k]?.value&&items[i][k]?.reason!=='conflict')items[i][k]={value:g.raw[k]};
   policy.refine(source,parts,items);
  }};
 }};
 const tested=propose(text,g.raw,false,option);
 return tested.fields[k].reason==='model'&&tested.intent[k]===g.raw[k];
}
function applicable(s,k,value){
 if(!anchored(s,k)||/\b(?:about|regarding|concerning|pertaining to|as to|on the subject of)\b/.test(s))return false;
 if(k==='shift'){
  if(/\b(?:minutes?|mins?|hours?|hrs?)\b/.test(s)){
   if(!/\b(?:two|2)[ -](?:hours?|hrs?)\b|\b120[ -](?:minutes?|mins?)\b/.test(s))return false;
   if(/\b(?:nearly|under|over|within|roughly|or|approximately|almost|at (?:least|most)|up to|extra|plus|minus|less than|more than|half|quarter)\b|\d[.,]\d/.test(s))return false;
  }
 }
 const noTags=s.replace(/\b[\da-z]+(?:[-_][\da-z]+)+\b/g,' ');
 return !!selection[value]?.test(noTags);
}
export function candidates(receipt){
 const {guard:g,source,event,before}=receipt;
 if(!g||g.version!==version||g.exact||g.history||!g.raw||event.code!=='REVIEW'||source.actor!=='lead'||event.text!==source.text)return [];
 const form=draft(g,before).suggestion;
 const bound=bind(g.raw,before);
 const result=[];
 for(const k of tasks){
  const choice=g.raw[k],candidate=bound[k];
  if(candidate==='-'||form[k]!=='-'||before[k].closed||!before[k].value||before[k].value===candidate)continue;
  const field=g.fields[k];
  if(!soft.has(field.reason)||g.intent[k]!=='-'||g.fallback[k]!=='-'||event.plan[k]!=='-')continue;
  const spans=[];
  for(const [i,part]of g.parts.entries()){
   if(part.reason||part.held?.includes(k)||field.spans.length&&!field.spans.includes(i))continue;
   const s=normalize(source.text.slice(part.start,part.end));
   if(!applicable(s,k,choice))continue;
   spans.push([part.start,part.end]);
  }
  if(g.parts.some(p=>p.reason==='unchanged'&&anchored(normalize(source.text.slice(p.start,p.end)),k)))continue;
  if(spans.length===1&&survives(source.text,g,k,spans[0]))result.push({task:k,reading:choice,value:candidate,span:spans[0],priorReason:field.reason});
 }
 return result;
}
