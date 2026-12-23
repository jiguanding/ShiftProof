// Shared by the served profile and its model-free control. Identify a
// grammatical object before considering either a named gate or a vehicle.
import {normalize} from '../../dispatch/clauses.mjs';
import {extendPolicy as previous} from '../grammar.mjs';
import {propose as withPolicy,rules as withoutModel} from '../../context/language.mjs';

const move=/\b(?:move|send|ship|carry|drive|bring|route|redirect|reroute|take|guide|transport|deliver|steer|direct|collect|drop off|transfer) (.{1,72}?) (?:to|into|towards?|through|via|at|from|over to|back to) (?:the |our |a |that |new )*(?:north|south)\b/;
const duty=/\b(?:pickup|pick-up|van|truck|vehicle|driver|collection|groceries|order|donations?|food|supplies|produce)\b/;
const support=/\b(?:with|in|by|on|aboard|inside|using|alongside|for|via) (?:a |the |our |your |my |pickup |delivery )*(?:driver|van|truck|vehicle)\b/;
export function cargo(line){
 const m=move.exec(line);
 if(!m||duty.test(m[1])||/\b(?:so|but|and|then|if|after|when|unless|while|because)\b|[,:;!?]/.test(m[1]))return false;
 const around=line.slice(0,m.index)+' '+line.slice(m.index+m[0].length);
 return support.test(around)||/\b(?:have|ask|let|make|tell|get) (?:the |our |your |my |pickup )*(?:driver|van|truck|vehicle)(?: to)?\s*$/.test(line.slice(0,m.index));
}
export function extendPolicy(base){
 const prior=previous(base);
 return {...prior,refine(text,parts,analyses){
  prior.refine(text,parts,analyses);
  for(const [i,p]of parts.entries()){
   if(p.reason||!analyses[i].van?.value)continue;
   if(cargo(normalize(text.slice(p.start,p.end))))analyses[i].van={reason:'different-object'};
  }
 }};
}
const extension={version:'precision-v7',extendPolicy};
export const propose=(text,raw,all=false)=>withPolicy(text,raw,all,extension);
export const rules=(text,context,all=false)=>withoutModel(text,context,all,extension);
