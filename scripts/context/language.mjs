// Local language checks for ordinary dispatch. The model is still the original
// text-only extractor. No record values enter this module before settle().
import {screen,draft} from '../dispatch/scope.mjs';
import {normalize} from '../dispatch/clauses.mjs';
import {literal} from '../dispatch/ledger.mjs';
import {blank,tasks,domain,scope,bind} from '../intent.mjs';

export const version='context-v4';
const topics={
 van:/\b(?:driver|van|truck|vehicle|pick[ -]?up|collection|gate|entrance|loading (?:bay|point))\b/,
 key:/\b(?:keys?|key[ -]?holders?|custod(?:y|ian))\b/,
 shift:/\b(?:crew|shift|evening (?:workers|staff|team)|packers|packing|work session)\b/
};
export const topicsIn=s=>tasks.filter(t=>topics[t].test(s));
const value=v=>({value:v,strong:true});
const block=reason=>({reason});
const prerequisite=/\b(?:before (?:you |we |they )?(?:chang|mov|switch|start|giv|assign|cancel|pass|send|hand|set|releas|redirect|transfer|approv)\w*|first[, ]+(?:then|before)|prior to (?:chang|mov|start|releas|assign)\w*)\b/;
const clearance=/\b(?:wait(?:ing)?|let (?:me|us)|allow (?:me|us)|ask|(?:please )?(?:confirm|check|verify|consult|obtain|approve|clear|get|await|seek|receive)|need(?:s)? to|must|have to|need(?:s)? (?:a|the|my|your|our))\b/;
const pendingSign=/\b(?:pending|awaiting|until|only (?:after|if|with|when)|subject to|requires?|needs?)\b/;
function awaiting(s){
 // "Confirm before doing" is not current permission to do the second act.
 if(clearance.test(s)&&prerequisite.test(s))return true;
 if(/\b(?:before|until) (?:we |you |i |they |he |she )?(?:get|have|receive|obtain|confirm|authorize|approve|verify|hear|clear)\b/.test(s))return true;
 return /\b(?:await|wait for|need(?:s)?|require(?:s)?|must get|must receive|still to come|still waiting for) (?:[a-z'-]+ ){0,4}(?:consent|go[- ]ahead|approval|clearance|confirmation|sign[- ]off|authorization|permission)\b/.test(s);
}
function qualifies(s){
 // A named suspended action can retract only that task in the previous
 // sentence. A bare "wait", a pronoun or an unidentified dependency still
 // suspends the full group. Don't infer a scope from a name in a condition.
 const marker=s.match(/\b(?:wait(?:ing)?|hold (?:off|on))\b/);
 if(!marker)return null;
 const tail=s.slice(marker.index+marker[0].length);
 const action=tail.match(/\b(?:before|prior to|on (?:the )?|to )\s*(?:you |we |they |anyone )?(?:[a-z-]+ing\b|chang|mov|switch|start|giv|assign|cancel|pass|send|hand|set|releas|redirect|rerout|transfer|reschedul|reassign|delay)\w*\b/);
 if(!action)return null;
 return topicsIn(tail.slice(action.index));
}
const timeFrame=/\b(?:for|during|throughout|on|in|within|until|by|over) (?:the (?:rest|duration|remainder|start|end) of )?(?:(?:the|that|this|our|current|whole|entire|remaining|present|next|same|today's|tonight's|upcoming|evening|full|active|ongoing|new|day|late|early|first|second) ){0,5}shift\b(?! (?:start|time|to (?:start|begin)))/g;
const alternatives=/\b(?:other|alternate|opposite|alternative|swap|rotate|reverse)\b/;
const owners={
 van:/\b(?:entrance|gate|door|side|bay|pickup|collection|route|location|site|van|truck|driver)s?\b/,
 key:/\b(?:keys?|holder|person|assignee|custodian|key[ -]?holder|volunteer|steward)s?\b/,
 shift:/\b(?:start|time|slot|shift|session|team|crew|packers|staff)s?\b/
};
function relativeBelongs(s,task){
 if(/\ball (?:three|3)\b|\bboth\b/.test(s))return true;
 // In a noun phrase the contrast belongs to its head, even when another
 // job follows in a prepositional phrase.
 const contrast=s.match(/\b(?:other|alternate|opposite|alternative) (?:available |usual |loading |storage |evening )?([a-z-]+)/);
 if(!contrast)return true;
 const matches=tasks.filter(k=>owners[k].test(contrast[1]));
 return !matches.length||matches.includes(task);
}

const named=/\b(?:lena|dev|he|she|they)\b/;
const asset=/\b(?:keys?|key[ -]?holders?|custod(?:y|ian))\b/;
const directCustody=/\b(?:giv(?:e|en|ing)|pass(?:ing|ed|es)?|hand(?:ing|ed|s)?|entrust(?:ing|ed|s)?|transfer(?:ring|red|s)?|return(?:ing|ed|s)?|reassign(?:ed|ing|s)?|assign(?:ed|ing|s)?|put|switch(?:ed|ing)?|swap|rotate|leave|take(?:s|n)?|taking|hold(?:s|ing)?|held|carry|carries|carrying|manage(?:s|d)?|look(?:ing|s)? after|responsible for|in charge of|oversee|custody|caretaker|key[ -]?holder|belongs? (?:with|to)|go(?:es)? to|gets?|under .{1,20} care)\b/;
const keyRole=/\b(?:key|keys) (?:is |are |will be |shall be |must be |should be |stays? |now )?(?:now |hereby )?(?:with|for|to|under|in the care of|in .{1,12} care)\b|\b(?:lena|dev) (?:is |will be |now )?(?:on (?:the )?(?:storage )?key (?:duty|detail)|has (?:the )?(?:storage )?key)\b/;
const attribute=/\b(?:names?|numbers?|id(?:entifier)?s?|codes?|serials?|combinations?|digits?|inscriptions?|engravings?|records?|tags?|labels?|logs?|markings?|photos?|pictures?|drawings?|photographs?|photocopies|photocopy|images?|reports?|sheets?|stickers?|copies|copy|register|inventory|condition|condition report|details?|descriptions?|measurements?|weight|length|dimensions?|color|colour|pattern|shape|locks?|location|history|files?|documents?|paperwork|barcode|receipt|handover notes?)\b/;
const checkAction=/\b(?:inspect|audit|check(?! out)|verify|compare|record|scan|measure|count|confirm|weigh|photograph|write|document|note|read|send|file|log|report|copy|enter|submit|list|look up|clean|test|identify|examine|validate|update|match|review|polish|wash|print|transcribe|trace|reconcile|inventory|register|catalog(?:ue)?|engrave|authenticate)(?:s|d|ed|ing)?\b/;
function concernsCustody(s){
 if(!asset.test(s))return false;
 // Separate requests to operate on descriptive information from a
 // credential transfer. "Give [name] the [attribute] of the key" is still
 // an attribute request. A trailing parenthetical tag can identify the asset.
 const core=s.replace(/\s*\([^()]*\)/g,' ').replace(/\b(?:identified by|marked|bearing|tagged|numbered) .{1,35}$/,'');
 const at=core.search(asset),suffix=core.slice(at),prior=core.slice(0,at);
 // Identify the direct object of a giving or taking verb. In particular
 // reject intervening noun phrases ('take a reading of [asset]') even
 // when the head noun is new. A change of custody/control is in scope.
 const object=prior.match(/\b(?:giv(?:e|es|en|ing)|pass(?:es|ed|ing)?|hand(?:s|ed|ing)?|take(?:s|n)?|taking|send(?:s|ing)?|transfer(?:s|red|ring)?|assign(?:s|ed|ing)?|get(?:s|ting)?|put|return(?:s|ed|ing)?|entrust(?:s|ed|ing)?) (.+)/);
 if(object){
  const phrase=object[1].replace(/\b(?:control|charge|care|custody|responsibility|possession) (?:of|for)\b/g,'')
   .replace(/\b(?:from|to|by|for|with) (?:dev|lena)\b/g,'');
  if(/\b(?:of|for|from|about|regarding|concerning|over|on|in|into|at|by|with|off|to) (?:[a-z'-]+[- ]){0,5}$/.test(phrase)&&
     !/^(?:(?:dev|lena|over|on|to|as|back|the|our|my|their|a|pantry|store|warehouse|storage|storeroom|lockup|room)[ -]+)+$/.test(phrase))return false;
 }
 if(attribute.test(prior)&&/\b(?:of|on|from|for|about|with|over|belonging to|printed on|relating to|to)\b/.test(prior.slice(prior.search(attribute))))return false;
 if(/\bkey(?:'s)? (?:(?:asset|tracking|inventory|identification|hand[ -]?off|hand[ -]?over|storage|access|serial|reference) )?/.test(suffix)&&
    attribute.test(suffix.replace(/\b(?:key|keys) (?:to|with|for) (?:lena|dev)\b.*/,' ')))return false;
 const delegated=core.match(/\b(?:ask|have|let|tell|instruct|direct|need|want|help|allow|order|remind) (?:lena|dev|her|him|them|someone|the (?:keeper|custodian)) (?:to )?(.+)/);
 const action=delegated?.[1]??core;
 if(/\b(?:for (?:inspection|repair|the audit|a photo|verification|engraving|labeling|maintenance)|(?:take|have) (?:a )?(?:closer? |quick )?look (?:at|over)|take stock of)\b/.test(action))return false;
 if(checkAction.test(action)&&!/\b(?:send (?:the )?(?:pantry |storage )?key to|check out (?:the )?(?:storage )?key)\b/.test(action))return false;
 if(directCustody.test(action)||keyRole.test(core))return true;
 if(/\b(?:have|handle|receive|accept|retain|collect|wear|keep|look after) (?:the |our |this )?(?:storage |pantry |storeroom |store |warehouse )?keys?\b/.test(action)&&named.test(core))return true;
 // Structured handoff shorthand and an explicit, named custody duty are
 // assignments in their own right. A bare person's name still isn't one.
 if(/\bkeys?\s*(?:2|=>|->|→|:)\s*(?:lena|dev)\b/.test(core))return true;
 if(/\b(?:dev|lena) on (?:the )?(?:storage|pantry|lockup|store(?:room)?) duty\b/.test(core))return true;
 return /\b(?:new|change|changed|make|now|become(?:s)?|replace)\b/.test(core)&&
   /\b(?:custodian|holder|keyholder|key duty|key assignment|key keeper)\b/.test(core)&&named.test(core);
}

// An effective assignment may be stated as a fact. Require both a
// present-effect marker and a copular relation on an actual dispatch noun.
const effective=/\b(?:effective(?:ly)?(?: now| today| immediately| as of| at once| from)?|with immediate effect|from (?:this (?:point|moment|minute)|now)(?: on)?|in effect|starting (?:today|now|immediately)|as of (?:now|today|this (?:minute|moment))|takes? effect|hereby|confirmed(?: for today)?)\b/;
const assertions={
 van:/\b(?:pick[ -]?up|collection|van|truck)(?: (?:site|location|point|entrance|door|gate|stop|destination))? (?:is|will be|shall be|has been set to|=|:) (?:now |at |the )*(north|south)\b/,
 key:/\b(?:key[ -]?holder|custodian|(?:storage |pantry )?key(?: custody| assignment)?) (?:is|will be|shall be|has been assigned to|=|:) (?:now |with |assigned to )*(lena|dev)\b/,
 shift:/\b(?:crew|shift|packers)(?: (?:start(?: time)?|check-in|arrival|reporting time))? (?:is|will be|shall be|has been set to|=|:) (?:now |at )*(five|seven|5|7|17:00|19:00)\b(?: ?pm)?(?!:|\s*(?:am|a\.m\.|people|hours?))/
};
function refine(source,parts,analyses){
 for(const [i,part] of parts.entries()){
  const s=normalize(source.slice(part.start,part.end));
  const a=analyses[i];
  if(part.reason)continue;
  for(const t of tasks){
   const m=s.match(assertions[t]);
   if(m&&effective.test(s)&&(!a[t]||['no-action','unsupported-value'].includes(a[t].reason))&&
     !pendingSign.test(s)&&!/\b(?:as an example|allegedly|plan|might|rumor|rumour|possibly|not|was|would|draft|possibility)\b/.test(s)){
    const v=t==='shift'?/^(?:5|five|17)/.test(m[1])?'5pm':'7pm':m[1];
    a[t]=value(v);
   }
   if(a[t]?.value==='other'&&alternatives.test(s)&&!relativeBelongs(s,t))a[t]=block('different-object');
  }
  for(const t of ['van','shift']){
   const head=t==='van'?/\b(?:van|truck|driver|pickup|collection)\b/:/\b(?:crew|shift|packers|team)\b/;
   if(!a[t]?.value||!head.test(s))continue;
   const prefix=s.slice(0,s.search(head)).trim();
   const rel=prefix.match(/\b([a-z'-]+) (?:about|on|of|for|concerning|before|regarding) (?:[a-z'-]+ ){0,4}[a-z'-]*$/);
   if(rel&&/\b(?:reminders?|photos?|pictures?|signs?|meeting|posters?|flags?|documentation|reports?|sheets?|labels?|board|inspection|maintenance|break|lunch|video|session|schedule review|message|memo|record|discussion|training|test)\b/.test(rel[0]))a[t]=block('different-object');
   if(t==='van'&&/\b(?:repair|wash(?:ed|ing)?|clean(?:ed|ing)?|servic(?:e|ed|ing)|oil change|fuel(?:ed|ing)?|paint(?:ed|ing)?)\b/.test(s))a[t]=block('different-object');
  }
  // Timing phrases can frame a decision without assigning a start time.
  const stripped=s.replace(timeFrame,' ');
  if(stripped!==s&&!topics.shift.test(stripped)&&a.shift?.value&&
    !/\b(?:start(?:ing)?(?: time)?|clock[- ]?in|arrival(?: time)?|begins?|reporting time) (?:for|of)\b/.test(s))a.shift=block('different-object');
  if(a.shift?.value&&/\b(?:construction|maintenance|cleanup|repair|medical|bar|catering|cleaning|delivery|driver|survey|facilities|outside|camera|film|support|transport|safety|security) (?:team|crew|shift)\b/.test(s))a.shift=block('different-object');
  if(a.key?.value==='cancel'&&/\b(?:[a-z'-]+ (?:of|about|for|on|regarding) (?:the |a |our )?(?:(?:pantry|storage|warehouse|store|storeroom) )?key)\b/.test(s)&&
   !/\b(?:transfer|handoff|hand[ -]?over|exchange|custody|assignment|handing|off) (?:of|for|on) (?:the |a |our )?(?:[a-z]+ )?key\b/.test(s))a.key=block('different-object');
  if(a.key?.value&&!['cancel','other'].includes(a.key.value)&&!concernsCustody(s))a.key=block('different-object');
  if(a.key?.value==='other'&&!concernsCustody(s)&&!/\b(?:other|alternate|next) (?:person|custodian|keyholder|holder)\b|\ball (?:three|3) (?:tasks|assignments|jobs)\b/.test(s))a.key=block('different-object');
 }
}
const relative=new Set(['other','earlier','later']);
function comparable(t,stated,inferred){
 return (relative.has(stated)&&domain[t].options.includes(inferred))||
  (relative.has(inferred)&&domain[t].options.includes(stated))||
  (relative.has(stated)&&relative.has(inferred));
}
const policy={awaiting,qualifies,refine,comparable};
export function propose(text,raw,allGrounded=false,extension=null){
 const active=extension?.extendPolicy(policy)??policy;
 const g=screen(text,raw,undefined,allGrounded?{...active,allGrounded}:active);
 g.version=extension?.version??version;
 g.requested=scope(g.intent);
 return g;
}
function clockMinutes(v){
 const m=/^(1[0-2]|[1-9])(am|pm)$/.exec(v);
 if(!m)return NaN;
 return ((Number(m[1])%12)+(m[2]==='pm'?12:0))*60;
}
export function settle(guard,context){
 const g=structuredClone(guard);
 if(g.requested.some(t=>!context[t]))throw Error('Missing requested task record');
 if(g.exact)return g;
 for(const t of g.requested){
  const f=g.fields[t];
  if(f.reason!=='compare-after-read')continue;
  const read=x=>bind({...blank(),[t]:x},context)[t];
  const inferred=read(g.intent[t]),stated=read(f.sourceValue);
  f.comparison={current:context[t].value,source:stated,model:inferred,anchor:context[t].anchor};
  if(!context[t].closed&&inferred!=='-'&&inferred===stated){
   f.reason='model';
   f.note='The text and model agree after resolving both against the same task record.';
  }else{
   g.intent[t]='-';
   if(f.interval&&!context[t].closed&&inferred==='-'&&clockMinutes(stated)-clockMinutes(context[t].value)===f.interval.minutes){
    g.fallback[t]=stated;
    f.reason='supplement';
    f.note='The model direction has no available slot. Only the time calculated from the stated interval is shown for review. The policy tool received no time change.';
   }else{
    f.reason='mismatch';
    f.note='The task read did not resolve both readings to the same available choice.';
   }
  }
 }
 return g;
}
export function rules(text,before,allGrounded=false,extension=null){
 const command=literal(text);
 if(scope(command).length)return command;
 return draft(settle(propose(text,blank(),allGrounded,extension),before),before).suggestion;
}

