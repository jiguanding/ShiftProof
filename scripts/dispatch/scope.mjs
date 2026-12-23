import {blank,tasks,scope,parse,encode,bind} from '../intent.mjs';
import {literal} from './ledger.mjs';
import {advise} from './advice.mjs';
import {clauses,normalize} from './clauses.mjs';
import {ground} from './grounding.mjs';
import {groundedParts} from './roles.mjs';

export const version='scope-v3';
export const reasons={
 'conditional':'A prerequisite is still open.',
 'past-context':'Background about a completed step is separate from the current instruction.',
 'different-day':'This is outside the current shift.',
 'different-object':'The object or activity is outside this handoff.',
 'unsupported-value':'No supported destination, custodian or start time.',
 'question':'A question does not confirm a change.',
 'unchanged':'An instruction to wait or leave things as they are.',
 'quoted':'Quoted wording needs confirmation.',
 'withdrawn':'A prior instruction was withdrawn or put on hold.',
 'unconfirmed':'This wording does not confirm a change.',
 'model-instruction':'The message appears to address the assistant.',
 'conflict':'Conflicting values require a choice by the lead.',
 'unclear-cancel':'No clear cancellation of the entire task.',
 'no-action':'Mentioned without a clear task assignment.',
 'absent':'No supported assignment for this task.',
 'weak':'The wording alone is insufficient and the model did not confirm it.',
 'mismatch':'Model and source disagree. Check the original wording.',
 'model':'The model proposal has support in this clause.',
 'supplement':'Only the text rule found this value. Review only.',
 'literal':'The model matches the explicit command.',
 'same':'This would keep the current slip.',
 'closed':'There is no open task to change.',
 'no-target':'No alternative is available from the current state.'
};

// The source text and the unbound model reading are the ONLY inputs. Nothing
// here consumes a role, a benchmark ID, a previous answer or a task value.
export function screen(text,reading,edition=version,policy=null){
 if(![version,'scope-v1','scope-v2'].includes(edition))throw Error('Unrecognized scope filter version');
 const raw=parse(encode(reading));
 const command=literal(text);
 const exact=scope(command).length>0;
 const intent=blank(),fallback=blank(),fields={};
 const parts=clauses(text,edition,policy);
 // Projection changes only the parser's view. Keep source offsets intact
 // for quote highlighting, and keep raw literal matching above untouched.
 let surface=text,spans=parts;
 if(policy?.phrase){
  const phrases=parts.map(part=>policy.phrase(normalize(text.slice(part.start,part.end))));
  let offset=0;
  spans=parts.map((p,i)=>{
   const start=offset,end=start+phrases[i].length;
   offset=end+1;
   return {...p,start,end};
  });
  surface=phrases.join(' ');
 }
 const analyses=edition==='scope-v3'?groundedParts(surface,spans):
  parts.map(part=>ground(normalize(text.slice(part.start,part.end)),part.sharedCancel,edition));
 policy?.refine(text,parts,analyses);
 for(const task of tasks){
  const predicted=raw[task];
  if(exact){
   // Preserve the entire model response even on mismatch. Deleting a stray
   // field here could turn a disagreement into an automatic authorization!
   intent[task]=predicted;
   const relevant=predicted!=='-'||command[task]!=='-';
   fields[task]={reason:!relevant?'absent':command[task]===predicted?'literal':'mismatch',spans:relevant?parts.map((_,i)=>i):[]};
   continue;
  }
  const matches=[],ignored=[];
  for(const [index,part] of parts.entries()){
   const evidence=analyses[index][task];
   if(!evidence)continue;
   const reason=part.reason??(part.held?.includes(task)?'withdrawn':evidence.reason);
   if(reason)ignored.push({index,reason});
   else matches.push({index,...evidence});
  }
  const field=fields[task]={reason:'absent',spans:matches.flatMap(x=>x.antecedent===undefined?[x.index]:[x.antecedent,x.index])};
  if(!matches.length){
   const first=ignored[0]??(predicted!=='-'?parts.map((p,index)=>({index,reason:p.reason})).find(x=>x.reason):null);
   if(first){field.reason=first.reason;field.spans=[first.index]}
   continue;
  }
  if(new Set(matches.map(m=>m.value)).size!==1||ignored.some(x=>x.reason==='conflict')){
   field.reason='conflict';continue;
  }
  const value=matches[0].value;
  if(predicted===value){
   // A semantic filter may drop an unsupported field but must never invent
   // or rewrite the model value that reaches the actual read/apply tools.
   intent[task]=value;
   field.reason='model';
  }else if(policy?.comparable(task,value,predicted)){
   // The provisional value selects the read. Neither side has yet seen
   // the task's actual current assignment.
   intent[task]=predicted;
   field.reason='compare-after-read';
   field.sourceValue=value;
   const interval=policy?.interval?.(task,text,parts,matches,value,predicted);
   if(interval)field.interval=interval;
  }else if(predicted!=='-'){
   const clock=policy?.independentClock?.(task,text,parts,matches,value,predicted);
   if(clock){
    fallback[task]=value;
    field.reason='supplement';
    field.note=clock.note;
    field.clock={source:clock.clock,converted:clock.converted,model:clock.predicted};
   }else field.reason='mismatch';
  }else if(matches.some(m=>m.strong)||policy?.allGrounded){
   fallback[task]=value;
   field.reason='supplement';
  }else field.reason='weak';
 }
 return {version:edition,raw,intent,exact,fallback,fields,parts};
}

// Human suggestions use the frozen snapshot only. Fallback values never
// enter MCP calls, the automatic command gate or the ledger.
export function draft(guard,before){
 const suggestion=bind(guard.intent,before),extra=bind(guard.fallback,before);
 const details={};
 for(const t of tasks){
  let {reason,spans}=guard.fields[t];
  if(reason==='mismatch')suggestion[t]='-';
  if(reason==='supplement')suggestion[t]=extra[t];
  if(!guard.exact&&(guard.intent[t]!=='-'||guard.fallback[t]!=='-')){
   if(before[t].closed||suggestion[t]==='cancel'&&!before[t].value){
    reason='closed';suggestion[t]='-';
   }else if(suggestion[t]===before[t].value){
    reason='same';suggestion[t]='-';
   }else if(suggestion[t]==='-')reason='no-target';
  }
  details[t]={reason,spans,explanation:(guard.fields[t].reason===reason&&guard.fields[t].note)||reasons[reason]};
 }
 const why=scope(suggestion).length?'Check each proposed change against its source. The lead must select tasks explicitly.':
  'No supported change is suggested. Check the original, then decline or enter a correction.';
 return {suggestion,why,details};
}

export function explain(r){
 return r.guard?draft(r.guard,r.before):advise(r);
}
export function withScopedAdvice(doc){
 const advice={};
 for(const r of doc.runs)if(!r.manual&&r.event.code==='REVIEW')advice[r.event.id]=explain(r);
 return {...doc,advice};
}

// A rules-only ablation for offline comparison. The model must still run and
// agree with the command to authorize any actual automatic release.
export function withoutModel(text,before,edition=version){
 const command=literal(text);
 if(scope(command).length)return command;
 return draft(screen(text,blank(),edition),before).suggestion;
}
