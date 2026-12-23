// Dispatch English. Only the grammar's view is projected. The original
// words determine literal eligibility, MCP input and the reviewer highlight.
// Recognize relations and preserve the head noun. Do not discard arbitrary
// intervening words to make an imperative match.
import {extendPolicy as prior} from '../context/syntax.mjs';
import {normalize} from '../dispatch/clauses.mjs';

const temporal=/^(?:(?:but|also|actually|however|note that|please note|remember)[,: ]+)*(?:it|this|that|(?:(?:the|my|this|that) )?(?:change|decision|assignment|instruction|request|move|order|plan|approval|clearance|confirmation|consent|authorization|permission|sign[- ]?off))\s+(?:(?:still|only|also|strictly|first|will|would|must|may|might|could|can|does|shall|is|be|remain|remains|has to|needs to|continue to|likely|a|an|entirely|ultimately) )*(?:depend(?:ent|s|ing)?|hinge(?:s)?|reliant|requir(?:e|es|ed)|need(?:s|ed)?|await(?:s|ing)?|wait|conditional|contingent|predicated|subject to|prerequisite|unconfirmed|pending|on hold|not (?:final|approved|confirmed|cleared))\b/;
const condition=/\b(?:hinges? (?:on|upon)|depends? upon|depends? (?:on )?whether|(?:still |first )?(?:a )?prerequisite|only (?:following|in case of)|not (?:to be |yet )?(?:final|approved|authorized|confirmed|cleared)|needs? to be (?:approved|confirmed|cleared))\b/;
const done=/(?:,?\s+(?:now that|since|as) (?:[a-z'-]+ ){1,5}(?:has|have|had) (?:already )?(?:been )?(?:approved|cleared|agreed|signed off|confirmed|authorized|granted)|,?\s+with (?:the |final |prior |written )*(?:permission|approval|authorization|clearance|consent|confirmation) (?:already )?(?:(?:on file|in hand)|(?:obtained|given|recorded|received|confirmed|granted)))\s*[.!;]?$/;
const live=/\b(?:effective(?: immediately| now| today)?|in effect|with immediate effect|now|as of (?:right )?(?:now|today)|from (?:now|today)|hereby|starting today|confirmed)\b/;
const slot=/\b(?:packers|crew|team|shift|workers)(?:'s|')?(?: (?:start(?: time)?|time|reporting time|arrival|schedule))?\b/;
const duration=/\b(?:(\d+|[a-z]+)[ -](hours?|hrs?|minutes?|mins?))\b/g;
const numbers='zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
function minutes(amount,unit){
 return (/^\d+$/.test(amount)?Number(amount):numbers.indexOf(amount))*(unit.startsWith('h')?60:1);
}
function timePhrase(s){
 if(!slot.test(s))return s;
 // Restrict implicit team/worker references to a start or arrival.
 s=s.replace(/\b(start|schedule|reschedule|delay|postpone|bring|advance) (?:our |the )?team (?=(?:in |back |up )?(?:at|by|for|to|from) )/,'$1 the crew ')
    .replace(/\b((?:the |our |evening )?)(?:team|workers)(?=(?:'s|')? (?:start|begin|clock in|report at)\b)/g,'$1crew')
    .replace(/\b(packers|crew|shift|workers)'(?= )/g,"$1's")
    .replace(/\b(evening (?:crew|packers|shift))\b(.*\b(?:[57]|five|seven)(?: ?pm)?) this afternoon(?=[.!;]?$)/,'$1$2');
 const count=[...s.matchAll(duration)];
 const vague=/\b(?:about|at (?:least|most)|around|roughly|approximately|nearly|almost|up to|no (?:more|less)|within|less than|more than|between|as (?:much|little) as|another|or)\b/;
 if(count.length===1&&!vague.test(s)&&!/\b(?:half|quarter|plus|minus|[0-9]+[.,][0-9]+)\b/.test(s)){
  const [span,amount,unit]=count[0];
  // One exact transition between the two configured times. Other
  // intervals cannot be rounded or snapped to a supported answer.
  if(minutes(amount,unit)===120){
   s=s.replace(span,'two hours')
    .replace(/\bup (?=(?:by )?(?:exactly )?two hours\b)/,'earlier ')
    .replace(/\b(?:back|down) (?=(?:by )?(?:exactly )?two hours\b)/,'later ');
  }
 }
 // A particle in "move ... up to <clock>" introduces the new start.
 // Do not project a bound like "up to <duration>" into a target time.
 if(/\b(?:move|bring|advance|shift|push|pull)\b/.test(s))
  s=s.replace(/\bup to (?=(?:[57]|five|seven|1[79]:00)(?: ?pm| ?o'clock)?(?:[.!;]|$| (?:tonight|today|now|please)\b))/,'to ');
 return s;
}
function roles(s){
 // Predicates marking the complement of the current selection apply to
 // the resource, not the whole sentence. Limit to a positive governing verb.
 if(!/\b(?:do not|don't|never|shouldn't|cannot|can't|mustn't|instead of|except|no longer|nor|or)\b/.test(s)){
  if(/\b(?:switch|change|use|choose|take|send|assign|move|redirect|reroute|route)\b/.test(s)){
   s=s.replace(/\b(?:whichever|the|whatever|which) (?:of (?:the )?(?:two |both )?)?((?:(?:van |truck )?(?:pick[ -]?up |collection |loading )?)(?:gates?|entrances?|doors?|sides?|routes?)) (?:(?:that |which )?(?:(?:we(?:'re| are)|they(?:'re| are)|the (?:van|driver|truck) is) (?:currently )?not (?:currently )?using|(?:we|they) (?:aren't|don't) (?:currently )?us(?:e|ing)|(?:is|are) (?:currently )?(?:unused|not (?:currently )?in use)))(?= (?:right )?now\b|[.!;,]|$)/,'the other $1')
    .replace(/\b((?:pickup|pick up|van|truck|driver|collection|gate|entrance|door|route)(?: (?:pickup|gate|door|entrance|route))?) (?:across|over|around) (?=to|through|via)/,'$1 ');
  }
  if(/\bkeys?\b/.test(s)&&/\b(?:give|hand|pass|assign|return|switch|transfer|change|entrust|put|leave|rotate|reassign|swap)\b/.test(s)){
   s=s.replace(/\bkeys? (?:along |over )?(?=(?:to|with) )/,'key ')
    .replace(/\b(?:other|alternate|next) (?:volunteer|helper|steward|assignee|keeper|key[- ]?holder|holder|staff member)\b/,'other custodian')
    .replace(/\b(?:(?:the )?(?:person|volunteer|worker|helper|one|custodian) (?:who |that )?|whoever )(?:(?:isn't|is not|is currently not) (?:currently )?(?:holding|carrying|keeping|responsible for)|(?:doesn't|does not) (?:currently )?(?:have|hold|carry|keep)) (?:it|the key)(?: (?:right now|now|currently|at present))?(?=[.!;,]|$)/,'the other custodian')
    .replace(/\b(?:switch|change|swap|rotate) (?:who|the person (?:that|who)) (?:currently )?(?:holds|carries|keeps|has|is responsible for) (?=(?:the |our )?(?:(?:pantry|warehouse|storage|store|storeroom) )?keys?\b)/,'swap ');
  }
 }
 return s;
}
// Copular assignments are reversible only between one domain value
// and one complete subject. Never reinterpret a noun modifying a
// second object, a report, a conditional, or a historical observation.
const copula=/^(?:as of (?:right )?(?:now|today),? |effective (?:now|today|immediately),? )?(north|south|dev|lena|[57](?: ?pm)?|five(?: pm)?|seven(?: pm)?|1[79]:00)(?: (?:entrance|gate|door))? (?:is|will be|becomes) (?:now )?(?:(?:the|our|this|new|current|confirmed|official|assigned) )*((?:(?:van|truck) )?(?:pick[ -]?up|collection)(?: (?:point|location|gate|entrance|site|destination))?|(?:storage |pantry |warehouse )?key(?: ?holder| keeper| custodian)|(?:evening )?(?:crew|shift) start(?: time)?)(?=[,.!;]|$| (?:effective|now|today|from|starting|with immediate effect)\b)/;
function phrase(s){
 if(!/\b(?:not|no|never|await|pending|if|unless|without|only|would|might|when|once|could|should|until|conditional)\b/.test(s)){
  s=s.replace(done,' now').replace(/\bas of right now\b/,'as of now');
  const m=s.match(copula);
  if(m&&live.test(s)){
   const task=/key/.test(m[2])?'key':/start/.test(m[2])?'shift':'van';
   const kind=/^(?:north|south)$/.test(m[1])?'van':/^(?:dev|lena)$/.test(m[1])?'key':'shift';
   if(task===kind)s=s.replace(m[0],({van:'confirmed pickup is ',key:'new keyholder is ',shift:'confirmed shift start is '})[task]+m[1]);
  }
 }
 // These adjuncts are only removable around a recognized cancellation.
 // The original whole-object checks still have to accept the resulting noun.
 if(/\b(?:cancel|call off|scrap|withdraw)\b/.test(s)){
  s=s.replace(/\bthis (?:morning|afternoon|evening|night)'s\b/,'today\'s')
    .replace(/\b(?:planned|scheduled|booked|arranged|set|due) (?=(?:for |at |on )?(?:this (?:evening|afternoon|morning)|today|tonight|now|[0-2]?\d(?::\d\d)?(?: ?[ap]m)?)\b)/g,'')
    .replace(/\b(?:entirely|altogether|completely|in full)(?=[.!;]|$)/,'');
 }
 s=roles(timePhrase(s)).replace(/\bright now\b/g,'now');
 if(live.test(s))s=s.replace(/\b((?:(?:van|truck) )?(?:pick[ -]?up|collection)(?: (?:location|point|entrance|gate|site|destination))?) (?:is|will be|shall be) (?:now |at |the )*(?=(?:north|south)\b)/,'confirmed $1 is ');
 // A pickup is the collection itself. A vehicle used as a landmark,
 // a different activity, or a recipient of an item isn't being routed.
 return s.replace(/\b(pick[ -]?up) (?:team|truck|van) (?=(?:to|through|via|must|will|should|needs?)\b)/,'$1 ')
   .replace(/\b(van|driver|truck|vehicle) ((?:(?:should|must|will|can) )?(?:now )?)collect (?:at|via|from|through|by|on|near) (?=(?:the )?(?:north|south|other|alternate|opposite|northern|southern)\b)/,'$1 $2go to ')
   .replace(/^(please )?collect (?:our |the )?(?:food|goods|supplies|donations|order|boxes|produce|groceries) (at|from|by|via) (?=(?:the )?(?:north|south|other|opposite) (?:gate|entrance|door)\b)/,'$1move pickup $2 ');
}
const recipient=/\b(?:send|pass|give|hand|show|bring|offer|deliver|mail|forward|take|get|provide|supply|issue|leave|find|prepare) (?:the |our |your |this )?(?:(?:van|truck|pick[ -]?up|delivery) )?(?:driver|van|truck|vehicle|pickup|crew|team|packers|workers)(?: with)? (?:an?|the|their|our|its|his|her|some|that|those|these|your) (?!north|south|other|alternate|opposite|earlier|later|next|usual|evening|same|new (?:entrance|gate|route|start|time|assignment))\w+/;
const operation=/\b(?:print|draw|write|read|log|photograph|picture|file|record|inspect|examine|repair|paint|wash|clean|decorate|survey|describe|cite|audit|check|verify|test|count|document|label|mark|polish|discuss|summarize|list|measure|monitor|inventory|scan|copy|upload|publish|display|show|announce|report on|look up|review|e-?mail|mail|forward|post|register|translate|design|proofread|edit|format|share|hang)\b/;
const tookObject=/\b(?:crew|packers|shift|team|workers|van|truck|driver|pickup)\b(?: (?:will|shall|should|must|has|have|can|to|is|are|just|already|now|also|please|today|then|still)){0,4} (?:receiv(?:e|es|ing)|get(?:s|ting)?|tak(?:e|es|ing)|give[sn]?|hav(?:e|ing)|has|hand(?:s|ing)?|had|report(?:s|ed|ing)?|submit\w*|deliver\w*|send\w*|read\w*|hear\w*|collect\w*) (?:an?|the|our|their|this|that|its|his|her|your|some) (?!earlier|later|other|alternate|opposite|north|south|evening|new (?:start|slot|entrance|route|gate))\w+/;
const evidenceOnly=/\b(?:plan|draft|report|record|email|message|announcement|notice|reminder|note|description|evidence|update|photograph|sketch|drawing|picture|request|inquiry|details|map|diagram|instructions|copy|photo|list|number|code|document|image|status|count|address|statistics|schedule review|summary|paperwork|application|label|poster)s? (?:for|from|about|of|on|regarding|concerning|showing|depicting|related to)\b/;
// If the crew / vehicle receives information about a separate event,
// the timing or location belongs to the embedded event. This test does
// not rely on a particular message noun (map, parcel, ticket, etc.).
const reportTopic=/\b(?:crew|packers|team|shift|workers|driver|van|truck|vehicle|pickup)\s+(?:of|about|concerning|regarding|on the subject of|that|whether)\s+(?!(?:the |our )?(?:new |revised |confirmed )?(?:start|reporting time|assignment|route|gate|entrance)\b)/;
const embedded=/\b(?:crew|packers|team|shift|workers|driver|van|truck|vehicle|pickup)\b.{0,22}\b(?:when|about|of|that|regarding|to|for|with|by|as|via|during|before|after|on|an?|the|their|our|some) (?!report|go|begin|start|now|please|actually|immediately|officially|directly|simply|finally|promptly|just|change|switch|move|reschedule|delay|postpone|have|shift|clock|assemble|work|plan|set)(?:[a-z'-]+ ){1,5}(?:arriv\w*|finish\w*|leav\w*|opens?|open(?:ing|ed)|clos\w*|delivere?d|due|end\w*|schedul\w*|land\w*|depart\w*|start\w*|reach\w*) (?:at |from |by |to |for |near |on |is |the )/;
const outside={reason:'different-object'};
export function extendPolicy(base){
 const v5=prior(base);
 return {...v5,
  phrase:s=>phrase(v5.phrase(s)),
  retroactive:s=>v5.retroactive(s)||temporal.test(s),
  awaiting:s=>v5.awaiting(s)||condition.test(s),
  refine(text,parts,analyses){
   for(const [i,part] of parts.entries()){
    const actual=normalize(text.slice(part.start,part.end));
    const projection=phrase(v5.phrase(actual));
    const a=analyses[i];
    v5.refine(projection,[{...part,start:0,end:projection.length}],[a]);
    if(part.reason)continue;
    for(const t of ['van','shift']){
     if(!a[t]?.value)continue;
     if(recipient.test(actual)||tookObject.test(actual)||evidenceOnly.test(actual)||reportTopic.test(actual)||embedded.test(actual)||
        (operation.test(actual)&&!/\b(?:check[- ]in|report (?:at|for|to)|start|starts|go to|route|reroute|redirect|clock in)\b/.test(actual)))
       a[t]={...outside};
    }
    if(a.shift?.value&&/\b(?:about|at (?:least|most)|around|roughly|approximately|nearly|almost|up to|no (?:more|less)|within|less than|more than|between)\b/.test(projection))a.shift={reason:'unsupported-value'};
   }
  }
 };
}
