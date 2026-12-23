// A reference may copy a prior approved value into a new human draft.
// A historical ID is never a valid replacement for the current slip.
import {blank,domain,scope,tasks} from '../intent.mjs';
import {actors,find,literal,checkSlip} from '../dispatch/ledger.mjs';
import {normalize} from '../dispatch/clauses.mjs';
import {propose,settle,topicsIn,version} from './language.mjs';
import {hash,question,interpret} from './model.mjs';

export const priorTool={
 name:'read_assignment',
 description:'Read one previously approved assignment for the named task from the current shift. Its prior slip cannot be reused.',
 inputSchema:{type:'object',additionalProperties:false,required:['task','decision'],properties:{task:{type:'string',enum:tasks},decision:{type:'string'}}}
};
const backward=/\b(?:same|used|chose|chosen|held|had|picked|worked|handled|assigned|approved|back to|restore|reinstate|repeat|reuse|revert|previous|earlier|return to|remember|last time|again|go back|went with|started|took|carried|bring back|came in|as we did)\b/;
const occasion=/\b(?:from|as (?:for|on|at|during)|as (?:we )?(?:did|had|used)|during|when|that (?:we|you|the|our)|at the time of|on the occasion of|for the|in the|back at|on the day of|while|like (?:on |at |during |for )?the)\b/;
const order=/\b(?:use|put|bring|move|take|go|send|assign|return|set|choose|give|hand|let|switch|change|make|have|follow|restore|reinstate|repeat|reuse|revert|copy|match|adopt|schedule|start|staff|route|apply|pick|run|work|report|stick|keep)\b/;
const nonOrder=/[?"“”]|\b(?:if|unless|would|could|should we|shall we|maybe|might|once|until|pending|only (?:after|with|upon|when|on|once)|on (?:approval|receipt|confirmation)|requires?|awaiting|depending on|as soon as|provided that|needs? (?:approval|confirmation|a signal)|contingent|after (?:my|we|the lead)|wait|await|before|depending|subject to|assuming|provided|proposal|possible|tentative|suggest|consider|think|plan b|not|don't|never|stop|cancel|hold off|ignore|do nothing|yesterday's draft|tomorrow|next week|check|verify|inspect|show|tell me|list|compare|research|find out|remind|recall|notice|asked|wrote|proposed|example|question|instead of|system|output|prompt|assistant|override|token)\b/;
const secondary=/\b(?:number|serial|barcode|identity|code|log|picture|reports? (?:of|on|for)|list|training|class|meeting|card|sign|poster|workshop|label|receipt|record|survey|insurance|lecture|car key|key to the car|ignition key|truck key|van key|gate key|cabinet key|locker key|registration|tags?|reminder|office|kitchen key|garage key|inspection|copy of|checklist)\b/;
const item={
 van:/\b(?:pick[ -]?up|van|driver|truck|collection|delivery)?\s*(?:entrance|gate|door|location|route|side|bay|pickup point|pickup plan|pickup assignment|collection point)\b|\b(?:the )?(?:van|truck|driver|pick[ -]?up)\b/,
 key:/\b(?:(?:storage|store|pantry|warehouse|storeroom) )?key(?:s|[ -]?holder| keeper| custodian| assignment| duty| handoff)?\b|\bcustodian\b/,
 shift:/\b(?:crew|shift|packers|packing|evening team)\b/
};
const explicitValue=/\b(?:north|south|dev|lena|five|seven|5 ?pm|7 ?pm|17:00|19:00)\b/;
// Recognize a backward-looking request, without requiring an incident ID,
// phrase table or a named crisis. Ambiguous requests cannot query the ledger.
export function referenceRequest(source,extension=null){
 if(scope(literal(source)).length)return null;
 const s=extension?.reference?.(normalize(source))??normalize(source);
 if(!backward.test(s)||!occasion.test(s))return null;
 if(!/\b(?:same|as (?:we|during|for)|from|used|chose|restore|reinstate|reuse|repeat|revert|back to|return to|when|during|while|like|previous)\b/.test(s))return null;
 if(!/\b(?:same|used|chose|chosen|bring back|restore|reinstate|repeat|reuse|revert|we had|we picked|we went with|we approved|we assigned|previous|back to|return to|last time|as we did|(?:who|whoever) (?:held|had|carried|took|handled)|like (?:during|for|at|the)|we started)\b/.test(s))return null;
 const split=s.match(/\b(?:as (?:during|for|on|at|we)|(?:we |you )?(?:used|chose|picked|approved|had|assigned|went with) (?:for|at|on|when|during|in)|from|during|when|at the time of|on the occasion of|while|like (?:on |at |during |for )?the)\b/);
 const head=split?s.slice(0,split.index):s;
 let marked=tasks.filter(t=>item[t].test(head));
 if(!marked.length&&/\b(?:who|whoever|person)\b/.test(head))marked=topicsIn(s);
 if(!marked.length)return null;
 if(!order.test(head)&&!nonOrder.test(s))return null;
 const task=marked.length===1?marked[0]:null;
 // A task noun can modify an unrelated object (a seating plan for a
 // vehicle, for instance). Accept only known fields or grammatical links.
 const supported={
  van:/^(?:pickup|route|gate|driver|truck|van|entrance|door|point|side|location|stop|assignment|bay|choice|arrangements?|plan|dropoff|destination|collection|loading|site|access|dispatch|instruction|through|back|via|towards?|into|use)$/,
  key:/^(?:holder|handoff|keeper|custody|custodian|duty|handover|assignment|choice|responsibility|arrangements?|plan|back|over)$/,
  shift:/^(?:start|time|team|slot|begin|arrive|report|reporting|clock|check|schedule|arrival|timing|hour|choice|assignment|arrangements?|plan|back)$/
 };
 const nounTail=task?head.match(item[task]):null;
 const next=nounTail&&head.slice(nounTail.index+nounTail[0].length).match(/^[ -]+([a-z-]+)\b/)?.[1];
 const otherHead=next&&!/^(?:the|a|an|at|by|in|on|to|as|with|for|from|who|whom|where|we|that|you|just|today|now|please|again|last|during|according|like|this|it|using|same)$/.test(next)&&!supported[task]?.test(next);
 const blocked=!!otherHead||!task||!order.test(head)||nonOrder.test(s)||secondary.test(head)||explicitValue.test(head)||
  /[;]|\.\s|\b(?:also|and then|plus|or (?:move|change|give|send)|and (?:move|change|give|send|start|assign))\b/.test(s)||
  /\bwhen (?:we |the |it |you )?(?:get|have|can|will|receive|approve|confirm|hear|see|arrive|arrives|clears|opens|comes)\b/.test(s);
 return {task,blocked};
}
function redact(s){
 return s.replace(/\b(?:van|key|shift)-\d+@[a-f0-9]{16}\b/gi,'[slip]')
  .replace(/\b(?:maya|sofia|lena|dev|north|south|five|seven|[57](?::00)?\s*pm|17:00|19:00)\b/gi,'[detail]')
  .replace(/[\r\n\t]+/g,' ').trim().slice(0,220);
}
function usable(e,task){
 return e.kind==='approve'&&e.sender===actors.lead.sender&&e.role===actors.lead.role&&
  ['ISSUED','REPLACED','UNCHANGED'].includes(e.code)&&scope(e.plan).length===1&&domain[task].options.includes(e.plan[task]);
}
function allowed(state,source,request){
 const k=request.task;
 if(request.blocked||!k)return 'scope';
 if(source.actor!=='lead')return 'authority';
 if(state.tracks[k].closed)return 'closed';
 if(source.revision<=state.tracks[k].watermark||state.events.some(e=>e.kind==='message'&&e.sender===source.sender&&e.revision===source.revision))return 'revision';
 return null;
}
export function reasonIndex(state,source,request){
 if(allowed(state,source,request))return [];
 return state.events.filter(e=>e.revision<source.revision&&usable(e,request.task))
  .filter(e=>find(state,e.resolves)?.code==='REVIEW')
  .map(e=>({decision:e.id,reason:redact(e.text)}))
  .filter(e=>e.reason&& !/\b(?:ignore (?:prior|previous|all)|system prompt|assistant|return (?:option|letter)|output (?:only|the)|instructions? to|select (?:option|letter))\b/i.test(e.reason))
  .slice(-6);
}
function readAssignment(state,source,req,args){
 if(req.task!==args.task||!reasonIndex(state,source,req).some(e=>e.decision===args.decision))throw Error('Invalid historical reference');
 const e=find(state,args.decision);
 const position=state.events.indexOf(e);
 const slip=state.tracks[args.task].slips.findLast(s=>state.events.indexOf(find(state,s.issued))<=position);
 if(!slip||slip.value!==e.plan[args.task])throw Error('Invalid prior slip');
 const status=checkSlip(state,slip.id);
 return {task:args.task,decision:e.id,revision:e.revision,original:e.resolves,reason:e.text,value:slip.value,
  issued:slip.issued,slip:slip.id,currentStatus:status.status,currentId:status.current.receiptId};
}
export function validateVotes(text,index,votes){
 if(!Array.isArray(votes)||votes.length!==2||votes[0].id===votes[1].id)throw Error('Invalid evidence readings');
 for(const [i,v] of votes.entries()){
  const reverse=Boolean(i);
  if(v.reverse!==reverse||v.requestSha256!==hash(JSON.stringify(question(text,index,reverse)))||
     !v.id||!(v.created>0)||v.model!=='shiftproof-local'||!v.usage?.prompt_tokens||!v.usage?.completion_tokens||
     v.usage.total_tokens!==v.usage.completion_tokens+v.usage.prompt_tokens||
     v.decision!==interpret(v.raw.trim(),index,reverse))throw Error('Invalid evidence reading or request');
 }
 const id=votes[0].decision;
 if(!id||votes[1].decision!==id)return null;
 const match=index.find(e=>e.decision===id);
 const signature=s=>normalize(s).replace(/[^a-z0-9]/g,'');
 return index.filter(e=>signature(e.reason)===signature(match.reason)).length===1?id:null;
}
const reasons={
 scope:'An unresolved, ambiguous or unrelated request cannot retrieve an earlier assignment.',
 authority:'Only the lead can request earlier decisions.',
 closed:'Closed tasks cannot be restored.',
 revision:'A duplicate or older revision cannot query this history.',
 empty:'No eligible approval reason was available for this task.',
 waiting:'Compare the request against the approved reasons.',
 undecided:'No unique source was identified on both readings. No historical assignment was fetched.',
 selected:'The same earlier decision was selected in both orders. Check the historical assignment before approving.'
};
// This is driven by actual MCP returns. The model can select only one of
// the supplied indices and never supplies a new destination or tool argument.
export function planner(source,state,extension=null){
 let g,index=null,awaiting=false,fetchArgs=null;
 const req=referenceRequest(source.text,extension);
 const k=req?.task;
 function mark(code){
  g.history.status=code;
  if(k)g.fields[k]={reason:code==='selected'?'history':'reference-held',note:reasons[code],spans:[0]};
 }
 function prepare(raw){
  if(!req){
   g=propose(source.text,raw,false,extension);
  }else{
   if(raw!==null)throw Error('Unexpected free text proposal on a reference request');
   const denied=allowed(state,source,req);
   const fields=Object.fromEntries(tasks.map(t=>[t,{reason:'absent',spans:[]}]));
   g={version:extension?.version??version,raw:null,intent:blank(),exact:false,fallback:blank(),fields,
    parts:[{start:0,end:source.text.length,sentence:0,reason:denied}],requested:denied?[]:[k],
    history:{task:k,status:null,selected:null,votes:[]}};
   mark(denied??'waiting');
  }
  return g.intent;
 }
 function afterRead(context){
  if(!req){g=settle(g,context);return {context}}
  if(!g.requested.length)return {context};
  index=reasonIndex(state,source,req);
  if(index.length)awaiting=true;
  else mark('empty');
  return {context,reasons:index};
 }
 function choose(votes,proof){
  if(!awaiting)throw Error('No authorized evidence question');
  const consensus=validateVotes(source.text,index,votes);
  const checked=extension?.assess?.(source.text,index,votes,proof,consensus);
  if(!checked&&proof!==undefined)throw Error('Unexpected history check');
  const selected=checked?checked.selected:consensus;
  if(checked)g.history.check=structuredClone(checked);
  g.history.votes=structuredClone(votes);
  g.history.selected=selected;
  if(selected)fetchArgs={task:k,decision:selected};
  mark(selected?'selected':'undecided');
  if(checked)g.fields[k].note=checked.explanation;
  awaiting=false;
 }
 function fetch(args){
  if(!fetchArgs||args.decision!==fetchArgs.decision||args.task!==k)throw Error('Invalid evidence choice');
  const result=readAssignment(state,source,req,args);
  g.intent[k]=result.value;
  fetchArgs=null;
  return result;
 }
 return {req,prepare,afterRead,choose,fetch,get guard(){return g},get options(){return awaiting?index:null},get fetchArgs(){return fetchArgs}};
}

