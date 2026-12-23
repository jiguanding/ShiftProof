import {extendPolicy} from './grammar.mjs';
import {past} from '../context/release.mjs';
import {planner as build,referenceRequest as request} from '../context/reference.mjs';
import {propose as proposeWith,rules as rulesWith} from '../context/language.mjs';
import {incident} from './incident.mjs';
import {assess} from './verify-match.mjs';
export const version='precision-v6';

// Grammatical projection for the router only. Neither the model nor
// the history tool ever sees the substitutions below.
export function reference(s){
 let line=past(s)
  .replace(/\b(packers|crew|team) (?:come in|arrive|show up) (?=at|for|by|on)/,'$1 report ')
  .replace(/^(?:(?:please|now|today|kindly)[, ]+)*(?:pass|transfer|entrust|reassign|deliver) (?=(?:the |our |a )?(?:(?:warehouse|pantry|storeroom|storage|store|lockup) )?keys?\b)/,'give ')
  .replace(/\b(?:we|you) (?:approved|agreed on|voted for|selected|authorized|settled on|picked|confirmed|assigned) (?=(?:for|when|during|at|on|in)\b)/,'we chose ')
  .replace(/\b(as |the |we )?(?:last )?(?:used|picked|chose|approved) (?:back )?(?=during|when|for)/,'we chose ');
 // A separate sentence can qualify or suspend the request. Never remove
 // negation from a head, trailing order, condition or proposed future.
 const part=incident(line);
 if(part&&!/[,;:.!?]|\b(?:and|but|if|unless|or|until|pending|before|provided|approval|after|later|then|now|tomorrow|next|please|would you|could (?:we|you)|step|instead)\b/.test(part.quote)){
  const projected=part.quote
   .replace(/\b(?:nobody|no one|none of (?:us|them)|nothing) could\b/g,'they failed to')
   .replace(/\b(?:didn't|did not|couldn't|could not|wasn't|was not|weren't|were not|hadn't|had not)\b/g,'failed to');
  line=line.slice(0,part.start)+projected+line.slice(part.end);
 }
 if(/\b(?:depends?|depending|dependent|contingent|condition(?:al)?|hinges?|unless|await|require[ds]?|prerequisite|wait|not yet|to be confirmed|only (?:when|after|once|upon|on|with|if)|with (?:the )?(?:lead's |my |your )?(?:go-ahead|permission|approval|consent)|on (?:a |the )?(?:signal|go-ahead))\b/.test(line))line+=' pending';
 return line;
}
export const extension={version,extendPolicy,reference,assess};
export const planner=(source,state)=>build(source,state,extension);
export const referenceRequest=text=>request(text,extension);
export const propose=(text,raw,all=false)=>proposeWith(text,raw,all,extension);
export const rules=(text,state,all=false)=>rulesWith(text,state,all,extension);
