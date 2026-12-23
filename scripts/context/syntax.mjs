// A second pass on the grammar. Classify the scope of a condition before
// looking for assignments. Never delete words from a literal-command check
// or replace substrings in the original message or its receipt.
import {normalize} from '../dispatch/clauses.mjs';
import {domain} from '../intent.mjs';
import {topicsIn} from './language.mjs';
// An identifier can qualify a physical asset. Only project a bounded,
// alphanumeric tag *after* the asset noun, with a link and at least one
// digit. A request for the tag itself has a different grammatical head.
// Projections are for review only and cannot make a command literal.
const identifying=/\b(keys?) (?:marked|numbered|tagged|bearing|identified by|with(?= (?:the )?(?:serial|tag|id|number|code)\b)) (?:(?:the )?(?:serial(?: (?:number|no\.?))?|tag|id|number|code) )?#?(?=[a-z0-9-]{0,22}\d)[a-z0-9][a-z0-9-]{0,23}(?=$|[,.!?]|\s)/g;
function withoutIdentification(s){
 return s.replace(identifying,'$1');
}
// Link a duty to its grammatical object. Taking charge of an operation
// performed on the key does not put the key in someone else's custody.
const supervision=/\b(?:responsible for|responsibility for|in charge of|charge of|control (?:of|over)|oversee|look after|take care of|handle|manage|instructed to|in charge of managing) (.+)$/;
const relation=/\b(?:of|on|from|for|over|to|with|about|concerning|regarding) (?:[a-z'-]+[ -]){0,6}$/;
const possession=/\b(?:custody|safekeeping|care|control|possession|keeping|charge|handover|hand[ -]?off|exchange|transfer|delivery|protection|security) (?:of|for) (?:[a-z'-]+[ -]){0,6}$/;
function supportingDuty(s){
 const prefix=s.split(/\bkeys?\b/,1)[0];
 const target=prefix.match(supervision)?.[1];
 if(!target)return false;
 return relation.test(target)&&!possession.test(target);
}
const timedPhrase=/\b(?:for|throughout|during|over|within) (?=(?:(?:the|our|today's|this|remaining|rest|entire|evening|active|current|whole|duration|remainder|of) ){0,6}shift\b)/g;
export function phrase(s){
 // These are adverbials of immediacy or reconsideration, not references
 // to a future event. A genuine dependency elsewhere remains intact.
 return withoutIdentification(s).replace(/\b(?:at once|all at once)\b/g,'now')
  .replace(/\bafter all(?=\s*[,.;!?]?$)/g,'')
  .replace(timedPhrase,'for ')
  .replace(/\b(other|alternate|next) holder\b/g,'$1 custodian');
}
const anaphor=/^(?:(?:but|actually|remember|please note|note that|however|also|sorry)[ ,:!-]+)*(?:it|that|this|(?:the|that|this|my) (?:change|instruction|decision|request|order|move))(?:(?:'s| is| will be| remains| stays| would be)? (?:still |strictly |only )?(?:conditional|dependent|contingent|subject to|pending|on (?:hold|condition)|reliant|predicated|awaiting|unconfirmed|not (?:final|confirmed|approved|decided))| (?:still )?(?:needs?|requires?|depends?|hinges?|must wait|can wait|has to wait|will have to wait))\b/;
const leading=/^(?:but )?(?:(?:only )?(?:once|when|after|upon|if|until)|provided|subject to|pending|conditional on|contingent on|just as soon as)\b/;
const change=/\b(?:assign|start|change|switch|reschedule|set|route|reroute|give|send|have|let|bring|move|pass|hand|reassign|use|delay|take|transfer|rotate|make|cancel|direct|redirect|put|schedule|call off)\b/g;
function narrower(s){
 if(!leading.test(s)||anaphor.test(s))return null;
 // A deferred instruction with its own predicate and named object can
 // qualify this task without withdrawing a prior independent order.
 const verbs=[...s.matchAll(change)];
 if(!verbs.length)return null;
 const subject=s.slice(verbs[0].index);
 const tasks=topicsIn(subject);
 return tasks.length?tasks:null;
}
const location=/\b(?:by|near|beside|behind|under|inside|beyond|outside|next to|in front of|adjacent to|alongside|ahead of|against|underneath|beneath|opposite|across from|between|around|above|at the back of)\b/;
const carrier=/\b(?:van|truck|vehicle|driver|pickup|pick-up|collection)\b/;
const direct=/\b(?:move|take|send|direct|carry|relocate|bring|haul|roll|push|pull|shift|wheel|return|place|put|position|park|transfer|route)\s+(.+)$/;
function isLandmark(s){
 const hit=s.match(carrier);
 if(!hit)return false;
 const prefix=s.slice(0,hit.index);
 const verb=prefix.match(direct);
 if(!verb)return false;
 const match=verb[1].match(location);
 if(!match)return false;
 const head=verb[1].slice(0,match.index).trim().replace(/^(?:our|an?|the|this|that|another|those|these) /,'');
 return /[a-z]{2}/.test(head)&&!/\b(?:our|us|me|a|an|the|your|this|that|they|their|them|it|delivery|loading|entrance|gate|side|vehicle|route|run|bay|driver|door)\b$/.test(head);
}
function extendedRefine(text,parts,analyses){
 for(const [i,p] of parts.entries()){
  if(p.reason)continue;
  const s=normalize(text.slice(p.start,p.end));
  const a=analyses[i];
  if(a.key?.value&&supportingDuty(s))a.key={reason:'different-object'};
  if(a.van?.value&&isLandmark(s))a.van={reason:'different-object'};
 }
}
// Offer a review-only conversion of an unambiguous 24-hour clock even
// when the model misreads the number. Preserve the disagreement, never
// send the source-only alternative to the policy tool. No AM/PM mixing.
export function independentClock(task,text,parts,matches,value,predicted){
 if(task!=='shift'||matches.length!==1||!domain.shift.options.includes(predicted))return null;
 const p=parts[matches[0].index];
 const s=normalize(text.slice(p.start,p.end));
 const clocks=[...s.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)];
 if(clocks.length!==1||/\b(?:am|pm|o'clock|midnight|noon|instead of|rather than|from|before|after|by|no later than|until)\b/.test(s))return null;
 if(!/\b(?:at|to|for|is|be|starts?|begins?|report|clock in)\s+\d{1,2}:\d\d\b/.test(s))return null;
 const [,hours,minutes]=clocks[0];
 if(Number(minutes)!==0||Number(hours)<13)return null;
 const converted=String(Number(hours)-12)+'pm';
 if(converted!==value||!domain.shift.options.includes(converted))return null;
 return {clock:clocks[0][0],converted,predicted,
  note:'The model and the 24-hour clock disagree. Only the exact time conversion is shown here for review. No time reached the policy tool.'};
}
// An exact interval supplies a second way to check the requested time.
// A direction that cannot be applied to an endpoint of the schedule is
// never an executable proposal. An explicit, in-range alternative may be
// shown for review if the actual clock difference matches the stated span.
export function interval(task,text,parts,matches,direction,reading){
 if(task!=='shift'||matches.length!==1||!['earlier','later'].includes(reading)||!['earlier','later'].includes(direction))return null;
 const part=parts[matches[0].index],s=normalize(text.slice(part.start,part.end));
 if(/\b(?:back|forward|around|about|approximate(?:ly)?|possibly|maybe|at least|at most|up to|roughly|nearly|almost|or|between|within|more than|less than)\b/.test(s))return null;
 const earlier=/\b(?:earlier|advance)\b/.test(s),later=/\b(?:later|delay|postpone)\b/.test(s);
 if(earlier===later)return null;
 const units=[...s.matchAll(/\b(\d+|[a-z]+) (hours?|hrs?|minutes?|mins?)\b/g)];
 if(units.length!==1)return null;
 const [,amount,unit]=units[0];
 const words='zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
 const minutes=(/^\d+$/.test(amount)?Number(amount):words.indexOf(amount))*(unit.startsWith('h')?60:1);
 if(!Number.isSafeInteger(minutes)||minutes<=0)return null;
 return {minutes:earlier?-minutes:minutes};
}
export function extendPolicy(base){
 return {...base,phrase,independentClock,interval,retroactive:s=>anaphor.test(s)||/^(?:but )?(?:only (?:upon|on)|conditional on|dependent on|contingent upon)\b/.test(s),
  qualifies:s=>base.qualifies(s)??narrower(s),
  refine(source,parts,analyses){
   // Reuse the custody checks on the projected clause only when an
   // actual tag was recognized. Store offsets in the original text.
   for(const [i,p] of parts.entries()){
    const s=normalize(source.slice(p.start,p.end)),surface=withoutIdentification(s);
    if(surface===s)base.refine(source,[p],[analyses[i]]);
    else base.refine(surface,[{...p,start:0,end:surface.length}],[analyses[i]]);
   }
   extendedRefine(source,parts,analyses);
  }};
}
