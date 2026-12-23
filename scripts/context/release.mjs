import {extendPolicy} from './syntax.mjs';
import {planner as build,referenceRequest as request} from './reference.mjs';
import {propose as proposeWith,rules as rulesWith} from './language.mjs';
export const version='context-v5';
// Match grammatical tense for a historical reference. The original request
// still goes unmodified to the model, MCP, and reviewer.
export function past(s){
 const t=s.replace(/\b(we|you) (?:picked|selected|decided on|settled on|chose|went with|opted for)\b/g,'we chose');
 const past=t.match(/\b(?:as when|as we did when|from (?:the )?(?:occasion|day|time) (?:that |when )?|we (?:used|chose|had|assigned) when)\b/);
 if(!past)return t;
 const split=past.index+past[0].length;
 const tail=t.slice(split);
 // Keep present or future negations, conditions and new instructions as
 // blockers. Only a past negative in the incident description is in scope.
 if(!/^[a-z0-9' -]+[.!]?$/.test(tail)||/\b(?:and|but|if|unless|until|only|pending|provided|move|give|use|take|send|set|start|hand|switch|cancel|hold|return)\b/.test(tail))return t;
 return t.slice(0,split)+tail.replace(/\b(?:would not|did not|could not|was not|were not|had not|wouldn't|didn't|couldn't|wasn't|weren't|hadn't)\b/g,'failed to');
}
export const extension={version,extendPolicy,reference:past};
export const planner=(source,state)=>build(source,state,extension);
export const referenceRequest=text=>request(text,extension);
export const propose=(text,raw,all=false)=>proposeWith(text,raw,all,extension);
export const rules=(text,state,all=false)=>rulesWith(text,state,all,extension);
