// Validate the recalled relation before read_assignment. The list,
/* individual notes and event checks use a single local model. No prompt
   receives the earlier votes, identities, positions or assignment values. */
import assert from 'node:assert/strict';
import {chooseBoth} from '../../context/model.mjs';
import {query,validate} from '../second/questions.mjs';
import {checkRequest} from '../verify-match.mjs';
import {contradiction} from './relations.mjs';
import {factQuestion,passes} from './facts.mjs';
import {fragment} from './reference.mjs';
const messages={
 incomplete:'The request needs a more specific event before an approval can be opened.',
 ambiguous:'Several approvals fit. Ask which incident the sender meant.',
 unrelated:'There is no matching approval. A shared topic alone is insufficient.',
 disagreement:'The list readings point to different approvals or do not support the individual match.',
 contradiction:'A directional or participant conflict ruled out the suggested record. No assignment was opened.',
 unsupported:'The note did not establish the requested event on the additional fact checks.',
 confirmed:'One eligible approval matched. Check the incident and the original message before approving.',
 resolved:'One list reading abstained. Individual checks support the other choice. Check the source with care.',
 recovered:'Both lists proposed the same approval. Additional event and fact checks supported it despite an earlier uncertain reading. Verify it yourself.'
};
const signature=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
export function body(kind,description,record){
 return ['scan','compatible'].includes(kind)?checkRequest(kind,description,record):factQuestion(kind,description,record);
}
function* evaluate(text,index,votes,consensus){
 const span=fragment(text),primary=[],candidates=[],conflicts=[];
 const done=(status,selected=null)=>({span,primary,candidates,conflicts,consensus,status,selected,explanation:messages[status]});
 if(!span||(span.quote.match(/[a-z0-9]+/gi)??[]).length<2)return done('incomplete');
 const ask=(kind,r)=>({kind,decision:r.decision,request:body(kind,span.quote,r.reason)});
 const eligible=index.filter(r=>{
  const conflict=contradiction(span.quote,r.reason);
  if(conflict)conflicts.push({decision:r.decision,...conflict});
  return !conflict;
 });
 const chosen=[...new Set(votes.map(v=>v.decision).filter(Boolean))];
 if(chosen.length>1)return done('disagreement');
 if(!chosen.length)return done('unrelated');
 if(conflicts.some(c=>c.decision===chosen[0]))return done('contradiction');
 const pick=index.find(r=>r.decision===chosen[0]);
 assert.ok(pick);
 if(index.filter(r=>signature(r.reason)===signature(pick.reason)).length!==1)return done('ambiguous');
 // Consider every remaining record. The top vote cannot make two
 // independently supported notes into a unique match.
 for(const r of eligible)if(yield ask('scan',r))primary.push(r.decision);
 for(const r of eligible)if(primary.includes(r.decision)&&(yield ask('compatible',r)))candidates.push(r.decision);
 if(candidates.length>1)return done('ambiguous');
 if(candidates.length&&candidates[0]!==pick.decision)return done('disagreement');
 const rescue=!candidates.length;
 if(rescue&&!consensus)return done('unrelated');
 if(!(yield ask('support',pick)))return done('unsupported');
 const factual=yield ask('facts',pick);
 // Where the individual comparison failed, the two list readings and
 // both subsequent fact checks must agree. A single list vote cannot
 // use this path. Otherwise require independent event corroboration.
 if(!factual&&(rescue||(!(yield ask('entail',pick))&&(!consensus||!(yield ask('contrast',pick))))))return done('unsupported');
 return done(rescue?'recovered':consensus?'confirmed':'resolved',pick.decision);
}
function decide(step,entry,seen){
 const {kind,decision,request}=step;
 assert.ok(entry&&entry.kind===kind&&entry.decision===decision&&!seen.has(entry.id));
 const {kind:_,decision:__,...response}=entry;
 validate(request,response);seen.add(entry.id);
 return kind==='compatible'?entry.raw==='1':kind==='scan'?entry.raw==='Yes':passes(kind,entry.raw);
}
export function assess(text,index,votes,proof,consensus){
 assert.ok(Array.isArray(proof));
 const seen=new Set(votes.map(v=>v.id));
 const steps=evaluate(text,index,votes,consensus);
 let step=steps.next();
 for(const entry of proof){
  assert.ok(!step.done,'Extra fact check');
  step=steps.next(decide(step.value,entry,seen));
 }
 assert.ok(step.done,'Incomplete fact check');
 return {...step.value,proof};
}
export async function select(text,index,port){
 const votes=await chooseBoth(text,index,port);
 const consensus=votes[0].decision===votes[1].decision?votes[0].decision:null;
 const seen=new Set(votes.map(v=>v.id));
 const checks=evaluate(text,index,votes,consensus);
 const proof=[];
 let step=checks.next();
 while(!step.done){
  const {kind,decision,request}=step.value;
  const entry={kind,decision,...await query(request,port)};
  proof.push(entry);
  step=checks.next(decide(step.value,entry,seen));
 }
 return [votes,proof];
}
