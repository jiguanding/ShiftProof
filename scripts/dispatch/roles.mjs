// A clause may name multiple tasks while assigning only one. Treat a task
// that qualifies another noun or supplies timing as context. Raw text is
// never rewritten in the receipt, only the parser's local working string.
import {ground} from './grounding.mjs';
import {normalize} from './clauses.mjs';
import {tasks} from '../intent.mjs';

const outside=()=>({reason:'different-object'});
const compounds={
 van:/\b(?:pick[ -]?up (?:point|gate|route|door|entrance|site|location|time|driver)|collection (?:point|site|time|driver)|van (?:driver|pickup|route|run|entrance|location|trip)|truck (?:driver|route|run|trip))\b/,
 key:/\b(?:storage |pantry |store(?:room)? )?key (?:exchange|transfer|hand[ -]?off|hand[ -]?over|assignment|duty|custody|holder|ring)\b/,
 shift:/\b(?:shift|crew|packing|team|packers|workers)(?:'s)? (?:start(?: time)?|time(?: slot)?|schedule|roster|arrival|check[ -]?in|reporting time)\b/
};
// The first unknown noun after a completed dispatch object changes its
// meaning. Preserve prepositions, times and verbs that assign the object.
const following=/^(?:a|as|by|for|in|at|via|from|on|to|into|out|over|with|through|before|after|this|that|tonight|today|now|immediately|only|entirely|please|instead|north|south|assigned|goes|needs|is|has|was|stays|will|must|should|takes|moves|gets|go|comes?|use|return|arrive|meet|report|head|pull|move|back|forward|later|earlier|two|five|seven|of|effective|off|canceled|cancelled|called|due|starts?|begins?|runs?)\b/;
function modifier(s,t){
 const phrase=s.match(compounds[t]);
 if(!phrase)return false;
 const tail=s.slice(phrase.index+phrase[0].length).trimStart();
 return /^[a-z]/.test(tail)&&!following.test(tail);
}

// A cancellation must name the whole task as its grammatical object. The
// phrase "for the shift" is a deadline, never another thing to cancel.
const object={
 van:/^(?:(?:pantry|food|scheduled|van|truck|vehicle|driver|delivery|morning|afternoon|this morning's|this afternoon's|this evening's) )*(?:pick[ -]?up|collection|van|truck|run|trip)(?: (?:run|trip|collection|pickup))?s?$/,
 key:/^(?:(?:storage|store(?:house|room)?|pantry|warehouse) )?keys? (?:hand[ -]?off|hand[ -]?over|transfer|exchange|assignment|duty)$|^(?:hand[ -]?off|hand[ -]?over|transfer|exchange|assignment) of (?:the )?(?:pantry |storage |store(?:room)? )?keys?$/,
 shift:/^(?:(?:evening|packing|sorting|warehouse) )?(?:shift|crew|team|work session|packing|packers)$/
};
const cancelVerb=/\b(?:cancel(?:ed|led|ing|ling)?|call(?:ing|ed)? off|scrap(?:ped|ping)?|withdraw(?:ing)?)\s+/;
const cancelPredicate=/\s+(?:is|are|was|were|has been|have been) (?:now |officially )?(?:off|cancelled|canceled|called off|withdrawn|scrapped)\b/;
function cancellation(s,shared){
 const verb=s.match(cancelVerb),predicate=s.match(cancelPredicate);
 if(!verb&&!predicate&&!shared)return null;
 let noun=shared?s:predicate?s.slice(0,predicate.index):s.slice(verb.index+verb[0].length);
 if(predicate)noun=noun.replace(/^[^,]{1,45},\s*/,'');
 noun=noun.replace(/[!.,;].*$/,'')
  .replace(/\s+(?:for|by|at|during|before|after|on|as of|effective|starting|this (?:afternoon|morning|evening|shift)|tonight|today|immediately|altogether|entirely|right away|now|please)\b.*/,'')
  .replace(/^(?:(?:a|an|the|our|my|this(?! (?:afternoon|morning|evening)'s)|that|all|remaining|scheduled|entire|whole|regular|normal|planned|usual|today's|tonight's) )+/,'').trim();
 return tasks.find(t=>object[t].test(noun))??'unknown';
}

const motion=/\b(van|driver|truck|vehicle) ((?:(?:must|will|should|can) )?(?:now )?)(?:approach|enter|come (?:in|round|around)|check[ -]?in|drive (?:in|up)|pull (?:in|up)|proceed|park|arrive|line up|stop|turn in|pass)\s+(?=(?:at|via|from|by|through|around|near|on|to|outside|the|north|south)\b)/g;
const otherActivity=/\b(?:report|submit|deliver|collect|send|check|confirm|file|record|publish|count|review|post|hand in|share|read|update|distribute) (?:an?|the|their|our|her|his|your|my|its|all|results|totals|figures|numbers|reports?|counts?|progress|status|temperature|attendance|hours|inventory|supplies)\b/;
const timeTopic=/\b(?:crew|workers|packers|packing|shift|team)\b/;
const crewAction=/\b(?:crew|workers|packers|team)\b.{0,35}\b(?:to |must |should |will |can |please )?(?:report|submit|deliver|collect|send|check|confirm|file|record|publish|count|review|post|hand in|share|read|update|distribute)\b/;
function refersToOtherWork(s){
 if(!timeTopic.test(s))return false;
 if(crewAction.test(s)&&otherActivity.test(s))return true;
 if(/\b(?:for|during|on) (?:this|the|our|today's|tonight's) (?:evening )?shift\b/.test(s)&&
    !/\b(?:packers|crew|workers|team|packing|start(?: time)?|shift (?:will |must |now )?starts?)\b/.test(s))return true;
 return /\bstart packing (?:a|an|the|our|my|that|this) (?!evening|afternoon|shift|morning)\w+/.test(s);
}

// Resolve one anaphor across adjacent statements. Require the immediately
// preceding subject to be a single named custodian, the current clause to
// assign the key, and model agreement. No gender-to-name inference.
function antecedent(s,prior){
 if(!prior||prior.reason||!/^(?:he|she|they)\b/.test(s)||!/\b(?:keys?|key[ -]?holder)\b/.test(s))return null;
 const match=prior.text.match(/^(dev|lena)\s+(?:is|was|has|had|will|arrived|signed|checked|finished|cleared|came|reported|passed|returned)\b/);
 if(!match||/\b(?:and|or|but|with|another|who|someone|anyone|they)\b/.test(prior.text))return null;
 if((prior.text.match(/\b(?:lena|dev)\b/g)??[]).length!==1)return null;
 return match[1];
}
export function groundedParts(text,parts){
 const segments=parts.map(p=>({...p,text:normalize(text.slice(p.start,p.end))}));
 return segments.map((part,i)=>{
  const s=part.text;
  const base=ground(s,part.sharedCancel);
  const target=cancellation(s,part.sharedCancel);
  if(target){
   const selected={};
   for(const t of tasks){
    const recognized=target===t&&!modifier(s,t);
    selected[t]=recognized?{value:'cancel',strong:true}:base[t]?outside():null;
   }
   return selected;
  }
  const moved=s.replace(motion,'$1 $2go ');
  if(moved!==s)base.van=ground(moved).van;
  for(const t of tasks)if(modifier(s,t))base[t]=outside();
  if(refersToOtherWork(s))base.shift=outside();
  const previous=segments[i-1];
  const who=previous?.sentence+1===part.sentence?antecedent(s,previous):null;
  if(who&&base.key?.reason!=='different-object'){
   const direct=s.replace(/^(?:he|she|they)\b/,who).replace(/\b(?:replacing|taking over from|in place of) (?:dev|lena)\b/,'');
   const read=ground(direct).key;
   base.key=read?.value===who?{value:who,strong:false,antecedent:i-1}:outside();
  }
  return base;
 });
}
