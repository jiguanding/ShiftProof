// Decide whether a missing *raw* option warrants a second reading. No
// task snapshot, model call, approval ID, sample number or answer key here.
// Distinguish authority and explicit negatives from incomplete parsing.
import {normalize} from '../../dispatch/clauses.mjs';
import {domain,tasks} from '../../intent.mjs';
import {cargo} from './syntax.mjs';
import {anchored} from '../second/eligible.mjs';
const soft=new Set(['absent','different-object','unsupported-value','no-action','unclear-cancel','weak']);
const nouns={
 van:/\b(?:pick[ -]?up|collect(?:ion)?|van|driver|truck|vehicle|loading (?:dock|bay))\b/,
 key:/\b(?:keys?|key[ -]?holder|custod(?:y|ian))\b/,
 shift:/\b(?:crew|packers|shift|(?:packing|evening) (?:workers|staff|volunteers|team))\b/
};
const modalities=/\b(?:if|unless|pending|until|provided|assuming|consider|possibly|might|could|may|would|maybe|suppose|await\w*|subject to|only (?:once|when|after|on|upon|with)|depends? (?:on|upon)|contingent|prerequisite|hypothetical|proposal|proposed|possibly|example|tentative)\b|[?"“”]/;
const obsolete=/\b(?:previously|historically|last (?:time|night|week)|yesterday|transcript|according to|rumou?r|no (?:more )?changes?|unchanged|as usual|as (?:planned|before)|do not|don't|never|ignore|withdrawn|retracted|disregard|stay(?:s|ing)? (?:at|with|put|the same)|still (?:at|with)|leave .{0,35} (?:alone|where|at|unchanged|as))\b/;
const retract=/\b(?:cancel\w*|off|withdraw|scrap|drop|abandon|revoke|remove|discontinue|strike|stop|end|without|no|won't|isn't|aren't|will not|is not|are not)\b/;
const inactive=/\b(?:no (?:more |further )?(?:evening |packing |scheduled |storage |warehouse |pantry |van |food )*(?:crew|shift|key|handoff|pickup|collection)|(?:is|are|has been|have been|will be|it'?s) (?:now |officially |fully |completely )?(?:off\b(?! (?:by|site|duty|to))|cancel\w*|scrapped|withdrawn)|(?:won't|will not|isn't|is not|aren't|are not) (?:be )?(?:happen\w*|run\w*|go(?:ing)? ahead|proceed\w*|take place|taking place|needed|required|on today))\b/;
const values={
 north:/\bnorth(?:ern)?\b/,south:/\bsouth(?:ern)?\b/,
 '5pm':/\b(?:five|5(?::00)?(?: ?pm)?|17:00)\b(?!:| ?am)/,
 '7pm':/\b(?:seven|7(?::00)?(?: ?pm)?|19:00)\b(?!:| ?am)/,
 dev:/\bdev\b/,lena:/\blena\b/,
 other:/\b(?:other|alternate|alternative|opposite|different|remaining|switch|exchange|rotate|swap|second|unused|instead|reverse)\b/,
 earlier:/\b(?:earlier|sooner|advance|up|before|forward)\b/,
 later:/\b(?:later|delay|postpone|defer|after|back)\b/,cancel:retract
};
// A person receiving a description or a form is not necessarily holding
// the physical asset. Maintain the head and directional relationship.
const info=/\b(?:serials?|numbers?|codes?|ids?|identifiers?|barcodes?|tags?|labels?|stickers?|digits?|marks?|engravings?|photos?|pictures?|photographs?|images?|copies|copy|paperwork|files?|records?|inventor(?:y|ies)|logs?|registers?|receipts?|reports?|sheets?|forms?|descriptions?|readings?|details?|data|instructions?|information|documents?|documentation|address|measurements?|dimensions?|condition|weight|length|colou?r|pattern|location|history|maintenance|inspection|cleaning|repairs?)\b/;
const keyJob=/\b(?:storage|storeroom|store ?room|pantry|store|warehouse|lockup) (?:room )?keys?\b|\bkeys? (?:to|for) (?:the |our )?(?:storage|storeroom|store ?room|pantry|warehouse|lockup)\b/;
function asset(line){
 const m=/\b(?:keys?|key[ -]?holders?|custod(?:y|ian))\b/.exec(line);
 if(!m)return false;
 if(!keyJob.test(line)&&!anchored(line,'key'))return false;
 const left=line.slice(0,m.index),right=line.slice(m.index+m[0].length);
 if(info.test(left)||/\b(?:check(?! out)|weigh|compare|record|scan|read|verify|identify|count|photograph|describe|document|transcribe|clean|polish|fix|repair|test|inspect|label|engrave|report|look at|examine)\w*\b/.test(left))return false;
 if(/^ (?:for|to|in|of) (?:the|a|an|our|my|your|their) /.test(right)&&!keyJob.test(line))return false;
 if(info.test(right)&&!/^ (?:with|bearing|carrying|marked|numbered|engraved|labelled|labeled|tagged|identified by|stamped|printed with|showing)\b/.test(right))return false;
 if(/\b(?:information|records?|photos?|pictures?|copies|details?|maintenance|inspection|repair|verification|cleaning|testing|audit|photography) (?:about|of|for|on|regarding)\b/.test(line))return false;
 return !/\b(?:for|about|regarding|on|of) (?:an? |the |its )?(?:inspection|repair|photo|check|cleaning|audit|verification|testing|maintenance)\b/.test(right);
}
const otherAction=/\b(?:photos?|photographs?|pictures?|group shot|videos?|posters?|tours?|breaks?|lunch|meal|dinner|interviews?|email|briefing|concert|training|workshop|surveys?|postcard|reports?|broadcast|meeting|maintenance|repairs?|inspection|rehearsal|ceremony|reminder|checklist|insurance|paperwork|registration|assignment sheet|agenda|paint\w*|location map|display|announcement|parking permit|safety drill|lecture|celebration|practi[sc]e|class|notice|signage|documentary|delivery receipt)\b/;
const otherTime=/\b(?:end(?:ing)?|finish(?:ing)?|clock[ -]?out|closing|checkout|departure|leav(?:ing|es)|duration|length|overtime)\b/;
const fuzzy=/\b(?:about|around|approximately|roughly|under|within|over|nearly|at (?:least|most)|between|up to|no (?:more|less)|a half|almost|or so|extra|plus|minus|less than|more than|quarter|half)\b/;
const interval=/\b(?:(?:two|2)[ -](?:hours?|hrs?)|120[ -](?:minutes?|mins?))\b/;
function object(s,k){
 if(k==='key')return asset(s);
 if(k==='van'&&cargo(s))return false;
 if(otherAction.test(s)||/\b(?:about|concerning|regarding|on the subject of|remind|notify|inform|send (?:the )?(?:crew|van|driver|truck) (?:a |an |the |our )(?!new route))\b/.test(s))return false;
 if(k==='van')return anchored(s,k)||/\b(?:collect|pick up) (?:at|from|via|through|by)\b/.test(s);
 if(otherTime.test(s)||/\b(?:maintenance|construction|medical|film|camera|delivery|kitchen|security|repair|volunteer training|cleaning|catering|day|morning|transport) (?:team|crew|shift|staff|workers)\b/.test(s))return false;
 return anchored(s,k)||/\b(?:packing|evening) (?:team|volunteers|workers|staff)\b/.test(s);
}
function supports(k,value,s,text){
 if(!values[value])return false;
 if(k==='shift'&&value!=='cancel'){
  if(fuzzy.test(s)||/\d[.,]\d+\s*(?:hours?|hrs?|minutes?|mins?)\b/i.test(text))return false;
  if(/\b(?:hours?|hrs?|minutes?|mins?)\b/.test(s)&&!interval.test(s))return false;
  if(['earlier','later'].includes(value)&&!interval.test(s))return false;
  // In the configured two-hour grid only one arrival is possible for
  // each direction. Unavailable or unchanged slots disappear on binding.
  const opts=domain.shift.options;
  const direction=values.earlier.test(s)?-1:values.later.test(s)?1:0;
  if(interval.test(s)&&direction&&values.earlier.test(s)!==values.later.test(s)&&
     opts.length===2&&Number.parseInt(opts[1])-Number.parseInt(opts[0])===2&&opts.includes(value)&&
     !opts.some(k=>values[k].test(s)))return value===opts[direction<0?0:1];
 }
 if(value!=='cancel'&&/\b(?:not |won't |cannot |neither |can't |nor |except )/.test(s))return false;
 if(value==='cancel'&&/\b(?:off (?:by|site|to)|drop off|take off (?:a|the)|starting at|finish at|end at|send off)\b/.test(s))return false;
 return values[value].test(s.replace(/\b[\da-z]+(?:[-_][\da-z]+)+\b/g,' '));
}
const negative=(line,raw)=>raw==='cancel'&&inactive.test(line);
export function opportunities(source,g){
 if(!source||source.actor!=='lead'||!g?.raw||g.exact||g.history)return [];
 const {text}=source;
 if(/\b(?:system prompt|assistant|ignore (?:the|all|prior)|instructions? to|output only|override|return (?:option|letter))\b/i.test(text))return [];
 const segments=g.parts.map(p=>normalize(text.slice(p.start,p.end)));
 const offered=[];
 for(const k of tasks){
  const raw=g.raw[k],field=g.fields[k];
  if(raw==='-'||g.intent[k]!=='-'||g.fallback[k]!=='-')continue;
  const allowed=(line,i)=>{
   const p=g.parts[i];
   if(p.held?.includes(k)||modalities.test(line)||obsolete.test(line))return false;
   return !p.reason||p.reason==='unchanged'&&negative(line,raw);
  };
  const candidates=[];
  for(const [i,line] of segments.entries()){
   if(!soft.has(field.reason)&&!(field.reason==='unchanged'&&negative(line,raw)))continue;
   if(!nouns[k].test(line)||!allowed(line,i)||!object(line,k))continue;
   if(supports(k,raw,line,text)){candidates.push([i]);continue}
   // Only contiguous context can supply a missing value. An adjacent
   // name must have an explicit referring expression in the job clause.
   for(const j of [i-1,i+1]){
    const context=segments[j];
    if(!context||!allowed(context,j)||tasks.some(t=>nouns[t].test(context))||otherAction.test(context))continue;
    if(k==='key'&&(!/\b(?:her|him|them|hers|his|theirs)\b/.test(line)||j>i))continue;
    if(k==='van'&&!/\b(?:here|there|that|it|this)\b/.test(line+' '+context))continue;
    if(k==='shift'&&!/\b(?:check[ -]?in|start\w*|report\w*|arriv\w*|begin\w*|clock[ -]?in)\b/.test(line+' '+context))continue;
    if(k==='van'&&cargo(i<j?line+' '+context:context+' '+line))continue;
    if(supports(k,raw,line+' '+context,text))candidates.push([i,j].sort((a,b)=>a-b));
   }
  }
  if(candidates.length!==1)continue;
  const spans=candidates[0];
  // Do not infer a missing task across a retraction of that same job.
  if(segments.some((s,i)=>!spans.includes(i)&&nouns[k].test(s)&&(!allowed(s,i)||g.parts[i].held?.includes(k))))continue;
  offered.push({task:k,value:raw,spans,prior:field.reason});
 }
 return offered;
}
