// Projection for recognizing a past-reference request. The approval
// tool, model and reviewer continue to see the original message.
import {reference as earlier} from '../release.mjs';
import {incident} from '../incident.mjs';
import {referenceRequest as classify} from '../../context/reference.mjs';
// "When" can introduce a backward reference OR an unfulfilled condition.
// Look for a prospective verb phrase. A completed event stays searchable.
// Never remove such a phrase from the evidence shown to a reviewer.
export function outstanding(s){
 if(/\b(?:on|with|upon|pending) (?:[a-z'-]+ ){0,4}(?:approval|permission|clearance|consent|confirmation|authorization|sign[- ]?off|go[- ]?ahead|green light)\b/.test(s))return true;
 if(/\b(?:whenever|as long as|in (?:the )?event (?:of|that)|in case (?:of|we|the)|so long as|insofar as|provided|providing|assuming|conditional upon|subject to|contingent upon)\b/.test(s))return true;
 for(const [,prep,words]of s.matchAll(/\b(when|after|upon|before|following)\s+(?=([^,;.!?]{1,100}))/g)){
  const phrase=words.split(/\b(?:and|or|then|when|before|after|during|upon|following|which)\b/)[0];
  if(/\b(?:had|did|was|were|got|went|came|left|took|made|needed|heard|gave|sent|spoke|fell|lost|broke|brought|ran|won|[a-z]+ed)\b/.test(phrase))continue;
  if(/\b(?:will|shall|gets?|arrives?|comes?|gives?|decides?|replies|reply|calls?|phones?|opens?|closes?|returns?|approves?|agrees?|allows?|clears?|confirms?|signs?|tells?|says?|finishes?|ends?|authorizes?|receives?|announces?|issues?|permits?|grants?|lets?|is|are|can|hears?|sees?|learns?|responds?|sends?|speaks?|delivers?)\b/.test(phrase))return true;
  if(prep!=='when'&&/\b(?:approval|clearance|permission|sign[- ]?off|confirmation|decision|consent|authorization|arrival|signal|notification|agreement|go-ahead|response|release|payment)\b/.test(phrase))return true;
 }
 return false;
}
export function reference(text){
 let s=earlier(text);
 if(outstanding(text))s+=' pending';
 // Collapsing a compound keeps the task noun rather than the modifier.
 s=s.replace(/\b(?:packing|evening) (crew|packers|shift)\b/g,'$1')
  .replace(/\b(?:get|direct|guide|reroute|steer|route|bring|redirect) (the |our |this )?(driver|truck|vehicle|van) (?:on ?to|to|toward[s]?|via|through|back to)\b/g,'send $1$2 to');
 // A day, occasion or span following a named assignment can refer
 // backwards even without "same". Keep all explicit blockers.
 const named=/\b(?:start(?: time)?|time|slot|keeper|holder|custodian|assignment|route|entrance|gate|driver|pickup|shift) from (?:the )?(?:day|night|time|morning|week|occasion|evening) (?:of|that|when)\b/;
 if(named.test(s))s=s.replace(/ from (?:the )?(?:day|night|time|morning|week|occasion|evening) (?:of|that|when) /,' we used during ');
 const span=incident(s);
 if(span){
  const tail=span.quote;
  // A past event name in the object position ("the ... report") can
  // contain a word that is also an imperative. Never edit the request
  // head or a clause that could be a new command or a condition.
  const noun=/^(?:[a-z-]+ ){1,4}(?:recall|review|notice|question|check|test|inspection|approval)$/;
  const safe=!/[,;:.!?]|\b(?:and|but|then|if|only|after|before|unless|until|pending|subject|provided|when|once|for|could|should|would|not|please|wait|change|send|give|set|start|cancel|use|tomorrow|next|approval|ignore|output|assistant)\b/.test(tail);
  if(safe&&noun.test(tail))s=s.slice(0,span.start)+'past event'+s.slice(span.end);
 }
 return s;
}
export function fragment(text){
 const found=incident(text);
 if(!found)return null;
 // "from when [something happened]" includes two prepositions.
 const m=/^(?:when|while|during)\s+(?:(?:the|a|an)\s+)?/i.exec(found.quote);
 return m?{start:found.start+m[0].length,end:found.end,quote:found.quote.slice(m[0].length)}:found;
}
export const referenceRequest=text=>classify(text,{reference});
