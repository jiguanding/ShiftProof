// A candidate must have an in-domain object and an assignable value in the
// same active clause. Weak readings can corroborate Qwen, never fill a blank.
import {tasks} from '../intent.mjs';

const van=/\b(?:pick[ -]?up|van|driver|truck|vehicle|collection|loading (?:bay|entrance|point)|pickup point)\b/;
const key=/\b(?:keys?|key[ -]?holders?|key[ -]?rings?|custodian)\b/;
const shift=/\b(?:crew|shifts?|evening (?:workers|team|staff)|tonight's (?:workers|team|staff)|packers|packing|sorting team|work session)\b/;
const all=/\ball (?:three|3) (?:tasks|assignments|jobs)\b/;
const swap=/\b(?:other|alternate|opposite|swap|rotate|alternative|reverse)\b/;
const cancel=/\b(?:cancel(?:led|ed|lation)?|call(?:ed)? off|scrap(?:ped)?|(?:is|are|has been) off|no (?:van|pickup|collection|crew|evening shift) today|won't (?:happen|run))\b/;
const routeLocation=/\b(?:north|south|northern|southern)(?:[- ](?:door|gate|entrance|bay|side))?\b/;
const unsuitableLocation=/\b(?:east|west|eastern|western|northeast|southwest|northwest|southeast|upstairs|downstairs|reception|registration|parents?|school|shuttle|taxis?|bus|visitors?|donor|guest|desk|workshop|lobby|hall|car park|permit|parking|inspection|maintenance|repairs?|cleaning|washing|wash|fuel|tires?|tyres?|garage|license|badges?|signs?|banner|break|training|meeting|test|interview|insurance|decals?|poster|office|fundraiser|ambulance|tours?|painting|passengers?)\b/;
const otherKey=/\b(?:car|van|ignition|vehicle|truck|bus|shuttle|office|locker|desk|mailbox|drawer|gate|bathroom|room \d+|bike|bicycle|garage|safe|cash|till|master|house|apartment|cabinet|freezer|kitchen|cooler|generator|front door|server|login|password|points?|skills?|performance|reasons?|issues?|items?|tags?|copies|duplicates?|cut|copy|order|missing|replace|repair|find|search|lost|look for|email|print|paint|label|photo|receipt|audit|inventory|report|training)\b/;
const otherTime=/\b(?:morning|night shift|day shift|lunch|noon|afternoon|tomorrow|school|training|orientation|briefing|registration|reception|security|visitors?|cleaning|janitors?|driver|dinner|kitchen|breaks?|meeting|check[- ]?in desk|interview|ends?|finish(?:es)?|finished|clock(?:s)? out|end time|dismiss\w*|closing|wrap up|deliver(?:y|ies)|carpool|bus|shuttle|rooms?|tables?|line \d+|unit \d+|group \d+|hours? of|people|workers? (?:off|leave)|meal|alarm|reminder|lobby|donor|donation|roster photo)\b/;

const specificPlace=/\b(?:door|entrance|gate|bay|collection point|loading point)\b/;
const assignment=/\b(?:assign|pass|hand|give|entrust|transfer|return|send|put|switch|change|make|leave|let|have|ask|arrange|need|want|carry|take(?:s|n)?|taking|hold(?:s|ing)?|look after|manage|responsible|care|custody|in charge|on|duty|with|to|for|over|new|become|gets?|go(?:es)?|back|instead|now|as of|from today|next|update)\b/;
const routing=/\b(?:move|change|send|direct|switch|route|reroute|redirect|return|use|using|go(?:es)?|head|pull|drive|meet|take|drop|collect|due|report|arrive|now|new|instead|from today|only|confirmed|for|to|at|today|via|by|through|round|choose|park|back|order|update|must)\b/;
const scheduling=/\b(?:set|move|change|start\w*|bring|reschedule|switch|schedule|shifted|advance|delay|postpone|push|clock\w* in|at|by|from|for|to|on|report|instead|slot|earlier|later|tonight|today|now|due|revised|confirmed|effective|arrive)\b/;

// A task word can qualify an entirely different head noun. An open-ended
// list of excluded objects will always miss e.g. "van [something] bin".
// Admit a grammatical continuation or a known part of the tracked task.
const connector=/^(?:a|an|the|at|by|from|to|for|of|in|on|off|into|around|away|toward|towards|through|via|with|out|as|back|over|up|after|before|today|now|immediately|tonight|here|there|please|instead|only|entirely|altogether|again|today's|tonight's|go|goes|going|will|must|should|needs?|has|have|is|are|was|were|gets?|switch|use|be|due|starts?|starting|begins?|arrives?|report|reports|come|comes|cancelled|canceled|called|either|both|and|or|this|that|two|five|seven|later|earlier|forward|other|takes?|taking|held|new|assigned|confirmed|effective|not|than|no|so|rather|right)$/;
const complements={
 van:/^(?:point|site|entrance|side|location|gate|door|route|pickup|collection|van|driver|run|trip|bay|stop|round|loading|pull|go|head|meet|park|take|use|drive|north|south|northern|southern|needs?|can|match|arrival|destination|change|return|wait|turn|other)$/,
 key:/^(?:assignment|custodian|keeper|duty|holder|ring|transfer|handoff|handover|hand|exchange|custody|responsibility|passes|goes|dev|lena|look|care|belongs|changes|rotate)$/,
 shift:/^(?:shift|workers|members|team|crew|staff|time|slot|clock|clocks|start|reporting|schedule|arrive|move|revised|commences|begins|meet|meets|show|bring|seven|five)$/
};
function differentHead(s,subject,t){
 const hit=subject.exec(s);
 if(!hit)return false;
 const rest=s.slice(hit.index+hit[0].length);
 const word=rest.match(/^(?:'s)?[ -]+([a-z]+)\b/)?.[1];
 return !!word&&!connector.test(word)&&!complements[t].test(word);
}

const evidence=(value,strong=true)=>({value,strong});
const blocked=reason=>({reason});
const choose=(values,strong)=>{
 const options=[...new Set(values)];
 if(options.length===0)return blocked('unsupported-value');
 return options.length===1?evidence(options[0],strong):blocked('conflict');
};
// Ignore an explicitly superseded value, retaining the destination.
function destination(s){
 return s.replace(/\b(?:instead of|rather than|away from|not|from)\s+(?:the\s+)?(?:north(?:ern)?|south(?:ern)?|dev|lena|five|seven|5|7|17:00|19:00)\b(?:\s*(?:pm|o'clock))?/g,' ')
  .replace(/\b(?:north|south) (?:is |was )?cancel(?:led|ed)\b/g,' ');
}
function route(s,sharedCancel){
 // A location by itself is not a van destination. Only a direct gate
 // instruction may omit the vehicle, never 'move [an object] to South'.
 const implicit=specificPlace.test(s)&&/^(?:please |now )?(?:use|go to|switch to|move to|take) (?:the )?(?:north|south|other|opposite|alternate) (?:entrance|gate|door)(?: today| now)?[.!;]?$/.test(s);
 if(!van.test(s)&&!implicit)return null;
 if(unsuitableLocation.test(s)||differentHead(s,van,'van'))return blocked('different-object');
 if(sharedCancel||cancel.test(s)){
  if(/\b(?:entrance|gate|door|side|route|request|order|transfer|change|plan)\b/.test(s)||!van.test(s))return blocked('unclear-cancel');
  return evidence('cancel',/\b(?:collection|run|pick[ -]?up|trip)\b/.test(s));
 }
 if(swap.test(s)&&!routeLocation.test(destination(s)))return evidence('other');
 const d=destination(s);
 const values=[...d.matchAll(/\b(north|south)(?:ern)?\b/g)].map(m=>m[1]);
 if(!values.length&&/\b[ns] (?:entrance|gate|door)\b/.test(d))return evidence(/\bn /.test(d)?'north':'south',false);
 if(!routing.test(s)&&!/(?:->|→|=>|^north |^south )/.test(s))return blocked('no-action');
 const strong=/\b(?:use|move|switch|send|direct|redirect|return|change|route|reroute|drive|meet|pull|go|head|confirmed|only|report)\b/.test(s)
  ||/\b(?:north|south)(?:ern)? (?:door|entrance|gate) for\b/.test(s);
 return choose(values,strong);
}
// In v2 an actual key mention takes precedence over a role name elsewhere
// in the clause. Check all key noun phrases. Recognize the storage area or
// an unqualified transfer. An unknown modifier must not inherit a valid name.
const storageArea=/\b(?:store(?:house)?|storage|pantry|warehouse|lockup)(?:[ -]?room)?$/;
const barePrefix=/\b(?:the|our|your|my|a|an|this|that|today's|tonight's|give|pass|take|hand|hold|assign|transfer|swap|rotate|new|other|alternate|next|current|for|as|on|with|and|cancel|to|dev|lena)$/;
const destinationNoun=/^(?:dev|lena|(?:the )?(?:other|next|alternate) (?:custodian|person|keyholder)|(?:the )?(?:pantry|store(?:house)?|storage|warehouse|lockup)(?:[ -]?room)?|today|tonight|this (?:shift|evening|afternoon)|the rest of|now|take|hold|manage)\b/;
function unsupportedKey(s){
 const nouns=[...s.matchAll(/\bkey(?:s|[ -]?holders?|[ -]?rings?)?\b/g)];
 if(!nouns.length)return true;
 for(const match of nouns){
  const left=s.slice(0,match.index).trimEnd().replace(/-$/,'');
  const right=s.slice(match.index+match[0].length);
  if(left&&!storageArea.test(left)&&!barePrefix.test(left)&&!/[,:/-]$/.test(left))return true;
  const relation=right.match(/^ (?:over |back )?(?:to|for) (.+)/);
  if(relation&&!destinationNoun.test(relation[1]))return true;
  if(differentHead(s.slice(match.index),key,'key'))return true;
 }
 // "Key" in a memo, or an instruction to duplicate or repair a key, is
 // not a transfer. A stray "point" earlier in a sentence has no such effect.
 return /\b(?:duplicate\w*|copy|copied|copies|cut|replace|repair|find|search|lost|missing|look for|order|print|label|photograph|paint|discard|destroy|throw away|e-?mail)\b/.test(s);
}
function custody(s,sharedCancel,edition){
 if(!key.test(s))return null;
 if(differentHead(s,key,'key'))return blocked('different-object');
 if(edition==='scope-v1'){
  const room=/\b(?:storage|store|pantry|storeroom|storehouse|warehouse|lockup)(?:[ -]?room)?[ -]keys?\b/.test(s);
  if((otherKey.test(s.replace(/\bat (?:(?:dev|lena)'s|the) desk\b/g,'').replace(/\b(?:van|truck) and key\b/g,'key'))&&!/\bboth (?:switch|swap|change)\b/.test(s))
     ||/\bkeys? (?:to|for) (?:a |the )?(?!(?:dev|lena|storage|store|storeroom|pantry|warehouse|lockup|other|today|the (?:pantry|store|storage|other|warehouse|lockup))\b)[a-z]+/.test(s))
   return blocked('different-object');
  if(!room&&!/\b(?:the|our|a|my|that|this|on|for|cancel|both|take|give|hand|with|transfer|assign|your|and|today's|tonight's|store|pantry|storage|room)\s+keys?\b|^(?:keys?|keyholders?)\b|\b(?:key[ -]?holders?|key[ -]?rings?|custodian|key (?:handoff|transfer|handover|duty))\b/.test(s))
   return blocked('different-object');
 }else if(unsupportedKey(s))return blocked('different-object');
 if(sharedCancel||cancel.test(s)){
  if(!/\b(?:transfer|handoff|hand[ -]?over|exchange|handing|custody|assignment|key duty)\b/.test(s)||/\b(?:request|idea|plan)\b/.test(s))return blocked('unclear-cancel');
  return evidence('cancel');
 }
 if(swap.test(s)&&!/\b(?:lena|dev)\b/.test(destination(s)))return evidence('other');
 if(!assignment.test(s)&&!/(?:2 |->|=>|→)/.test(s))return blocked('no-action');
 let d=destination(s);
 // Recipient and source in the same clause, e.g. "Dev should give Lena the key".
 const to=d.match(/\b(?:give|hand|assign|pass|to|with|by|entrust|make|put|have|let|for)\s+(dev|lena)\b/)
  ??d.match(/\bat (dev|lena)'s desk\b/);
 const names=to&&!(new RegExp('\\b'+to[1]+' or\\b')).test(d)?[to[1]]:[...d.matchAll(/\b(dev|lena)\b/g)].map(m=>m[1]);
 if(/\b(?:give|assign|pass|hand|transfer|return|send|entrust)\b.*\bto (?!dev\b|lena\b|the (?:pantry|store|storage|other|warehouse|lockup)\b|take\b|hold\b)[a-z]/.test(s))
  return blocked('unsupported-value');
 const strong=/\b(?:assign|pass|hand|give|entrust|transfer|return|put|switch|make|have|leave|rotate|let|takes?|taking|new|holds?|duty|in charge|in .{1,12} care)\b/.test(s);
 return choose(names,strong);
}
function roster(s,sharedCancel){
 if(!shift.test(s))return null;
 if(differentHead(s,shift,'shift'))return blocked('different-object');
 if(/\b(?:crew|team|shift|group) (?:[57]|five|seven)\s*[,/-]|\b(?:[57]|five|seven) (?:of (?:our|the)|on (?:the|this)|more|extra|additional)\b|\b(?:we |i )?need (?:[57]|five|seven) (?!pm|o'clock)\b/.test(s))return blocked('different-object');
 if(otherTime.test(s)||/\b(?:[57]|five|seven)\s+(?:workers?|people|volunteers?|staff|drivers?|shifts?|boxes|hands?|teams?|members?|packers?|days?|hours?|crews?)\b/.test(s))return blocked('different-object');
 if(sharedCancel||cancel.test(s)){
  if(/\b(?:change|request|plan|start time|meeting|party|proposal)\b/.test(s))return blocked('unclear-cancel');
  return evidence('cancel',/\b(?:shift|crew|work session|packing)\b/.test(s));
 }
 const d=destination(s);
 if(/\b(?:[0-9]|[0-1][0-9]|2[0-3]):(?!00\b)[0-9]{2}\b|\b(?:quarter|half|past|thirty|forty|fifteen|minutes?|noon|midnight)\b|\b\d+\s*(?:am|a\.m\.)\b|\b(?:five|seven)\s*am\b|\b(?:one|three|four|1|3|4) hours?\b/.test(d))
  return blocked('unsupported-value');
 if(swap.test(d)&&!/\b(?:five|seven|5|7|17|19)\b/.test(d))return evidence('other');
 if(/\b(?:two|2) (?:hours?|hrs?)\b/.test(d)){
  if(/\b(?:later|back|delay|push|postpone)\b/.test(d))return evidence('later');
  if(/\b(?:earlier|forward|advance)\b/.test(d))return evidence('earlier');
  return blocked('unsupported-value');
 }
 if(/\b(?:later|earlier) (?:of|slot|time|shift)\b/.test(d))return evidence(/\blater\b/.test(d)?'later':'earlier');
 if(!scheduling.test(s)&&!s.includes('@')&&!/\b(?:crew|packers|shift)\s*(?:[57]p(?:m)?|1[79]h)\b/.test(s))return blocked('no-action');
 const values=[...d.matchAll(/\b(5|7|five|seven|17:00|19:00|17h|19h)(?:\s?(?:pm|p|o'clock|:00))?\b/g)].map(m=>
  /^(?:5|five|17)/.test(m[1])?'5pm':'7pm');
 if(/\b(?:\d{1,2}:\d{2}|\d{1,2}\s*pm)\b/.test(d.replace(/\b(?:[57](?::00)?\s*pm|1[79]:00)\b/g,'')))return blocked('unsupported-value');
 const strong=/\b(?:set|move|change|start\w*|bring|reschedule|switch|schedule|push|report|due|effective|put|now|choose)\b/.test(s);
 return choose(values,strong);
}

// Limited typo corroboration. A single missing/extra/transposed/substituted
// character in a long task word must still agree with the model. Never infer
// people from a misspelling or accept a typo for automatic execution.
function near(a,b){
 if(a[0]!==b[0]||Math.abs(a.length-b.length)>1||a===b)return false;
 let i=0;while(a[i]===b[i]&&i<a.length)i++;
 if(a.length!==b.length)return a.length>b.length?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1);
 return a.slice(i+1)===b.slice(i+1)||(a[i]===b[i+1]&&b[i]===a[i+1]&&a.slice(i+2)===b.slice(i+2));
}
const lexicon=['pickup','south','north','cancel','evening','collection','storage','entrance'];
export function ground(s,sharedCancel=false,edition='scope-v2'){
 if(all.test(s)&&swap.test(s))return Object.fromEntries(tasks.map(t=>[t,evidence('other')]));
 const corrected=s.replace(/\bcncl\b/g,'cancel').replace(/\bmov\b/g,'move').replace(/\b[a-z]{4,11}\b/g,w=>lexicon.find(target=>near(w,target))??w);
 const out={};
 for(const [task,read] of Object.entries({van:route,key:custody,shift:roster})){
  const direct=read(s,sharedCancel,edition);
  if(direct?.value||direct?.reason==='different-object'||corrected===s){out[task]=direct;continue}
  const fuzzy=read(corrected,sharedCancel,edition);
  out[task]=fuzzy?.value?evidence(fuzzy.value,false):direct;
 }
 return out;
}
