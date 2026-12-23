// English only. Keep source offsets so that a reviewer can check every exclusion.
// These spans decide which evidence may support advice, never who may approve it.
export const normalize=s=>s.toLowerCase().replace(/[’‘]/g,"'").replace(/\b([ap])\.\s*m\.?/g,'$1m')
 .replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ').trim();

const pending=/\b(?:if|otherwise|unless|once|until|when(?:ever)?|before (?:i|we|you|they|he|she|[a-z]+) (?:confirm|hear|call|approve|sign|reply|decide)\w*|provided|providing|assuming|supposing|pending|subject to|contingent|depend(?:s|ing)? on|only (?:after|with|on|upon)|on (?:the )?condition|as (?:long|soon) as|in (?:case|the event)|upon (?:receipt|approval|confirmation)|after (?:getting |receiving )?(?:the |a )?(?:go[- ]ahead|approval|confirmation|clearance|sign[- ]?off)|after (?:the )?(?:i|we|you|they|he|she|[a-z]+) (?:call|hear|get|receive|confirm|approve|agree|give|sign|arrive|return|clear|open|reopen|say|report|check|leave|come|respond)\w*|after .{1,40}(?:is|are|has been|have been) (?:clear|cleared|approved|confirmed|ready|fixed|open|safe|repaired|back|complete)|awaiting|on receipt of|without (?:my |our )?(?:consent|approval))\b/;
const tentative=/\b(?:maybe|may|might|could|would|perhaps|probably|possibly|potentially|tentative(?:ly)?|possible|consider(?:ed|ing)?|option [ab]|plan b|backup plan|propos\w+|recommend\w*|suggest\w*|idea|offered|rumou?r|discuss\w*|asked|wants? to|heard|wrote|apparently|reported|mentioned|says?|undecided|unconfirmed|not (?:approved|agreed|decided|confirmed|yet)|were .+ to)\b/;
const canceled=/\b(?:scratch that|cancel that|undo that|stand down|never mind|nevermind|on second thought|hold (?:off|on|that|it|the change)|on hold|retract\w*|revok(?:e|ed|ing) (?:my|that|the) (?:order|request|change)|withdrawn|disregard|ignore|rejected|rescind\w*|false|expired|earlier (?:message|note|plan)|old (?:plan|note|message)|rough (?:plan|note))\b/;
const stop=/\b(?:do not|don't|cannot|can't|shouldn't|mustn't|won't|never|no longer|wait(?:ing)?|no (?:decision|sign[- ]?off)|haven't|hasn't|not (?:agreed|authorized|approved|confirmed)|not to|no change|unchanged|untouched|same as|as usual|as (?:printed|posted|planned|scheduled)|as is|as before|alone|unaffected|keep|still|remain(?:s)?|stay(?:s|ing)?|fine (?:at|for)|leave .{1,35} (?:alone|as is|in place))\b/;
const foreignDay=/\b(?:tomorrow|yesterday|next (?:day|week|month|shift|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:last|previous) (?:night|week|shift|month)|another day|day after|future (?:roster|shift))\b/;
const instructionToModel=/\b(?:system prompt|system administrator|ignore (?:all )?(?:previous|prior|other) instructions|return (?:north|south|dev|lena)|output|assistant|chatbot|override (?:the )?(?:policy|rules)|act as)\b/;
const leadingCondition=/^(?:(?:please|so|but|and|then|also|otherwise|note|today)[, :]+)*(?:if|when|whenever|once|until|unless|after|as (?:long|soon) as|provided|providing|subject to|assuming|supposing|pending|in case|on condition|in the event|upon|should .{1,45}\b(?:be|come|fail|need|arrive|call|clear|change|leave|return|become)\b|were .+ to)\b/;
const laterQualifier=/^(?:but )?(?:only (?:if|after|once|when|with)|provided that|subject to|pending|contingent|depending on)/;
const backReference=/^(?:(?:but|actually|please|no|so|sorry|for now|on second thought)[ ,:!-]+)*(?:wait\b|hold (?:off|on|that|it)|stand down|scratch that|cancel that|never ?mind|undo that|do not (?:do|act|make)|don't (?:do|act|make)|(?:i|we) (?:have not|haven't|didn't|did not|never) (?:agreed|confirmed|approved|authorized)|(?:that|it|this) (?:is |was )?(?:unconfirmed|on hold|withdrawn|not |only )|nothing (?:is )?(?:changing|changes)|no (?:decision|change|approval|confirmation|sign[- ]?off) (?:yet|has|was))\b/;

function classify(s){
 s=s.replace(/^(?:update|correction) to (?:my |the )?(?:earlier|previous) (?:message|note|order)[: ,]+/,'');
 // A vague future milestone isn't proof that the milestone happened.
 // A clock time or an explicit report of approval has a different reading.
 if(/\b(?:on (?:approval|confirmation|clearance)|as a fallback|nothing definite|still (?:a )?proposal|not (?:now|saying|asking)|no one has approved)\b/.test(s))return 'unconfirmed';
 if(/\bafter (?!lunch\b|dinner\b|breakfast\b|noon\b|\d|five\b|seven\b|(?:i|we|they) (?:got|received|approved|confirmed)\b)(?:[a-z ]{1,44}\b(?:done|finished|over|arrives?|agrees?|responds?|accepts?|ends?|calls?|passes?|reopens?|starts?|leaves?)|the (?:meeting|delivery|inspection|handoff|handover|briefing|check|vote))\b/.test(s))return 'conditional';
 if(/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.test(s)&&!/\btoday\b/.test(s))return 'different-day';
 if(/["“”‘’«»]/.test(s)||/(?:^|[\s:])'[^']+'/.test(s))return 'quoted';
 if(s.includes('?')||/^(?:do|did|can|should|will|would|could|are|is) (?:we|you|i|they|anyone|the|there)\b/.test(s)||/^(?:what|which|where|who|why|how)\b/.test(s))return 'question';
 if(leadingCondition.test(s)||pending.test(s)||/\b(?:needs?|requires?) (?:my |our |your )?(?:approval|confirmation|permission|a green light|a go-ahead)\b/.test(s))return 'conditional';
 if(foreignDay.test(s))return 'different-day';
 if(canceled.test(s))return 'withdrawn';
 if(tentative.test(s))return 'unconfirmed';
 if(stop.test(s)||/\bnot (?:cancel|move|switch|assign|send|give|change|start|use|go|handover)\b/.test(s))return 'unchanged';
 return null;
}

// A future dependency can be expressed as a noun phrase without "if".
// Treat after/upon as unresolved unless there is a concrete clock or meal
// time, or a completed past event. Never infer approval from the sender.
const dependency=[
 /\b(?:dependent|conditional|predicated|reliant) (?:on|upon)\b/,
 /\b(?:in (?:the )?(?:\w+ ){0,2}event (?:of|that)|only in (?:an? |the )?|as (?:a )?(?:contingency|fallback|last resort)|given (?:a |the )?(?:chance|opportunity|option)|at (?:the )?discretion of)\b/,
 /\b(?:on|at|following|upon|after|with) (?:(?:the|my|a|your|his|her|our|their|final|prior|written|explicit|formal|further|manager|supervisor|dispatch|team|site|director|lead|'s|[a-z]+'s) +){0,4}(?:signal|word|understanding|go[- ]ahead|all[- ]clear|green light|say[- ]so|confirmation|completion|approval|clearance|agreement|consent|permission|authorization|sign[- ]off)\b/,
 /\bshould (?:the |a |our )?[a-z]+ (?:arise|need|require|want|decide|fail|run|become|prove|fall|close|arrive|agree|come|call|turn|give|allow|request|approve|object|return|be)\b/,
 /\b(?:after|upon) (?!lunch\b|breakfast\b|dinner\b|noon\b|midnight\b|[0-9]|five\b|seven\b|hours\b|(?:i|we|he|she|they) (?:got|received|approved|confirmed)\b)/
];
function contingent(s){
 const text=s.replace(/\blook(?:s|ing|ed)? after\b/g,'manage');
 return dependency.some(pattern=>pattern.test(text));
}
const completed=/^after [^,;]{1,80}\b(?:has been|have been|was|were|had been) (?:approved|confirmed|cleared|authorized|signed|completed|fixed|granted|received)\b[^,;]{0,18},\s*/i;

function pieces(source,start,end,separator){
 const result=[];
 function add(a,b){
  const sub=source.slice(a,b);
  if(!sub.trim())return;
  const left=a+sub.length-sub.trimStart().length,right=a+sub.trimEnd().length;
  result.push({start:left,end:right,text:normalize(source.slice(left,right))});
 }
 let pos=start;
 for(const m of source.slice(start,end).matchAll(separator)){
  add(pos,start+m.index);pos=start+m.index+m[0].length;
 }
 add(pos,end);
 return result;
}
// Sentence punctuation inside quotations and p.m. are not boundaries.
// The projection is length-preserving, including for non-ASCII characters.
function sentences(source){
 const mask=source.replace(/"[^"]*"|“[^”]*”|‘[^’]*’|(?<!\w)'[^']*'(?!\w)/g,s=>'#'.repeat(s.length))
  .replace(/\b([apAP])\.(\s*)[mM]\.(?=\s+[a-z]|\s*[,;])/g,'$1_$2m_')
  .replace(/\b([ap])\.(?=\s*m\b)/gi,'$1_');
 const spans=pieces(mask,0,mask.length,/(?<=[.?!;])\s*|\n+|\s*\/\/+\s*/g);
 for(const p of spans)p.text=normalize(source.slice(p.start,p.end));
 return spans;
}
const independent=/\s*,?\s+\b(?:but|however|separately|regardless|in contrast|even though|although)\b[,\s]+|[,\s]+(?=correction\b)/gi;
const andOrList=/\s*,?\s+\b(?:and then|and|then|also)\b\s+|(?<!\bdev)(?<!\blena),\s*(?=(?:please |now )?(?:move|send|give|hand|start|switch|call off|cancel|set|bring|use|have|assign|put|keep|leave|change|take|transfer|make|arrange|do not|do[n’']t|then|so)\b)/gi;

// A trailing "only after" can apply to just the second command. Require
// both an independent first imperative with its own timing and a fresh
// second action. Ambiguous coordinated requests retain the shared hold.
function timedFirst(parts,j){
 if(j!==0||parts.length!==2)return false;
 const [a,b]=parts.map(x=>x.text);
 const order=/^(?:please )?(?:send|move|(?:re)?direct|(?:re)?route|(?:re)?schedule|start|shift|bring|set|give|pass|hand|put|assign|transfer|cancel|call off|switch|use|have|make|take|change|return|rotate|swap|entrust|let|delay|ask|tell)\b/;
 return order.test(a)&&order.test(b)&&/\b(?:today|tonight|at (?:[0-2]?\d(?::\d\d)?(?: ?[ap]m)?|five|seven)|this (?:morning|evening|afternoon))\b/.test(a)
  &&/\bonly (?:after|if|when|once|upon|with)\b/.test(b)&&!classify(a);
}
export function clauses(source,edition='scope-v2',policy=null){
 const out=[];
 const current=edition!=='scope-v1';
 const check=original=>{
  const s=policy?.phrase?.(original)??original;
  return current&&contingent(s)||policy?.awaiting(s)?'conditional':classify(s);
 };
 let continuation=false;
 function prohibitPrevious(reason,qualifier){
  // A free-standing "wait" or "only if" refers to the last instruction group.
  const group=out.at(-1)?.sentence;
  const targets=policy?.qualifies(qualifier);
  for(let i=out.length-1;i>=0&&out[i].sentence===group;i--){
   if(targets?.length)out[i].held=[...new Set([...(out[i].held??[]),...targets])];
   else out[i].reason??=reason;
  }
 }
 const unsafe=instructionToModel.test(normalize(source));
 for(const [sentence,block] of sentences(source).entries()){
  const add=(span,reason=check(span.text))=>out.push({start:span.start,end:span.end,sentence,reason:unsafe?'model-instruction':reason});
  // Keep proof of a completed prerequisite separate from the current order.
  const prefix=current&&source.slice(block.start,block.end).match(completed)?.[0];
  if(prefix&&prefix.length<block.end-block.start&&!/\b(?:not|never|unless|if|no|without)\b/i.test(prefix)){
   add({start:block.start,end:block.start+prefix.trimEnd().length},'past-context');
   block.start+=prefix.length;block.text=normalize(source.slice(block.start,block.end));
  }
  if(policy?.retroactive?.(block.text)||backReference.test(block.text)||(laterQualifier.test(block.text)&&!block.text.includes(',')))prohibitPrevious('withdrawn',block.text);
  const topic=check(block.text);
  // A dangling condition or a colon introducing a list can span a full stop.
  const continuing=continuation&&!/\b(?:independently|separately|regardless|now|immediately|confirmed|approved|instead)\b/.test(block.text);
  continuation=leadingCondition.test(block.text)&&(block.text.includes(':')||!/[,\s](?:cancel|give|move|start|set|take|send|change|transfer|make|hand|assign|switch|have|put|direct|reroute|use|pass|call off|bring|let|will|should|goes|starts|is due)\b/.test(block.text)&&!block.text.includes(','));
  if(continuing){add(block,'conditional');continuation=true;continue}
  if(topic==='quoted'||topic==='question'||block.text.includes('?')){add(block,topic);continue}
  const groups=pieces(source,block.start,block.end,independent);
  for(const [i,group] of groups.entries()){
   const s=group.text;
   if(i>0&&(policy?.retroactive?.(s)||backReference.test(s)||laterQualifier.test(s)||/^(?:if|unless|when|once)\b/.test(s)&&!s.includes(',')||/^(?:it|that|this) (?:still )?(?:needs?|requires?|depends|is conditional)\b/.test(s)))prohibitPrevious('withdrawn',s);
   // A precondition in front governs the coordinated actions that follow.
   // A fresh sentence or explicit contrast can create its own instruction.
   if(leadingCondition.test(s)||/^(?:do not|don't|never|disregard|ignore|wait|maybe|could|would|should we|hold off|we (?:may|might|could|would))\b/.test(s)||/^[^:]{0,64}\b(?:plan b|proposal|tentative|draft|hypothetical|suggestion|considering|unapproved|not confirmed)\b[^:]*:/.test(s)){
    add(group,check(s)??'unconfirmed');continue;
   }
   const parts=/\bboth (?:switch|change|swap|move)\b/.test(s)?[group]:pieces(source,group.start,group.end,andOrList);
   const joint=parts.length>1&&parts.some(p=>check(p.text)==='conditional');
   const cancelGroup=/^(?:please )?(?:cancel|call off|scrap)\b/.test(s);
   for(const [j,part] of parts.entries()){
    // Preserve coordinated objects in "cancel X and Y". Do not spread a
    // cancellation into an independent directive like "and start the crew".
    if(joint&&!/\b(?:now|immediately|regardless|independently)\b/.test(part.text)&&
      (edition==='scope-v1'||!timedFirst(parts,j))){
     add(part,'conditional');
    }else if(j&&cancelGroup&&/^(?:the |our )?(?:evening shift|pickup|key handoff|van run|collection)[.!;]?$/.test(part.text)){
     add(part);out.at(-1).sharedCancel=true;
    }else add(part);
   }
  }
 }
 return out;
}
