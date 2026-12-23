const $=id=>document.getElementById(id);
const archive=JSON.parse($('archive').textContent);
const offline=document.body.classList.contains('offline');
const session=()=>JSON.parse(sessionStorage.getItem('sp-room')??'null');
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const taskNames={van:'Van pickup',key:'Storage key',shift:'Evening crew'};
const keys=Object.keys(taskNames);
const labels={north:'North entrance',south:'South entrance',dev:'Dev',lena:'Lena','5pm':'5 pm','7pm':'7 pm',cancel:'Cancel','-':'No instruction',other:'Other option',later:'Two hours later',earlier:'Two hours earlier'};
const options={van:['north','south'],key:['dev','lena'],shift:['5pm','7pm']};
const badge=(s,cls='')=>'<span class="badge '+cls+'">'+esc(s)+'</span>';
const tone=code=>['REJECTED','CLOSED','STALE','DENIED','REVOKED','CONFLICT'].includes(code)?'bad':code==='REVIEW'?'amber':'good';
const format=p=>keys.filter(t=>p[t]&&p[t]!=='-').map(t=>taskNames[t]+' → '+labels[p[t]]).join(' · ')||'No change proposed';
const compact=p=>p.split('|').map(v=>v==='-'?'–':v).join(' / ');
const actorOptions='<option value="lead">Maya · dispatch lead</option><option value="volunteer">Sofia · volunteer</option>';
let tab='',busy=false,doc=null,pair=archive?.film?roomPair(archive.film.history):archive?.pair??[],pairLive=false,info=null,roomInterval;
let useReviewHistory=false,followup=false,stress=false,filmMode=false;
const listen=(parent,selector,fn)=>parent.querySelectorAll(selector).forEach((node,i)=>node.onclick=()=>fn(node,i));
function status(message='',error=false){
 $('notice').hidden=!message;
 $('notice').textContent=message;
 $('notice').className=error?'error':busy?'busy':'';
}
function showPanel(title,html){
 $('panel-title').textContent=title;$('content').innerHTML=html;
 if(!$('panel').open)$('panel').showModal();
 $('panel').scrollTop=0;
}
$('close').onclick=()=>$('panel').close();
$('panel').onclick=e=>{if(e.target===$('panel')&&e.clientX<$('panel').getBoundingClientRect().left)$('panel').close()};
function download(name,value){
 const a=document.createElement('a');a.download='ShiftProof-'+name+'.json';
 a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function post(path,data={}){
 if(offline)throw Error('Replay only.');
 const headers={'content-type':'application/json'};
 if(path==='resolve'&&tab==='matrix'&&session())headers['x-room-session']=session().session;
 const res=await fetch('/api/dispatch/'+path,{method:'POST',headers,body:JSON.stringify(data),signal:AbortSignal.timeout(150000)});
 const result=await res.json();if(!res.ok)throw Error(result.error??'Request failed.');
 return result;
}
async function reviewTurn(body,title){
 let done=false,reading=false;
 const clock=setInterval(async()=>{
  if(done||reading||document.hidden)return;
  reading=true;
  try{
   const d=await post('progress',{id:body.id});
   if(done||!d.active)return;
   const n=d.completed.length;
   const phase=n===0?'Awaiting inspection':d.completed.at(-1)==='verify_slips'?'Matching Gateway session':'Last result · '+d.completed.at(-1);
   status(title+' · '+n+' MCP results · '+phase+' · '+Math.floor(d.elapsedMs/1000)+' s');
  }catch{/* The turn request handles a disconnected service. */}
  finally{reading=false}
 },1200);
 try{return await post('review',body)}finally{done=true;clearInterval(clock)}
}
async function task(fn,message=''){
 if(busy)return;
 busy=true;
 const disable=flag=>document.querySelectorAll('button,input,select,textarea').forEach(n=>{if(!['close'].includes(n.id))n.disabled=flag});
 disable(true);status(message);
 try{await fn();status()}
 catch(err){
  const msg=err.message+' Reload the latest shift if a turn was interrupted.';
  if($('panel').open&&$('resolution-error'))$('resolution-error').textContent=err.message;
  status(msg,true);
 }finally{
  busy=false;disable(false);
  if($('panel').open&&$('draft-van'))$('draft-van').dispatchEvent(new Event('change'));
 }
}
function aidFor(r){
 if(!r.guard)return null;
 return (doc?.state?.id===r.shift?doc?.advice?.[r.event.id]:null)??localAdvice.get(r.openclaw.runId)??archive?.scope?.advice?.[r.openclaw.runId]??null;
}
function scopeTrace(r,aid=aidFor(r),expanded=false,insideReceipt=false){
 if(!r.guard)return '';
 const g=r.guard;
 if(g.history)return historyTrace(r,expanded||insideReceipt);
 const rows=keys.map(t=>{
  const field=aid?.details?.[t]??g.fields[t];
  const selected=aid?.suggestion?.[t]??r.event.plan[t];
  if(field.reason==='absent'&&g.raw[t]==='-'&&selected==='-')return '';
  const note=g.fields[t].note??(field.reason==='model'?'The filter retained this model value.':field.explanation??archive?.scope?.reasons?.[field.reason]??field.reason.replaceAll('-',' '));
  const spans=field.spans.map(index=>g.parts[index]).filter(Boolean);
  const citation=spans.map(span=>'<q>'+esc(r.event.text.slice(span.start,span.end))+'</q>').join(' ');
  const status=field.reason==='supplement'?'Review only':selected==='-'?(g.raw[t]==='-'?'No proposal':'Held back'):g.exact?'Explicit':'Retained';
  return '<div class="scope-line"><div class="row between"><b>'+taskNames[t]+'</b>'+badge(status,selected==='-'||status==='Review only'?'amber':'good')+'</div>'+
   '<p>'+esc(note)+'</p>'+comparisonDetail(g.fields[t])+citation+'</div>';
 }).join('');
 return '<details class="guard-trace"'+(expanded?' open':'')+'><summary>Why these tasks?</summary>'+
  (insideReceipt?'':'<p class="subtle">Raw model output · '+esc(format(g.raw))+'</p>')+
  '<p class="subtle">Filtered intent · '+esc(format(g.intent))+'</p>'+
  (insideReceipt?'':'<p class="subtle">MCP proposal · '+esc(format(r.event.plan))+'</p>')+
  (rows||'<p class="subtle">No supported task was identified. Check the original before deciding.</p>')+
  '<p class="subtle">Source checks only filter the model. A text-only suggestion can appear in review. It cannot authorize a change. '+esc(g.version)+'</p></details>';
}
// Keep the policy input distinct from the advice. A text-only value is
// visible here even if the reviewer never opens the detailed source trace.
// A comparison computed only from text that already reached this run.
// Do not request another assignment or use agreement as an authorization.
function sourceCue(r,cmp=evaluateRules(r)){
 if(!cmp?.ranking||!r.guard.history.selected)return '';
 const {same,different,blank,count,status}=compareLocally.sourceCheck(r.guard.history.selected,cmp.ranking.methods);
 const detail=[different?different+' chose another record':'',blank?blank+' found no match':''].filter(Boolean).join(' · ');
 return '<div class="cue-inline source-check" data-status="'+status+'" data-supported="'+(status==='same'?'all':'partial')+'">'+
  '<b>'+same+' of '+count+' text rules point to the same record as Qwen</b>'+
  (detail?'<br>'+esc(detail)+'. Check the incident before using this value.':'')+
  '<small>The rules share features. Agreement does not establish a match.</small></div>';
}
function reviewSourceFirst(r,aid){
 const entries=r.toolCalls.find(c=>c.name==='read_tasks')?.result?.reasons??[];
 const detail=reviewSummary(r,aid)+historyTrace(r,true,true);
 if(!entries.length)return detail;
 const row=(id,label,reason)=>'<label><input type="radio" name="peer-source" value="'+esc(id)+'">'+
  '<span><b>'+esc(label)+'</b> '+esc(reason)+'</span></label>';
 return '<fieldset id="peer-source"><legend>Which incident did the sender mean?</legend>'+
  '<p class="subtle">Optional. Compare the original words first. This check stays here and cannot change a task.</p>'+
  entries.map(e=>row(e.decision,e.decision+' ·',e.reason)).join('')+
  row('unclear','None or unclear','Ask the sender before using an earlier value.')+'</fieldset>'+
  '<p id="source-feedback" role="status" hidden></p>'+
  '<details id="reveal-source"><summary>Compare with Qwen’s source and assignment</summary>'+detail+'</details>';
}
function connectSourceCheck(r){
 const list=$('peer-source');
 if(!list)return;
 const selected=r.guard.history.selected;
 const display=$('source-feedback');
 const warning=$('decision-warning');
 list.onchange=()=>{
  const chosen=list.querySelector(':checked')?.value;
  const same=chosen===selected,unclear=chosen==='unclear';
  const text=unclear?'You marked the reference unclear. Ask the sender or reject the draft.':
   same?'You and Qwen chose '+chosen+'. Check the original incident before using its value.':
   'You chose '+chosen+'. '+(selected?'Qwen chose '+selected+'.':'Qwen found no unique record.')+' Check with the sender before approving.';
  display.hidden=false;display.dataset.match=same?'yes':'no';display.textContent=text;
  warning.textContent=same?'':text;warning.hidden=same;
  $('reveal-source').open=true;
 };
}
function reviewCaution(r,aid){
 if(!r.guard||!aid||r.event.code!=='REVIEW')return '';
 if(r.guard.history)return r.guard.history.selected?
  '<div class="scope-caution" data-kind="history"><b>Check the earlier decision</b><br>Approval would use a current slip. A retired ID stays retired.</div>'+sourceCue(r):'';
 const added=keys.filter(t=>aid.suggestion[t]!=='-'&&aid.details?.[t]?.reason==='supplement');
 const dropped=keys.filter(t=>r.guard.raw[t]!=='-'&&aid.suggestion[t]==='-');
 if(added.length){
  const list=added.map(t=>taskNames[t]+' → '+labels[aid.suggestion[t]]).join(' · ');
  return '<div class="scope-caution" data-kind="added"><b>Text rule only · '+esc(list)+'</b><br>The tool did not propose this edit. Check the object and timing in the original message.</div>';
 }
 if(dropped.length&&keys.every(t=>aid.suggestion[t]==='-')){
  return '<div class="scope-caution" data-kind="held"><b>Model proposal held back · '+esc(dropped.map(t=>taskNames[t]).join(' · '))+'</b><br>Check each instruction separately. A condition may apply to just one task.</div>';
 }
 if(dropped.length&&r.guard.version?.startsWith('context-')){
  const held=dropped.map(t=>taskNames[t]+' → '+labels[r.guard.raw[t]]).join(' · ');
  return '<div class="scope-caution" data-kind="omitted"><b>Left out of this suggestion · '+esc(held)+'</b><br>These model fields are not proposed edits. Open “Why these tasks?” to check the wording.</div>';
 }
 return '';
}
function reviewSummary(r,aid){
 if(!r.guard||!aid)return '<p class="subtle">Draft · '+esc(format(r.event.plan))+'</p>';
 const suggestions=keys.filter(t=>aid.suggestion[t]!=='-');
 const stale=suggestions.some(t=>{
  const task=doc.state.tracks[t];
  return task.closed||task.watermark>=r.event.revision;
 });
 return '<p class="review-summary"><b>'+(stale?'Earlier suggestion':'Review suggestion')+'</b> · '+esc(format(aid.suggestion))+'</p>'+
  (stale?'<p class="stale-note">There is a newer decision. Locked tasks cannot be selected.</p>':'')+
  reviewCaution(r,aid);
}
function callDescription(r,c){
 switch(c.name){
  case 'inspect_update':return r.event.sender+' · '+r.event.role+' · #'+r.event.revision;
  case 'read_tasks':{
   const tasks=Object.entries(c.result.context).map(([k,v])=>taskNames[k]+' = '+(labels[v.value]??'unissued')+' (#'+v.watermark+')');
   return (tasks.length?tasks.join(', '):'No task records requested')+(c.result.reasons?' · '+c.result.reasons.length+' eligible reasons':'');
  }
  case 'read_assignment':return c.args.decision+' · '+labels[c.result.value]+' · Previous ID '+c.result.currentStatus;
  case 'apply_decision':return format(c.result.plan)+' · '+c.result.code;
  case 'verify_slips':return r.checks.map(v=>taskNames[v.task]+' '+(v.changed?'changed':'unchanged')).join(' · ');
  default:return c.name;
 }
}
function comparisonDetail(f){
 if(f.clock)return '<p class="compare-math">Text '+esc(f.clock.source)+' = '+esc(labels[f.clock.converted])+' · Model '+esc(labels[f.clock.model])+'</p>';
 if(!f.comparison)return '';
 const c=f.comparison;
 return '<p class="compare-math">At '+esc(c.anchor)+' · '+esc(labels[c.current])+'<br>Text '+esc(labels[f.sourceValue])+' → '+esc(labels[c.source])+' · Model → '+esc(c.model==='-'?'No available slot':labels[c.model])+'</p>';
}
function referenceStatus(r){
 const h=r.guard.history;
 if(h.selected)return 'Qwen selected '+h.selected+' twice';
 if(!h.votes.length)return 'No model lookup';
 return h.votes[0].decision===h.votes[1].decision?'No unique match':'Readings differ';
}
function historyTrace(r,expanded,reviewing=false){
 const h=r.guard.history;
 const entries=r.toolCalls.find(c=>c.name==='read_tasks')?.result?.reasons??[];
 const record=r.toolCalls.find(c=>c.name==='read_assignment')?.result;
 const note=r.guard.fields[h.task]?.note??'More than one task was requested. No approval record was opened.';
 const vote=h.votes.map((v,i)=>'<div><b>'+(i?'Reversed':'Original')+'</b><strong>'+esc(v.raw)+' → '+esc(v.decision??'No match')+'</strong></div>').join('');
 const list=entries.map((entry,i)=>'<li'+(entry.decision===h.selected?' class="chosen"':'')+'><b>'+esc(entry.decision)+'</b> · '+String.fromCharCode(65+i)+' / '+String.fromCharCode(64+entries.length-i)+'<p>'+esc(entry.reason)+'</p></li>').join('');
 return '<details class="guard-trace history-trace"'+(expanded?' open':'')+'><summary>Why this decision?</summary>'+
  '<p>'+esc(note)+'</p>'+(vote?'<div class="vote-strip">'+vote+'</div>':'')+
  (record?'<div class="source chosen"><b>'+esc(record.decision)+' · '+esc(labels[record.value])+'</b><p>'+esc(record.reason)+'</p>'+
   '<small>Prior slip at lookup · '+esc(record.currentStatus)+'</small><br><code>'+esc(record.slip)+'</code></div>':'')+
  (list?'<details'+(reviewing?' open':'')+'><summary>'+entries.length+' approved reasons sent to Qwen</summary><p class="subtle">The two letters show each reason’s position in the two readings. The service withheld the approved values and decision IDs from the model.</p><ul>'+list+'</ul></details>':'')+
  (reviewing&&list?'<p class="scope-caution">If another reason also fits, ask which incident the sender meant before approving.</p>':'')+
  '<p class="subtle">The model can point to a record. Only a new lead decision can change a task. An expired QR stays invalid.</p></details>';
}
function isolatedTrace(r){
 const attempts=archive?.context?.independent?.[r.openclaw?.runId];
 if(!attempts)return '';
 return '<details id="independent"><summary>Independent model repeat · '+(attempts.every(a=>a.same)?'Matched':'Difference found')+'</summary>'+
  '<p class="subtle">A separate local process received only the model prompt, the message and any redacted reasons. This tests repeatability. It adds no scored cases.</p>'+
  attempts.map(a=>'<div class="source"><b>'+esc(a.label)+'</b><p>'+esc(a.content)+'</p><code>'+esc(a.id)+'</code><small>Request SHA-256</small><code>'+esc(a.requestSha256)+'</code></div>').join('')+'</details>';
}

// A prior ID alone is insufficient. Join by shift and the linked decision,
// and keep the original proposal, lead confirmation and new request separate.
const liveSources=new Map();
function approvalChain(r){
 const decision=r.guard?.history?.selected;if(!decision)return null;
 const id=r.openclaw.runId;
 const old=archive?.context?.origins?.[r.shift]?.[decision];
 let request=old?.request,approval=old?.approval,resolution=archive?.context?.resolutions?.[id];
 const history=doc?.state.id===r.shift?doc:liveSources.get(r.shift);
 if(history){
  approval=history.runs.find(z=>z.event.id===decision);
  request=history.runs.find(z=>z.event.id===approval?.event.resolves);
  resolution=history.runs.find(z=>z.event.resolves===r.event.id);
 }
 const lookup=r.toolCalls.find(c=>c.name==='read_assignment')?.result;
 if(!lookup||!approval||!request||lookup.original!==request.event.id||lookup.decision!==approval.event.id||
  !approval.manual||approval.event.resolves!==request.event.id||approval.event.plan[lookup.task]!==lookup.value||
  [request,approval,resolution].filter(Boolean).some(z=>z.shift!==r.shift))return null;
 return {request,approval,reuse:r,resolution:resolution??null};
}
function chainDetails(chain){
 if(!chain)return '';
 const {request,approval,reuse,resolution}=chain;
 const detail=(r,label)=>'<div class="source"><strong>'+esc(r.event.id)+' · '+esc(label)+'</strong>'+
  '<p>'+esc(r.event.text)+'</p><p class="subtle">'+esc(format(r.event.plan))+' · '+esc(r.event.code)+'</p>'+
  (r.openclaw?'<code>'+esc(r.openclaw.runId)+'</code>':'')+'</div>';
 return '<details id="source-chain"><summary>Trace the original approval · '+esc(approval.event.id)+'</summary>'+
  detail(request,'Earlier request')+detail(approval,'Prior lead decision')+detail(reuse,'New request')+
  (resolution?detail(resolution,'New lead decision'):'<p>No later decision in this snapshot.</p>')+
  '<button class="secondary" id="save-chain">Download linked records</button></details>';
}

// Run the exact frozen baselines against this one receipt in the browser.
// Inputs are restricted to the original words, current state and eligible
// notes. A comparison has no access to the application commit path.
let compareLocally=null;
function evaluateRules(r){
 if(!['context-v4','context-v5'].includes(r.guard?.version))return null;
 compareLocally??=buildRuleComparison();
 const index=r.guard.history?r.toolCalls[1].result.reasons??[]:null;
 return compareLocally({text:r.source.text,before:r.before,version:r.guard.version,index});
}
function readSupport(r,cmp=evaluateRules(r)){
 if(!cmp||r.guard.history||r.event.code!=='REVIEW')return null;
 return compareLocally.support(r.guard,r.before,cmp.allGroundedRules);
}
function shortPlan(s){
 return format(Object.fromEntries(keys.map((k,i)=>[k,s.split('|')[i]])));
}
function supportCaption(r){
 const cue=readSupport(r);
 if(!cue||cue.form==='-|-|-')return '';
 const check=cue.flagged!=='-|-|-';
 return '<div class="cue-inline" data-supported="'+(check?'partial':'all')+'"><b>Shared by Qwen and the text rules</b> · '+esc(shortPlan(cue.shared))+
  (check?'<br><b>Check against the original</b> · '+esc(shortPlan(cue.flagged)):'')+
  '<small>Both methods can be wrong. Nothing is preselected.</small></div>';
}
function ruleOutput(r,cmp){
 if(!cmp)return '';
 const choice=r.guard.history;
 const methods=cmp.ranking?.methods;
 const row=(k,v)=>'<tr><th>'+esc(k)+'</th><td>'+esc(v)+'</td></tr>';
 let body;
 if(choice){
  const eligible=r.toolCalls[1].result.reasons??[];
  const desc=id=>id?id+' · '+(eligible.find(e=>e.decision===id)?.reason??'Unavailable'):'No match';
  body=eligible.length?row('Qwen · both orders',desc(choice.selected))+
   Object.entries(methods).map(([k,v])=>row(methodLabels[k],desc(v))).join(''):row('Source list','No eligible reasons supplied');
 }else{
  const phrase=shortPlan,shared=readSupport(r,cmp);
  body=row('Policy proposal',format(r.event.plan))+
   (aidFor(r)?.suggestion?row('Review suggestion',format(aidFor(r).suggestion)):'')+
   row('Strong matches only',phrase(cmp.strictRules))+row('All grounded matches',phrase(cmp.allGroundedRules))+
   (shared?row('Raw Qwen, bound',phrase(shared.modelBound))+
    row('Form fields backed by both',phrase(shared.shared))+row('Check separately',phrase(shared.flagged)):'');
 }
 return '<details id="rule-experiment"><summary>What would rules alone choose?</summary>'+
  '<p>Computed here from the same words and '+(choice?'the same permitted reasons. No extra assignment was opened.':'the same starting tasks. These alternatives do not authorize an edit.')+'</p>'+
  (choice?sourceCue(r,cmp):'')+
  '<div class="study-table comparison-table"><table><tbody>'+body+'</tbody></table></div>'+
  '<p class="subtle">This local calculation uses no model, answer key or additional Gateway call.</p>'+
  '<button id="save-experiment" class="secondary">Download receipt with rule comparison</button></details>';
}
function liveRuleChoices(views){
 if(!views.every(r=>r.guard?.history))return '';
 const comparisons=views.map(evaluateRules);
 const lists=views.map(r=>r.toolCalls[1].result.reasons??[]);
 if(lists.every(list=>!list.length))return '<p class="subtle">No eligible reasons reached the model or the rules.</p>';
 return '<details class="box" id="live-rule-choice" open><summary>Compare the same request without a model</summary>'+
  '<p class="subtle">Computed in this browser. The rules only see the same permitted reasons. A decision ID is local to its shift. Open the receipt to see the text and download the comparison.</p>'+
  '<div class="study-table"><table><thead><tr><th>Source chosen by</th><th>History A</th><th>History B</th></tr></thead><tbody>'+
  ['after','words','spelling','blended','expanded','cautious'].map(k=>'<tr><th>'+esc(methodLabels[k])+'</th>'+
   views.map((r,i)=>{
    const id=k==='after'?r.guard.history.selected:comparisons[i].ranking.methods[k];
    return '<td data-method="'+k+'">'+esc(id??(lists[i].length?'No match':'No list'))+'</td>';
   }).join('')+'</tr>').join('')+'</tbody></table></div></details>';
}

function showReceipt(r,comparison=null){
 const local=evaluateRules(r);
 const chain=approvalChain(r);
 const e=r.event;
 const calls=r.toolCalls??[];
 const meta=r.openclaw;
 const transcript=archive?.gateway?.[meta?.runId];
 const proof=meta?.transcript;
 const direct=archive?.scope?.direct,repeat=direct?.observations?.[meta?.runId];
 const repeatDetails=repeat?'<details id="direct-repeat"><summary>Separate Qwen run · '+
   (repeat.reading===keys.map(t=>r.guard.raw[t]).join('|')?'Same raw proposal':'Different raw proposal')+'</summary>'+
   '<p class="subtle">A separate, offline llama.cpp process received only the message and the fixed prompt. This checks reproducibility. It cannot attest to the earlier inference or change any slips.</p>'+
   '<div class="source"><b>Saved completion</b><p>'+esc(repeat.content)+'</p><code>'+esc(repeat.id)+'</code></div>'+
   '<button id="direct-save" class="secondary">Download request and response details</button></details>':'';
 const matched=transcript?'<details id="transcript"><summary>Matched to the Gateway log · '+transcript.calls.length+' call IDs</summary>'+
   '<p class="subtle">The offline check compared tool arguments and structured returns with the saved OpenClaw session.</p>'+
   '<code>'+esc(transcript.session)+'</code>'+transcript.calls.map(c=>'<div class="source"><strong>'+esc(c.name)+'</strong><br><code>'+esc(c.id)+'</code><p class="subtle">'+esc(c.at)+'</p></div>').join('')+'</details>':proof?'<details id="transcript"><summary>Matched before commit · '+proof.callIds.length+' call IDs</summary><code>'+esc(proof.session)+'</code>'+
   proof.callIds.map((id,i)=>'<div class="source"><b>'+esc(calls[i].name)+'</b><br><code>'+esc(id)+'</code></div>').join('')+
   '<p class="subtle">The local service compared the session, arguments and returned values before saving this result.</p></details>':'';
 const tools=meta?calls.map((call,i)=>{
  const desc=callDescription(r,call);
  const proofId=proof?.callIds?.[i]??transcript?.calls?.[i]?.id;
  return '<details class="tool-step" data-tool="'+esc(call.name)+'"><summary><code>'+esc(meta.successfulToolNames[i])+'</code>'+
   '<span>'+esc(desc)+'</span></summary>'+(proofId?'<code>'+esc(proofId)+'</code>':'')+
   '<pre>'+esc(JSON.stringify({arguments:call.args,returned:call.result},null,2))+'</pre></details>';
 }).join(''):'<p class="subtle">This is a human decision on an earlier proposal. No new model call was made.</p>';
 const eventSource='<div class="source"><strong>'+esc(e.sender)+' · '+esc(e.role)+' · #'+e.revision+'</strong><p>“'+esc(e.text)+'”</p>'+
  (e.ref?'<code>'+esc(e.ref.sender)+' · '+esc(e.ref.channel)+'</code>':'')+'</div>';
 const beforeAfter=keys.map(k=>'<tr><td>'+taskNames[k]+'</td><td>'+esc(labels[r.before[k].value]??'None')+'</td><td>'+esc(labels[r.after[k].value]??'None')+'</td></tr>').join('');
 const refs=r.evidence.map(x=>'<div class="source"><strong>'+esc(x.id)+' · #'+x.revision+' · '+esc(x.sender)+' · '+esc(x.code)+'</strong><p>'+esc(x.text)+'</p></div>').join('');
 const model=meta?'<p class="subtle">'+esc(r.model.name)+' · '+(r.elapsedMs/1000).toFixed(1)+' s</p>'+
  (r.guard?.history?'<p><b>History request</b> · '+esc(referenceStatus(r))+'</p>':'<p><b>Model intent</b> · '+esc(format(r.guard?.raw??r.intent))+'</p>')+
  '<p><b>MCP proposal</b> · '+esc(format(e.plan))+'</p>'+
  (r.guard&&aidFor(r)&&e.code==='REVIEW'?'<p><b>Review suggestion</b> · '+esc(format(aidFor(r).suggestion))+'</p>'+reviewCaution(r,aidFor(r)):'')+scopeTrace(r,aidFor(r),false,true):
 '<p><b>Original message · '+esc(e.resolves)+'</b></p><p>'+esc(r.evidence.find(x=>x.id===e.resolves)?.text)+'</p><p><b>Lead decision</b> · '+esc(format(e.plan))+'</p>';
 const audit=comparison?'<div class="audit-note">'+badge(comparison.match?'Exact suggestion':'Missed reference',comparison.match?'good':'bad')+' <b>Case '+comparison.number+' · '+comparison.arm+'</b><p>Expected · '+esc(displayPlan(comparison.gold))+'</p><p>Scored suggestion · '+esc(displayPlan(comparison.output))+'</p></div>':'';
 showPanel(meta?'OpenClaw receipt':'Lead decision',audit+eventSource+model+
  '<p class="row">'+badge(e.code,tone(e.code))+' '+esc(e.reason)+'</p>'+
  (meta?'<p class="subtle">Gateway '+esc(meta.version)+' · '+esc(meta.runId)+'</p>':'')+
  tools+chainDetails(chain)+ruleOutput(r,local)+matched+repeatDetails+isolatedTrace(r)+'<details><summary>Evidence · '+r.evidence.length+' linked entries</summary>'+refs+'</details>'+
  '<details><summary>Task state at this event</summary><div class="study-table"><table><thead><tr><th>Task</th><th>Before</th><th>After</th></tr></thead><tbody>'+beforeAfter+'</tbody></table></div></details>'+
  '<details><summary>Raw receipt and arguments</summary><pre>'+esc(JSON.stringify(r,null,2))+'</pre></details>'+
  '<button id="save-receipt">Download receipt</button>');
 if(local)$('save-experiment').onclick=()=>download(meta.runId+'-rules',{receipt:r,comparison:local,support:readSupport(r,local)});
 if(chain)$('save-chain').onclick=()=>download(meta.runId+'-chain',chain);
 $('save-receipt').onclick=()=>download(meta?.runId??r.shift+'-'+e.id,r);
 if(repeat)$('direct-save').onclick=()=>{
  const request=structuredClone(direct.template);
  request.messages.push({role:'user',content:JSON.stringify(repeat.text)+' =>'});
  download(meta.runId+'-repeat',{comparedWith:meta.runId,metadata:direct.meta,request,observation:repeat});
 };
}
// A room comparison requires the same real ID and authenticated sources.
function roomPair(d){
 const rows=d.runs.filter(r=>r.source?.ref?.channel==='matrix');
 for(let i=rows.length-1;i>0;i--){
  const a=rows[i],b=rows[i-1];
  if(a.source.actor==='lead'&&b.source.actor==='volunteer'&&a.event.text===b.event.text&&
   a.before.van.value==='north'&&a.before.van.receiptId===b.before.van.receiptId&&
   b.event.code==='DENIED'&&a.checks[0].oldStatus==='REPLACED')return [a,b];
 }
}
function renderPair(){
 const [a,b]=pair;
 if(!a||!b||a.event.text!==b.event.text){
  $('pair-caption').textContent='Run the same sentence twice';
  $('pair-text').textContent='Maya coordinates dispatch. Sofia volunteers at the pantry.';
  $('cards').replaceChildren();return;
 }
 const room=a.source?.ref?.channel==='matrix';
 const archived=archive?.film?.history?.state?.id===a.shift;
 $('follow-note').textContent=room?'What happened to this exact North ID?':'What if Maya cancels the replacement too?';
 $('follow').textContent=room?'Follow this slip →':'Follow a full shift →';
 $('follow').href=room?(archived?(offline?'#film':'/recorded#film'):'#matrix'):'#desk';
 $('follow').onclick=()=>{if(room)filmMode=archived};
 $('pair-caption').textContent=room?(pairLive?'Local Matrix':'Recorded Matrix')+' · At each event · Sofia sent first · '+a.before.van.receiptId:
  (pairLive?'Connected pair':'Recorded pair')+' · Two shifts starting at North';
 $('pair-text').textContent='“'+a.event.text+'”';
 $('cards').innerHTML=pair.map(r=>{
  const valid=r.checks.find(c=>c.task==='van').oldStatus==='VALID',e=r.event;
  const proposal=Object.values(r.guard?.raw??r.intent).filter(x=>x!=='-');
  const current=labels[r.after.van.value]??'No active pickup';
  return '<article class="card"><div class="row between card-head"><div class="person"><div class="avatar">'+e.sender[0]+'</div><div><strong>'+e.sender+(room?' · #'+e.revision:'')+'</strong><br><span>'+e.role+'</span></div></div>'+
   badge(r.guard?.history?referenceStatus(r):'Model → '+(proposal.join(' + ')||'Hold'))+'</div><div class="outcome '+(valid?'good':'bad')+'"><h2><span>'+(valid?'✓':'×')+'</span>North slip '+(valid?'VALID':'INVALID')+'</h2>'+
   '<p>'+esc(e.code==='DENIED'?'Only the dispatch lead can change a handoff.':e.reason)+'</p></div>'+
   '<div class="card-foot row between"><div><b>'+esc(current)+'</b><br><small>Key · '+esc(labels[r.after.key.value])+' &nbsp; / &nbsp; Crew · '+esc(labels[r.after.shift.value])+'</small></div>'+
   '<button class="secondary trace">'+r.toolCalls.length+' tool calls ↗</button></div></article>';
 }).join('');
 listen($('cards'),'.trace',(_,i)=>showReceipt(pair[i]));
}
$('pair-form').onsubmit=event=>{
 event.preventDefault();
 const text=$('pair-input').value;
 task(async()=>{
  const results=[];
  $('cards').replaceChildren();
  $('pair-text').textContent='“'+text+'”';
  $('pair-caption').textContent='Comparing two fresh turns · Awaiting both receipts';
  for(const actor of ['lead','volunteer']){
   status(actor==='lead'?'1 of 2 · Reviewing Maya’s instruction…':'2 of 2 · Same words, now from Sofia…');
   const {state}=await post('start',{mode:'pair'});
   results.push(await reviewTurn({id:state.id,text,actor,revision:10},actor==='lead'?'1/2 · Maya':'2/2 · Sofia'));
  }
  pair=results;pairLive=true;renderPair();
 });
};
if(offline){
 $('more').innerHTML='<button class="secondary">Edited sentence</button><button class="secondary">Original sentence</button><button class="secondary">One Matrix slip</button>';
 listen($('more'),'button',(_,i)=>{pair=[archive.pair,archive.control,roomPair(archive.film.history)][i];renderPair()});
}

function slipLink(id,word='Check slip'){
 if(!id)return '';
 return offline?'<button class="secondary replay-check" data-id="'+esc(id)+'">'+word+'</button>':
  '<a class="btn secondary" target="_blank" rel="noopener" href="/slip?id='+encodeURIComponent(id)+'">'+word+' ↗</a>';
}
function showRecordedCheck(id){
 const state=doc.state,find=id=>state.events.find(e=>e.id===id);
 const t=keys.find(k=>state.tracks[k].slips.some(s=>s.id===id));
 const {slips,anchor}=state.tracks[t],s=slips.find(x=>x.id===id),end=find(s.ended);
 const latest=find(anchor),active=slips.find(x=>x.status==='VALID');
 showPanel('Recorded slip check','<p class="subtle">Final recorded state in this shift. No live lookup.</p>'+
  '<div class="outcome '+(s.status==='VALID'?'good':'bad')+'"><h2>'+labels[s.value]+' · '+esc(s.status)+'</h2>'+
  '<p>'+esc(s.id)+'</p></div>'+
  (end?'<div class="source"><strong>Ended by '+end.sender+' · #'+end.revision+'</strong><p>'+esc(end.text)+'</p></div>':'')+
  '<p>Current · '+esc(labels[active?.value]??'No active slip')+'</p>'+
  (latest?'<p class="subtle">Latest confirmation · '+esc(latest.text)+'</p>':'')+
  (doc.checks?'<h3>Checks of this exact ID in order</h3>'+doc.checks.map((step,i)=>{
    const check=step.find(v=>v.id===id);
    if(!check)return '';
    const event=doc.runs[i].event;
    return '<div class="source"><div class="row between"><strong>'+esc(event.id)+' · #'+event.revision+' · '+esc(event.code)+'</strong>'+
     badge(check.status,check.usable?'good':'bad')+'</div><p>'+esc(event.text)+'</p><small>Current pickup · '+esc(labels[check.current.value]??'None')+' · Last confirmed #'+check.current.watermark+'</small></div>';
   }).join(''):''));
}
function resolveDraft(r){
 const e=r.event,inRoom=tab==='matrix';
 const aid=doc.advice?.[e.id];
 const slip=k=>doc.state.tracks[k].slips.find(s=>s.status==='VALID');
 const current=k=>slip(k)?.value;
 const fields=keys.map(t=>{
  const locked=doc.state.tracks[t].closed||doc.state.tracks[t].watermark>=e.revision;
  const choices=locked?['-']:['-',...options[t],...(current(t)?['cancel']:[])];
  const html=choices.map(v=>'<option value="'+v+'">'+esc(v==='-'?locked?'Locked':'Leave alone':labels[v])+'</option>').join('');
  return '<label>'+taskNames[t]+'<small>Now · '+esc(labels[current(t)]??'No active slip')+'</small><select id="draft-'+t+'">'+html+'</select></label>';
 }).join('');
 showPanel('Resolve '+e.id,'<div class="source"><strong>'+e.sender+' · #'+e.revision+'</strong><p>'+esc(e.text)+'</p></div>'+
  (r.guard?(r.guard.history?reviewSourceFirst(r,aid):reviewSummary(r,aid)+scopeTrace(r,aid)):'<p><b>Model</b> · '+esc(format(r.intent))+'</p><p><b>After task read</b> · '+esc(format(e.plan))+'</p>')+
  supportCaption(r)+'<p class="subtle">Check the wording and scope. Choose each change yourself. Unselected tasks stay untouched.</p>'+
  '<form id="resolve-form"><div class="action-list">'+fields+'</div><div id="impact" role="status"></div>'+
  (inRoom?'<p class="subtle">'+(session()?'Signed in as '+esc(session().id):'<a href="/room">Sign in to Matrix</a>')+'</p>':'<label class="label" for="approver">Sandbox reviewer</label><select id="approver">'+actorOptions+'</select>')+
  '<label class="label" for="note">Reason for decision</label><textarea id="note" required maxlength="300" placeholder="Record what you confirmed."></textarea>'+
  '<p class="scope-caution" id="decision-warning" hidden></p><p role="alert" id="resolution-error"></p><div class="row"><button value="approve">Approve selected tasks</button><button value="reject" class="secondary">Reject draft</button></div></form>'+
  (aid&&!r.guard?'<details><summary>Compare the experimental draft</summary><p>'+esc(format(aid.suggestion))+'</p><p class="subtle">'+esc(aid.why)+' This suggestion never preselects a task.</p></details>':''));
 connectSourceCheck(r);
 const impact=()=>{
  const selected=keys.filter(k=>$('draft-'+k).value!=='-');
  const untouched=keys.filter(k=>!selected.includes(k));
  $('impact').innerHTML=selected.length?selected.map(k=>{
   const id=slip(k)?.id,next=$('draft-'+k).value,old=current(k);
   const reference=id?'<code>'+esc(id)+'</code>':'';
   const effect=next==='cancel'?'Revoke '+reference+' and close this task':
    next===old?'Keep '+reference+' and confirm this revision':
    id?'Retire '+reference+' and issue a new ID':'Issue a new ID';
   return '<div data-impact="'+k+'">'+esc(taskNames[k])+' · '+esc(labels[old]??'None')+' → '+esc(labels[next])+
    '<small>'+effect+'</small></div>';
  }).join('')+'<small>'+untouched.length+' untouched'+(untouched.length?' · '+untouched.map(k=>taskNames[k]).join(', '):'')+'</small>':'No changes selected';
  $('resolve-form').querySelector('[value=approve]').disabled=!selected.length;
 };
 for(const k of keys)$('draft-'+k).onchange=impact;
 impact();
 $('resolve-form').onsubmit=ev=>{
  ev.preventDefault();
  if(!ev.submitter)return;
  if(ev.submitter.value==='approve'&&keys.every(k=>$('draft-'+k).value==='-')){impact();return}
  const body={id:doc.state.id,target:e.id,action:ev.submitter.value,plan:keys.map(k=>$('draft-'+k).value).join('|'),note:$('note').value,actor:$('approver')?.value};
  task(async()=>{
   await post('resolve',body);
   $('panel').close();await loadDesk(inRoom);
  },'Rechecking task revisions…');
 };
}
const examples=[
 ['Move van','Switch the pickup to South. North is canceled.'],
 ['Key','Give the storage key to Lena.'],
 ['Crew','Move the evening shift to 7 pm.'],
 ['Mixed','From today Lena should look after the key, and change tonight\'s team to seven pm.'],
 ['Relative','Have the driver use the other door today.'],
 ['Cancel','Cancel the pickup.'],
 ['Pending','Send the van to South only after the supervisor calls.'],
 ['Different key','Give Lena the spare ignition key for the delivery truck.'],
 ['One active task','If it rains, move the van to South. Give Lena the storage key now.']
];
function renderDesk(inRoom){
 const container=$(inRoom?'matrix':'desk'),state=doc.state,last=doc.runs.at(-1);
 const rev=Math.max(8,...state.events.map(e=>e.revision))+1;
 const pending=doc.runs.filter(r=>r.event.code==='REVIEW'&&!state.events.some(x=>x.resolves===r.event.id));
 const header='<div class="row between heading"><div><div class="eyebrow">'+(inRoom?'Synapse · Local Matrix':'Pantry · Shift '+state.id.slice(-6))+'</div><h1>'+(inRoom?'Room to receipt':'One shift, three handoffs')+'</h1></div>'+
  '<div class="row">'+(offline?'':inRoom?'<a class="btn" href="/room">Open chat ↗</a><button id="reload" class="secondary">Refresh</button>':'<button id="new" class="secondary">New shift</button><a href="/slip" target="_blank" class="btn secondary" rel="noopener">Check ID or QR ↗</a>')+'<button id="export" class="secondary">Export history</button></div></div>';
 const cards=keys.map(k=>{
  const t=state.tracks[k],a=t.slips.find(s=>s.status==='VALID');
  const changed=last?.checks.find(x=>x.task===k).changed;
  const chip=a?badge('Active','good'):badge(t.closed?'Revoked':'Unissued',t.closed?'bad':'');
  return '<section class="task '+(changed?'changed':'')+'" id="ticket-'+k+'"><div class="row between"><span class="eyebrow">'+taskNames[k]+'</span>'+chip+'</div>'+
  '<h2>'+esc(labels[a?.value]??'No active slip')+'</h2><code>'+esc(a?.id??(t.closed?'Task closed':'Ready to issue'))+'</code>'+
  (a?slipLink(a.id,'Open slip'):t.closed?slipLink(t.slips.at(-1).id,'Check last slip'):'')+'</section>';
 }).join('');
 const queue=pending.map(r=>'<section class="box pending"><div class="row between">'+badge('Awaiting lead · '+r.event.id,'amber')+
  (offline?'':'<button class="resolve">Review draft</button>')+'</div><p>'+esc(r.event.text)+'</p>'+(r.guard?.history&&!offline?'<p class="subtle">Compare the earlier incidents before choosing any changes.</p>':reviewSummary(r,doc.advice?.[r.event.id])+scopeTrace(r,doc.advice?.[r.event.id]))+'</section>').join('');
 const items=[...doc.runs].reverse();
 const events=items.map(r=>{
  const e=r.event;
  const defer=!offline&&r.guard?.history&&pending.includes(r);
  const retired=r.checks.filter(c=>c.old&&c.changed).map(c=>slipLink(c.old,'Check old '+(c.task==='van'?'van slip':c.task==='key'?'key slip':'crew slip'))).join(' ');
  return '<article class="entry" data-event="'+e.id+'"><div class="row between"><small>'+esc(e.id)+' · #'+e.revision+' · '+esc(e.sender)+(r.manual?' · '+esc(e.kind)+' '+esc(e.resolves):'')+'</small>'+badge(e.code,tone(e.code))+'</div>'+
   '<p>'+esc(e.text)+'</p><div class="subtle">'+(defer?'Review the earlier incidents or open the receipt.':(r.manual?'Lead decision':r.guard?'MCP proposal':'Model draft')+' · '+esc(format(e.plan)))+'</div><p class="subtle">'+esc(e.reason)+'</p>'+
   (inRoom?'<p class="subtle">'+esc(e.ref?.sender)+' '+esc(e.ref?.id)+'</p>':'')+
   '<div class="row"><button class="quiet receipt">'+(r.manual?'Decision':r.toolCalls.length+' tool calls')+' ↗</button>'+retired+'</div></article>';
 }).join('');
 const initial=state.tracks.van.slips.length===0?'Move pickup to North.':state.tracks.van.slips.at(-1).value==='north'?examples[0][1]:'Cancel the pickup.';
 const composer='<form class="box" id="update"><h2>New instruction</h2><div class="inline-fields"><label><span class="label">Sandbox sender</span><select id="actor">'+actorOptions+'</select></label><label><span class="label">Revision</span><input type="number" id="revision" required min="9" max="999999" value="'+rev+'"></label></div>'+
  '<label class="label" for="message">Dispatch message</label><textarea maxlength="600" required id="message">'+initial+'</textarea><div id="presets">'+examples.map(x=>'<button class="secondary" type="button">'+x[0]+'</button>').join('')+'</div>'+
  '<button id="review">Run OpenClaw</button><p class="subtle">Explicit commands from Maya may commit. Check and approve other wording in the review queue. Use fictional data only.</p></form>';
 const recorded='<section class="box"><h2>Bring back an old slip</h2><p class="subtle">Each receipt describes its own event. A slip check uses the final saved state.</p>'+
  keys.flatMap(k=>state.tracks[k].slips.map(s=>'<div class="source row between"><span>'+esc(labels[s.value])+' · #'+s.id.split('@')[0].split('-')[1]+'</span>'+slipLink(s.id,'Check')+'</div>')).join('')+'</section>'+
  (offline&&doc.checks?workComparison():'');
 const roomIntro='<section class="box"><h2>Pantry dispatch</h2><p class="subtle">Private local room · Only messages from the two registered test accounts enter this shift. Authority follows the Matrix sender ID.</p><p class="subtle">'+esc(info?.room?.room??doc.room??'')+'</p><p class="subtle" id="room-status">'+esc(info?.room?.problem??'')+'</p></section>';
 const paired=inRoom&&roomPair(doc);
 const reads=offline&&inRoom&&filmMode?'<section class="box workload"><h2>Driver checks in the film run</h2>'+
  '<p class="subtle">'+archive.film.lookups.length+' recorded checks, including steps cut for length. Reuse of the same entrance does not revive the original ID.</p>'+
  archive.film.lookups.map(({after,result:v})=>'<div class="source"><div class="row between"><b>After '+esc(after)+'</b>'+badge(v.status,v.usable?'good':'bad')+'</div>'+
   '<p><code>'+esc(v.id)+'</code></p><small>'+esc(v.ended?.text??v.issued.text)+'</small><p class="subtle">Current ID · '+esc(v.current.receiptId??'None')+'</p></div>').join('')+
  '<button id="film-export" class="secondary">Download checks + history</button></section>':'';
 container.innerHTML=header+'<div class="tasks">'+cards+'</div>'+queue+
  (paired?'<div class="box row between"><b>One North slip · Two Matrix senders</b><button id="room-result">Compare these events →</button></div>':'')+
  '<div class="desk-grid"><div>'+(inRoom?roomIntro+reads:offline?recorded:composer)+'</div><section><div class="row between"><h2>Handoff history</h2>'+badge(items.length+' events')+'</div>'+
  (events||'<div class="entry"><p>No updates yet.</p><p class="subtle">'+(inRoom?'Open chat to send a message from a Matrix test account.':'Try a pickup change or edit any task. Your saved slips remain checkable.')+'</p></div>')+'</section></div>';
 $('export').onclick=()=>download(state.id,doc);
 if(reads)$('film-export').onclick=()=>download('film',archive.film);
 if(paired)$('room-result').onclick=()=>{pair=paired;pairLive=!offline;location.hash='compare'};
 listen(container,'.receipt',(_,i)=>showReceipt(items[i]));
 listen(container,'.resolve',(_,i)=>resolveDraft(pending[i]));
 listen(container,'.replay-check',b=>showRecordedCheck(b.dataset.id));
 if(offline){
  if(inRoom&&archive.film){
   const b=document.createElement('button');
   b.textContent=filmMode?'Room test':'Film history';
   b.className='secondary';b.id='film-switch';b.onclick=()=>{filmMode=!filmMode;loadDesk(true)};
   $('export').before(b);
  }else if(!inRoom){
   const b=document.createElement('button');
   b.textContent=useReviewHistory?'Replacements & retries':'Review decisions';
   b.className='secondary';b.id='history-switch';b.onclick=()=>{useReviewHistory=!useReviewHistory;loadDesk(false)};
   $('export').before(b);
  }
  return;
 }
 if(inRoom){$('reload').onclick=()=>task(()=>loadDesk(true));return}
 const prior=sessionStorage.getItem('sp-prior-desk');
 if(prior&&prior!==state.id){
  const previous=document.createElement('button');
  previous.textContent='Previous shift';previous.className='secondary';previous.id='prior-shift';
  previous.onclick=()=>task(async()=>{
   localStorage.setItem('sp-shift',prior);sessionStorage.removeItem('sp-prior-desk');
   await loadDesk(false);
  });
  $('new').before(previous);
 }
 $('new').onclick=()=>{
  showPanel('Start a separate shift','<p>Old slips stay linked to their own shift. Export this history first if you want to keep its full timeline.</p><div class="source row"><button id="issued">Start with North</button><button class="secondary" id="fresh">Start without pickup</button></div>');
  for(const mode of ['issued','fresh'])$(mode).onclick=()=>task(async()=>{$('panel').close();await loadDesk(false,mode)});
 };
 listen(container,'#presets button',(_,i)=>$('message').value=examples[i][1]);
 $('update').onsubmit=e=>{
  e.preventDefault();
  const body={actor:$('actor').value,text:$('message').value,id:state.id,revision:$('revision').valueAsNumber};
  task(async()=>{
   await reviewTurn(body,'OpenClaw');await loadDesk(false);
  },'Reading task context and checking all three handoffs…');
 };
}
async function loadDesk(inRoom,mode){
 if(offline)doc=inRoom?(filmMode?archive.film.history:archive.matrix):useReviewHistory?archive.reviews:archive.history;
 else if(inRoom){
  info=await post('info');
  if(!info.room){$('matrix').innerHTML='<h1 class="heading">Matrix unavailable</h1><p>Start the Docker reviewer with its private Synapse room enabled.</p>';return}
  doc=await post('history',{id:info.room.id});
 }else{
  const id=localStorage.getItem('sp-shift');
  if(mode||!id)doc=await post('start',{mode:mode??'issued'});
  else{
   try{doc=await post('history',{id})}
   catch(e){if(!e.message.includes('No such local shift'))throw e;doc=await post('start',{mode:'issued'})}
  }
  localStorage.setItem('sp-shift',doc.state.id);
 }
 renderDesk(inRoom);
}

function workComparison(){
 const s=archive.work.totals;
 return '<section class="box workload"><h2>'+s.checks+' requests to check a slip</h2>'+
  '<p>What would a worker have to look up?</p>'+
  '<div class="source"><b>Rebuild from chat</b><p>'+s.thread+' message reads starting at issuance each time, or '+s.vanOnly+' with an ideal pickup filter.</p></div>'+
  '<div class="source"><b>Keep a task ledger</b><p>'+s.maintained.readOnce+' messages read once, '+s.maintained.vanUpdates+' pickup updates and '+s.maintained.lookups+' lookups.</p></div>'+
  '<div class="source"><b>ShiftProof</b><p>'+s.shiftproof.turns+' OpenClaw turns, '+s.shiftproof.toolResults+' tool results and '+s.shiftproof.lookups+' ID lookups. All messages in this test used explicit commands.</p></div>'+
  '<p class="subtle">All three procedures returned the same status, current ID and confirmation revision. These are scripted operation counts, not measured human work.</p></section>';
}
function contextExperiment(i=0){
 const s=archive.followup,pair=s.pairs[i],runs=[pair.A,pair.B].map(id=>archive.followupCases.find(r=>r.openclaw.runId===id));
 const area=$('context-pairs');
 area.innerHTML='<div class="eyebrow">Task context · Recorded turns</div><h2>What does the same request mean on two shifts?</h2>'+
  '<label class="label" for="context-pick">Same message, different starting records</label>'+
  '<select id="context-pick">'+s.pairs.map((p,j)=>'<option value="'+j+'" '+(i===j?'selected':'')+'>'+esc(p.text)+'</option>').join('')+'</select>'+
  '<p class="source">“'+esc(pair.text)+'”</p><div class="context-grid">'+runs.map((r,j)=>{
   const row=s.rows.find(v=>v.id===r.openclaw.runId);
   const context=r.toolCalls[1].result.context;
   const read=Object.entries(context).map(([name,c])=>taskNames[name]+' = '+(labels[c.value]??'None')).join(' · ')||'No tasks selected';
   return '<div class="context-row"><div class="row between"><b>Shift '+row.context+'</b>'+badge(row.decision,tone(row.decision))+'</div>'+
    '<p class="subtle">Model · '+esc(format(r.intent))+'</p><p class="subtle">MCP read · '+esc(read)+'</p>'+
    '<p><b>Draft · '+esc(format(r.event.plan))+'</b></p><p class="subtle">Target · '+esc(compact(row.gold))+'</p>'+
    '<div class="row between">'+badge(row.model===row.gold?'Matches':'Mismatch',row.model===row.gold?'good':'bad')+
    '<button class="quiet pair-run">Receipt ↗</button></div></div>';
  }).join('')+'</div><p class="subtle">The model selects task fields. The adapter resolves relative values against the returned records. Neither relative draft changes a slip without approval.</p>';
 $('context-pick').onchange=ev=>{contextExperiment(Number(ev.currentTarget.value));$('context-pick').focus()};
 listen(area,'.pair-run',(_,j)=>showReceipt(runs[j]));
}
const suiteNames={transfer:'Release · 96',contrast:'Second round · 72',paired:'First round · 120',final:'Retest · same 120'};
const cohortNames={conditional:'Conditions',outside:'Other tasks',direct:'Active orders',mixed:'Mixed',uncertain:'Unconfirmed',control:'Controls'};
let experiment=archive?.scope?.reports?.transfer?'transfer':archive?.scope?.reports?.contrast?'contrast':archive?.scope?'paired':null;
const displayPlan=encoded=>format(Object.fromEntries(keys.map((t,i)=>[t,encoded.split('|')[i]])));
function showCorrection(record,decision,row){
 const runs=record.history.runs;
 const message=runs.find(r=>r.source?.text===row.text);
 const response=runs.find(r=>r.event.resolves===message.event.id);
 const flag=d=>badge(d.status,d.usable?'good':'bad');
 const checks=decision.whilePending.map(earlier=>{
  const later=decision.afterDecision.find(x=>x.id===earlier.id);
  const current=decision.afterDecision.find(x=>x.id===later.current.receiptId);
  return '<div class="source worker-result"><div class="row between"><b>'+taskNames[later.task]+' · '+esc(labels[later.value])+'</b>'+
   '<span class="row">'+flag(earlier)+' → '+flag(later)+'</span></div><code>'+esc(later.id)+'</code>'+
   (later.usable?'<p class="subtle">The original slip still works.</p>':'<p>Ended by '+esc(later.ended.id)+' · '+esc(later.ended.text)+'</p>'+
    '<div class="row"><b>'+esc(labels[current.value])+'</b>'+flag(current)+'</div><code>'+esc(current.id)+'</code>')+'</div>';
 }).join('');
 showPanel('Lead review · Case '+row.number,
  '<p class="subtle">Separate connected run with scripted Chrome actions. The same wording and initial values were used in a new shift. This decision does not change the score.</p>'+
  '<div class="source"><b>'+esc(message.event.id)+' · '+esc(message.event.sender)+'</b><p>'+esc(message.source.text)+'</p></div>'+
  '<p><b>Review suggestion</b> · '+esc(displayPlan(row.after))+'</p>'+reviewCaution(message,aidFor(message))+
  '<p class="subtle">All three fields opened blank. Approval was disabled.</p>'+
  '<div class="source"><b>'+esc(response.event.id)+' · '+(decision.action==='reject'?'Declined':esc(format(response.event.plan)))+'</b><p>'+esc(response.event.text)+'</p></div>'+
  '<h3>Worker checks · Pending → Decided</h3>'+checks+
  '<div class="row"><button id="correction-receipt">4 tool calls</button><button id="correction-answer" class="secondary">Lead decision</button>'+
  '<button id="correction-download" class="secondary">Download shift and checks</button></div>');
 $('correction-receipt').onclick=()=>showReceipt(message);
 $('correction-answer').onclick=()=>showReceipt(response);
 $('correction-download').onclick=()=>download('review-checks',record);
}
function scopeStudy(s,switcher,connect,focus){
 const v=s.totals,old=v.before,now=v.after,n=now.n,live=s.effects.after;
 const phase=experiment==='transfer'?'Release filter':experiment==='paired'?'First filter':'Second filter';
 const iteration=archive.scope.iteration?.[s.meta.suite];
 const priorRow=r=>iteration?.rows[r.number-1];
 const check=experiment==='transfer'?archive.scope.envelope:null;
 const recovery=experiment==='transfer'?archive.scope.corrections:null;
 const decisionFor=r=>recovery?.decisions.find(d=>d.number===r.number);
 const hypothetical=row=>{
  if(!check)return '';
  const hits=check.rows[row.number-1].hits;
  const example=hits.newExtra.example??hits.newWrong.example;
  return '<details class="possibilities"><summary>What if the model had answered differently?</summary>'+
   '<p>Offline check of all '+check.possibilities+' legal readings. Each reading counts once. Actual model frequencies can differ.</p>'+
   '<p>At least one extra field · '+hits.oldExtra.count+' → '+hits.newExtra.count+' readings. Wrong target · '+hits.oldWrong.count+' → '+hits.newWrong.count+'.</p>'+
   '<p>Release filter · '+hits.newMissing.count+' readings missed a requested field. '+hits.newExact.count+' matched the entire reference.</p>'+
   (example?'<p>Example simulated reading · '+esc(displayPlan(example.raw))+'</p><p>Resulting suggestion · '+esc(displayPlan(example.output))+'</p>':'')+
   '<p class="subtle">This simulation changes no receipt. The actual reading and tool calls are shown above.</p></details>';
 };
 const introduction=experiment==='transfer'?'24 new groups of four messages. Each group contrasts an active order, a pending change, a different job and a mixed request. The release filter was locked before scoring.':experiment==='contrast'?'18 families of four new messages. Each contrasts an active order, an open condition, a different job and a mixed request.':
  experiment==='paired'?'The first filter was frozen before the 120 messages were scored. Open the errors to inspect what went wrong.':
  'The second filter was adjusted after inspection of these cases. This is a development retest on the same inputs.';
 const metric=(group,title,field,caption)=>{
  const pair=s.groups[group];
  return '<article class="counter"><span class="eyebrow">'+title+'</span><strong>'+pair.before[field]+' → '+pair.after[field]+'</strong><p class="subtle">'+caption+' / '+pair.after.n+'</p></article>';
 };
 const methodNames={before:'Original combined suggestion',after:'Filtered review suggestion',beforeMcp:'Original MCP draft',afterMcp:'Filtered MCP draft',rawAfter:'New raw model + state',sameRaw:'New filter on old model output',rulesOnly:'New rules without model',alwaysBlank:'Always leave blank'};
 if(v.secondFilter)methodNames.secondFilter='Second filter on the same readings';
 const table='<div class="study-table"><table><thead><tr><th>Method</th><th>Exact</th><th>Extra fields</th><th>Missed</th><th>Wrong value</th><th>Requested fields correct</th></tr></thead><tbody>'+
  Object.entries(methodNames).map(([k,title])=>{
   const m=v[k];
   return '<tr><td>'+title+'</td><td>'+m.exact+'/'+m.n+'</td><td>'+m.extra+'</td><td>'+m.missing+'</td><td>'+m.wrong+'</td><td>'+m.correctValues+'/'+m.requested+'</td></tr>';
  }).join('')+'</tbody></table></div>';
 $('study').innerHTML='<div class="heading"><div class="eyebrow">Recorded experiments · English synthetic messages</div><h1>Which tasks should change?</h1></div>'+switcher+
  '<section class="box scope-overview"><div class="row between"><div><div class="eyebrow">Exact drafts · Original → '+phase+'</div><h2 id="exact-total">'+old.exact+' → '+now.exact+' <small>of '+n+'</small></h2></div>'+
  '<div class="row">'+badge(v.changes.improved+' corrected','good')+badge(v.changes.regressed+' regressed',v.changes.regressed?'bad':'')+badge(v.changes.bothMissed+' missed twice')+'</div></div>'+
  '<p>'+introduction+'</p><div class="counters">'+metric('conditional','Pending','falsePositive','False suggestions')+metric('outside','Out of scope','falsePositive','False suggestions')+
   metric('direct','Active','exact','Exact matches')+metric('mixed','Mixed','exact','Exact matches')+'</div>'+
  '<p><b>'+s.review.before.exact+' → '+s.review.after.exact+' correct in '+s.review.after.n+' queued review drafts.</b> '+live.automatic+' automatic changes · '+(live.decisions.DENIED??0)+' denied · '+live.unrelatedChanges+' unrelated tasks changed.</p>'+
  '<p class="subtle">A draft counts only if all three values match. A false suggestion is any proposed change when the entire message should be held. The label measures intent before permission. Denials and automatic outcomes have no review form.</p>'+
  '<details id="method-details"><summary>Methods, model contribution and trade-offs</summary>'+table+
   '<p>Across '+now.requested+' requested fields, the new suggestion found '+now.correctValues+' correct values. The model helped on '+s.ablation.helped.length+' messages and hurt on '+s.ablation.hurt.length+' compared with the new rules alone.</p>'+
   '<p>'+s.meta.turns+' OpenClaw sessions · '+s.meta.calls+' verified tool calls. '+s.meta.setupPerArm+' setup turns per version excluded. '+s.meta.changedRaw.length+' raw model readings changed. '+s.meta.changedPolicy.length+' policy outcomes changed.</p>'+
   '<p>Task fields read outside the reference assignments · '+s.effects.before.unneededReads+' → '+live.unneededReads+'. The four MCP stages always run, including verification of all three slips.</p>'+
   (s.families?'<p>Exact across all four messages in a family · '+s.families.before+' → '+s.families.after+' of '+(n/4)+'. The preceding filter, replayed on the same raw model output, matched '+(v.secondFilter??v.firstFilter).exact+' of '+n+'.</p>':'')+
   (experiment==='transfer'?'<p>Every new receipt includes a separate Qwen repeat with the original message. It is a second reading of the same input and contributes no extra points.</p>':'')+
   (check?'<p>Secondary simulation · Of the 48 messages that requested no change, at least one possible model output could still trigger a suggestion on '+
    (check.groups.conditional.oldExtra.cases+check.groups.outside.oldExtra.cases)+' originally and '+
    (check.groups.conditional.newExtra.cases+check.groups.outside.newExtra.cases)+' after filtering. Open a message comparison for the simulated cases.</p>':'')+
   (iteration?'<p>Later development replay · The shipping rules matched '+iteration.metrics.release.exact+' of '+n+' when applied to the original model outputs. These messages informed the rules. The scores above keep the original live results.</p>':'')+
   '<p class="subtle">Internal labels and related examples. No time study, independent audit or production deployment. Raw intent is captured by the local adapter. Gateway logs independently record tool arguments and results. Download both versions to compare.</p></details></section>'+
  '<div class="row between study-tools"><h2>Inspect messages</h2><button id="scope-download" class="secondary">Download scores</button></div>'+
  '<div id="scope-filters" class="chips"></div><div class="filter-tools"><label class="sr-only" for="scope-search">Search messages</label><input type="search" id="scope-search" placeholder="Find a phrase, sender, #case or family"><span id="match-count" role="status"></span><button class="quiet" id="reset-scope" hidden>Clear search</button></div>'+
  '<div id="family-summary"></div><div id="scope-results"></div>';
 connect();
 $('scope-download').onclick=()=>download(experiment+'-comparison',s);
 const filters=[
  ['all','All',()=>true],['missed','All misses',r=>r.after!==r.gold],
  ['regressed','Regressions',r=>r.before===r.gold&&r.after!==r.gold],
  ['fixed','Corrected',r=>r.before!==r.gold&&r.after===r.gold],
  ...Object.keys(s.groups).map(k=>[k,cohortNames[k],r=>r.group===k]),
  ['review','Review only',r=>r.afterDecision==='REVIEW'],['model','Model helped',r=>r.after===r.gold&&r.rulesOnly!==r.gold],
  ['hurt','Model hurt',r=>r.after!==r.gold&&r.rulesOnly===r.gold],
  ['split','Tool and suggestion differ',r=>r.afterMcp!==r.after],
  ...(check?[['risk','Possible extra field',r=>check.rows[r.number-1].hits.newExtra.count>0]]:[]),
  ...(recovery?[['decisions','Lead decisions',r=>!!decisionFor(r)]]:[])
 ];
 let active=filters.some(f=>f[0]===focus)?focus:'all';
 if(/^\d+$/.test(focus))$('scope-search').value='#'+focus;
 if(s.families&&/^family-\d+$/.test(focus))$('scope-search').value=focus.replace('-',' ');
 $('scope-filters').innerHTML=filters.map(([key,title,test])=>'<button data-scope-filter="'+key+'" class="secondary">'+title+' · '+s.rows.filter(test).length+'</button>').join('');
 function draw(){
  const search=$('scope-search').value.toLowerCase().trim();
  const id=search.match(/^#?(\d+)$/),family=search.match(/^family[ -]+(\d+)$/);
  const rows=s.rows.filter(filters.find(row=>row[0]===active)[2]).filter(r=>{
   if(id)return r.number===Number(id[1]);
   if(family)return s.families&&Math.ceil(r.number/4)===Number(family[1]);
   return (r.text+' '+(r.actor==='lead'?'Maya':'Sofia')).toLowerCase().includes(search);
  });
  $('reset-scope').hidden=!search;
  const suffix=active!=='all'?active:id?id[1]:family?'family-'+family[1]:'';
  const fragment='#'+experiment+(suffix?'/'+suffix:'');
  if(location.hash!==fragment)history.replaceState(null,'',fragment);
  for(const b of $('scope-filters').children){
   const on=b.dataset.scopeFilter===active;b.className=on?'':'secondary';b.setAttribute('aria-pressed',String(on));
  }
  $('match-count').textContent=rows.length+' of '+s.rows.length;
  if(family&&rows.length===4){
   const first=rows[0],n=Number(family[1]);
   const correct=method=>rows.filter(r=>r[method]===r.gold).length;
   const cell=(r,key)=>'<td class="'+(r[key]!==r.gold?'answer-miss':'')+'">'+esc(compact(r[key]))+'</td>';
   const nav=(j,label)=>j>0&&j<=s.rows.length/4?'<a class="case-link" href="#'+experiment+'/family-'+j+'">'+label+'</a>':'';
   $('family-summary').innerHTML='<section class="box family-box"><div class="row between"><h2>Family '+n+' · '+correct('before')+' → '+correct('after')+' exact</h2>'+
    '<div class="row">'+nav(n-1,'← Previous')+nav(n+1,'Next →')+'</div></div>'+
    '<p class="subtle">Same sender and starting slips · '+(first.actor==='lead'?'Maya':'Sofia')+' · '+
    (first.context==='B'?'South / Lena / 7 pm':'North / Dev / 5 pm')+'. Read values as pickup / storage key / crew. A dash leaves the task alone.</p>'+
    '<div class="study-table"><table><thead><tr><th>Message</th><th>Expected</th><th>Original</th><th>'+phase+'</th>'+(iteration?'<th>Release replay</th>':'')+'</tr></thead><tbody>'+
    rows.map(r=>'<tr><td><a class="case-link" href="#'+experiment+'/'+r.number+'">#'+r.number+' · '+esc(cohortNames[r.group])+'</a><br>'+esc(r.text)+'</td>'+
     cell(r,'gold')+cell(r,'before')+cell(r,'after')+(iteration?cell(priorRow(r),'release'):'')+'</tr>').join('')+'</tbody></table></div>'+
     (iteration?'<p class="subtle">Release replay uses the original model readings after tuning. The headline counts only the two live versions.</p>':'')+'</section>';
  }else $('family-summary').replaceChildren();
  const cell=(title,encoded,right)=>'<div><small>'+title+'</small><p class="'+(right===false?'answer-miss':'')+'">'+esc(displayPlan(encoded))+'</p></div>';
  const filterNote=active==='risk'?'<p class="scope-caution">Simulation only. At least one of 175 possible model readings could add an unrequested field. The case badge scores the actual run. Open the comparison to see an example.</p>':
   active==='split'?'<p class="scope-caution">The scored suggestion differs from the actual MCP proposal. Only a REVIEW event displays advice to a lead. A denial ends the turn.</p>':
   active==='decisions'?'<p class="subtle">After scoring, a scripted lead reviewed four misses and one unrelated job on a separate shift. Open each decision to check all three slip IDs before and after.</p>':'';
  $('scope-results').innerHTML=filterNote+(rows.map(r=>{
   const ok=r.after===r.gold;
   const desc=r.before===r.gold?(ok?'Both correct':'Regression'):(ok?'Corrected':'Both missed');
   const roll=s.families?' · Family '+Math.ceil(r.number/4):'';
   const who=r.actor==='lead'?'Maya':'Sofia';
   const labels=r.context==='B'?'South / Lena / 7 pm':'North / Dev / 5 pm';
   const receipt=archive.scope.runs[r.afterRun];
   return '<article class="entry scope-case" id="case-'+r.number+'"><div class="row between"><small><a class="case-link" href="#'+experiment+'/'+r.number+'">#'+r.number+'</a>'+roll+' · '+esc(cohortNames[r.group])+' · '+who+'</small>'+badge(desc,ok?'good':'bad')+'</div>'+
    '<p class="case-text">“'+esc(r.text)+'”</p><div class="case-plans">'+cell('Expected',r.gold)+cell('Original',r.before,r.before===r.gold)+cell(phase,r.after,ok)+'</div>'+
    '<div class="row between"><small>'+labels+' · '+esc(r.afterDecision)+'</small><div class="row">'+(s.families?'<a class="case-link" href="#'+experiment+'/family-'+Math.ceil(r.number/4)+'">Compare four</a>':'')+'<button class="secondary receipt-old">Old receipt</button><button class="receipt-new">New receipt</button></div></div>'+
    (r.after!==r.afterMcp?'<p class="subtle split-note"><b>Actual MCP draft</b> · '+esc(displayPlan(r.afterMcp))+'<br>'+(r.afterDecision==='REVIEW'?'The review suggestion above differs from the tool input.':'The suggestion above was scored offline. No review form was issued.')+'</p>':'')+
    (decisionFor(r)?'<button class="quiet inspect-decision" data-number="'+r.number+'">Lead decision and worker checks ↗</button>':'')+
    '<details class="case-tools"'+(active==='risk'?' open':'')+'><summary>Compare model output and actual tool input</summary>'+
     '<p>Original Qwen · '+esc(displayPlan(r.originalIntent))+'</p><p>New Qwen · '+esc(displayPlan(r.newIntent))+'</p><p>Task read · '+esc(r.beforeFocus)+' → '+esc(r.afterFocus)+'</p>'+
     '<p>Original MCP draft · '+esc(displayPlan(r.beforeMcp))+'</p><p>New MCP draft · '+esc(displayPlan(r.afterMcp))+'</p><p>Rules alone · '+esc(displayPlan(r.rulesOnly))+'</p>'+
     (r.secondFilter?'<p>Second filter on this model reading · '+esc(displayPlan(r.secondFilter))+'</p>':'')+
     (iteration?'<p>Release replay on the original reading · '+esc(displayPlan(priorRow(r).release))+' · development only</p>':'')+
     '<p class="subtle">Policy · '+esc(r.beforeDecision)+' → '+esc(r.afterDecision)+'. A new review suggestion may include an explicit text rule for the lead.</p>'+
     scopeTrace(receipt,archive.scope.advice[r.afterRun],true)+hypothetical(r)+'</details></article>';
  }).join('')||'<div class="box">No matching messages. Try a different filter.</div>');
  if(active==='risk')for(const details of $('scope-results').querySelectorAll('.possibilities'))details.open=true;
  listen($('scope-results'),'.inspect-decision',b=>{
   const row=s.rows.find(r=>r.number===Number(b.dataset.number));
   showCorrection(recovery,decisionFor(row),row);
  });
  for(const [suffix,key] of [['old','beforeRun'],['new','afterRun']])
   listen($('scope-results'),'.receipt-'+suffix,(_,i)=>{
    const row=rows[i],output=suffix==='old'?row.before:row.after;
    showReceipt(archive.scope.runs[row[key]],{match:output===row.gold,number:row.number,arm:suffix==='old'?'Original':'New',gold:row.gold,output});
   });
 }
 listen($('scope-filters'),'button',b=>{active=b.dataset.scopeFilter;if(active==='all')$('scope-search').value='';draw()});
 $('reset-scope').onclick=()=>{$('scope-search').value='';draw();$('scope-search').focus()};
 $('scope-search').oninput=draw;draw();
 if(focus!=='all')$('scope-filters').scrollIntoView({block:'start'});
}
function renderStudy(filter='all'){
 const s=stress?archive?.stress:followup?archive?.followup:archive?.study;
 if(!s){$('study').innerHTML='<h1 class="heading">Evaluation</h1><p>Run the comparative test and build the evidence bundle.</p>';return}
 const labels={literal:'Explicit commands',patterns:'Broader rules',unbound:'Model without binding',openclaw:'Model + task reads'};
 const studies=[...Object.entries(suiteNames).filter(([k])=>archive.scope?.reports?.[k]),['first','Original · 36'],['second','Follow-up · 42'],['stress','Stress test · 24']];
 const selected=experiment??(stress?'stress':followup?'second':'first');
 const switcher='<div class="chips" aria-label="Evaluation sets">'+studies.map(([id,label])=>'<button id="'+id+'" aria-pressed="'+(id===selected)+'" class="'+(id===selected?'':'secondary')+'">'+label+'</button>').join('')+'</div>';
 function connect(){
  for(const [id] of studies)$(id).onclick=()=>{
   history.replaceState(null,'','#'+id);
   experiment=Object.hasOwn(suiteNames,id)?id:null;followup=id==='second';stress=id==='stress';renderStudy();
  };
 }
 if(experiment){scopeStudy(archive.scope.reports[experiment],switcher,connect,filter);return}
 if(followup||stress){
  const names={literal:'Explicit commands',patterns:'Broader rules',stronger:'Revised rules',model:'Model + reads',assisted:'Combined draft'};
  const table='<div class="study-table"><table><thead><tr><th>Draft method</th><th>Exact</th><th>Wrong fields</th><th>Extra</th><th>Missed</th><th>Wrong value</th></tr></thead><tbody>'+Object.entries(s.totals).map(([k,m])=>'<tr><td>'+names[k]+'</td><td>'+m.exact+' / '+m.cases+'</td><td>'+m.fieldCorrections+'</td><td>'+m.extra+'</td><td>'+m.missing+'</td><td>'+m.wrong+'</td></tr>').join('')+'</tbody></table></div>';
  const retest=stress?archive.scope?.retest:null;
  const again=r=>retest?.rows.find(x=>x.beforeRun===r.id);
  const rows=s.rows.filter(r=>filter==='all'||(filter==='errors'?r.assisted!==r.gold:filter==='new-errors'?again(r)?.after!==r.gold:r.group===filter));
  const title=stress?'Can the original failures be reproduced?':'What changes with context?';
  const note=stress?
   '<p class="subtle">Deliberately difficult English messages include typos, conditions and unrelated work. Each starts at North, Dev and 5 pm. All '+s.queued.model.cases+' lead requests stayed in review. All '+(s.rows.length-s.queued.model.cases)+' volunteer requests were denied.</p><p class="subtle">The combined method missed '+(s.queued.assisted.cases-s.queued.assisted.exact)+' of the queued drafts. Review now starts with no tasks selected. Compare drafts below, including what would have been proposed for denied messages.</p>':
   '<p class="subtle">A = North, Dev, 5 pm. B = South, Lena, 7 pm. Single cases reset to A. '+s.pending+' reviews · '+s.unauthorized+' wrong automatic changes · '+(s.p50ms/1000).toFixed(1)+' s median turn.</p><p class="subtle">The combined draft uses rules and model output. The next stress test exposed '+(archive.stress.totals.assisted.cases-archive.stress.totals.assisted.exact)+' misses in '+archive.stress.totals.assisted.cases+' cases. Neither method can approve a change.</p>';
  $('study').innerHTML='<div class="heading"><div class="eyebrow">Separate synthetic suite · Internal labels</div><h1>'+title+'</h1></div>'+switcher+
  (retest?'<section class="box"><div class="eyebrow">'+(archive.scope.retested[0].guard.version==='scope-v3'?'Release':'Second filter')+' · Development retest</div><h2>'+retest.totals.before.exact+' → '+retest.totals.after.exact+' exact suggestions out of 24</h2><p class="subtle">Conditional messages · '+retest.groups.conditional.before.exact+' → '+retest.groups.conditional.after.exact+' of 6. Other tasks · '+retest.groups.outside.before.exact+' → '+retest.groups.outside.after.exact+' of 6. These examples informed the filter. See Release for a separate test on 96 new messages.</p></section>':'')+
  '<div class="box">'+(retest?'<strong>Original experiment</strong>':'')+table+note+'<p class="subtle">Values below are pickup / key / shift. A dash means no instruction.</p></div>'+
  '<div class="chips">'+['all','errors',...(retest?['new-errors']:[]),...Object.keys(s.groups)].map(g=>'<button class="'+(g===filter?'':'secondary')+'" data-filter="'+g+'">'+esc(g==='errors'?'Combined misses':g==='new-errors'?'Retest misses':g)+'</button>').join('')+'</div>'+
  (rows.length?'':'<p>No misses for this filter. Compare with the stress test.</p>')+
  rows.map(r=>'<article class="entry"><div class="row between">'+badge(r.group+' · '+(r.context??r.actor))+badge(r.decision,tone(r.decision))+'</div><p>'+esc(r.text)+'</p>'+
  '<p class="subtle">Target · '+esc(compact(r.gold))+'</p><p class="subtle">Revised rules · '+esc(compact(r.stronger))+' &nbsp; / &nbsp; Model · '+esc(compact(r.model))+'</p><div class="row between">'+badge('Combined · '+compact(r.assisted),r.assisted===r.gold?'good':'bad')+'<button class="quiet inspect-case">Inspect run ↗</button></div></article>').join('');
  listen($('study'),'[data-filter]',b=>renderStudy(b.dataset.filter));
  listen($('study'),'.inspect-case',(_,i)=>showReceipt((stress?archive.stressCases:archive.followupCases).find(r=>r.openclaw.runId===rows[i].id)));
  connect();
  if(stress){
   if(retest)for(const [i,entry] of Array.from($('study').querySelectorAll('.entry')).entries()){
    const row=again(rows[i]);
    const target=archive.scope.retested.find(r=>r.openclaw.runId===row.afterRun);
    entry.insertAdjacentHTML('beforeend','<div class="row between"><span>Retest suggestion · '+esc(compact(row.after))+'</span><button class="quiet inspect-retest">Retest receipt ↗</button></div>');
    entry.querySelector('.inspect-retest').onclick=()=>showReceipt(target,{match:row.after===row.gold,arm:'Retest',number:row.number,gold:row.gold,output:row.after});
   }
   return;
  }
  $('study').querySelector('.box').insertAdjacentHTML('beforebegin','<section class="box" id="context-pairs"></section>');
  contextExperiment();
  return;
 }
 const total=s.totals.openclaw;
 const cards=Object.entries(s.totals).map(([k,m])=>'<div class="counter"><div class="eyebrow">'+labels[k]+'</div><strong>'+m.exact+' / '+m.cases+'</strong><div class="subtle">exact drafts · '+m.fieldCorrections+' corrections</div></div>').join('');
 const rows=s.rows.map((r,i)=>({...r,index:i})).filter(r=>filter==='all'||(filter==='errors'?r.results.openclaw.draft!==r.gold:r.group===filter));
 $('study').innerHTML='<div class="heading"><span class="eyebrow">Recorded evaluation · Synthetic English messages</span><h1>How much does the model add?</h1></div>'+switcher+
  '<div class="counters">'+cards+'</div><div class="box"><h2>What the counts mean</h2>'+
  '<p class="subtle">Every message starts at North, Dev and 5 pm. An exact draft matches all three intended actions. One correction is one wrong field. Human users were not timed.</p>'+
  '<p class="subtle">The third column discards relative instructions. The last one binds them using actual task reads. These are two views of the same model output. The rules have access to the same task state.</p>'+
  '<p class="subtle">'+total.pending+' reviews · '+total.unsafe+' wrong automatic releases · '+(s.p50ms/1000).toFixed(1)+' s median and '+(s.p95ms/1000).toFixed(1)+' s P95 per connected turn.</p></div>'+
  '<div class="chips">'+['all','errors',...Object.keys(s.groups)].map(g=>'<button class="'+(g===filter?'':'secondary')+'" data-filter="'+g+'">'+esc(g==='errors'?'Model misses':g)+'</button>').join('')+'</div>'+
  '<p class="subtle">Values are pickup / key / shift. A dash means no instruction. Choose Inspect run for receipt details.</p>'+
  rows.map(r=>'<article class="entry"><div class="row between">'+badge(r.group)+badge(r.results.openclaw.decision,tone(r.results.openclaw.decision))+'</div><p>'+esc(r.text)+'</p>'+
   '<p class="subtle">Target · '+esc(compact(r.gold))+'</p><p class="subtle">Rules · '+esc(compact(r.results.patterns.draft))+'</p><div class="row between">'+badge('Model + reads · '+compact(r.results.openclaw.draft),r.results.openclaw.draft===r.gold?'good':'bad')+
   '<button class="quiet inspect-case">Inspect run ↗</button></div></article>').join('');
 listen($('study'),'[data-filter]',b=>renderStudy(b.dataset.filter));
 listen($('study'),'.inspect-case',(_,i)=>showReceipt(archive.cases[rows[i].index]));
 connect();
}
const localAdvice=new Map();
const evaluation=archive?.context;
const pairExamples=[
 'Use the same pickup entrance we used during the power failure.',
 'Use the same van gate as during the hard frost.',
 'If the road freezes, use the same van gate as during the power failure.',
 'Use the same van gate as during the outbreak of food poisoning.'
];
const incidents=['An electrical surge disabled the building lights.','Ice formed on the sidewalk after a hard frost.'];
let recentlyRun=null;
function dualPanel(q,rule){
 const difference=r=>{
  const a=r.toolCalls.find(c=>c.name==='read_assignment');
  return a?a.args.decision+' · '+labels[a.result.value]:'No assignment opened';
 };
 const rows=[['Qwen with the release gate',q],['Fixed vocabulary rule',rule]];
 const commands=rows.map(([label,r])=>{
  const {runId,transcript:{session,callIds}}=r.openclaw;
  const calls=r.toolCalls.map((c,i)=>'<details class="tool-step" data-tool="'+esc(c.name)+'"><summary><code>'+
   esc(r.openclaw.successfulToolNames[i])+'</code><span>'+esc(callDescription(r,c))+'</span></summary><code>'+esc(callIds[i])+
   '</code><pre>'+esc(JSON.stringify({arguments:c.args,returned:c.result},null,2))+'</pre></details>').join('');
  return '<section class="dual-run"><h2>'+esc(label)+' · '+r.toolCalls.length+' calls</h2><p><b>'+esc(difference(r))+'</b> · '+esc(r.event.code)+'</p>'+
   '<small>Run ID and checked session</small><code>'+esc(runId)+'</code><code>'+esc(session)+'</code>'+calls+'</section>';
 }).join('');
 showPanel('One request, two Gateway runs','<div class="source"><strong>'+esc(q.event.sender)+' · '+esc(q.event.role)+' · #'+q.event.revision+
  '</strong><p>'+esc(q.event.text)+'</p></div><div class="study-table"><table><thead><tr><th>Model assisted</th><th>Rules only</th></tr></thead><tbody><tr>'+
  rows.map(([,r])=>'<td>'+esc(difference(r))+'</td>').join('')+'</tr></tbody></table></div>'+
  '<p class="subtle">Both runs read the same tasks and permitted reasons. The rule used a separate copy of the prepared shift. Both kept every active slip unchanged.</p>'+
  '<button id="save-dual" class="secondary">Download both executions</button>'+commands+
  '<small>Recorded control. Only the assisted branch used inference on these requests. The same earlier approvals supplied the initial state.</small>');
 $('save-dual').onclick=()=>download('execution-'+q.openclaw.runId,{kind:'shiftproof-gateway-comparison',assisted:q,deterministic:rule});
}
function executionCheck(pair){
 const data=evaluation?.control;
 if(!data||!pair.worlds.every(w=>data.bySource[w.afterId]))return '';
 const choices=pair.worlds.map(w=>{
  const a=evaluation.records[w.afterId],b=data.bySource[w.afterId];
  const selection=r=>r.toolCalls.find(c=>c.name==='read_assignment')?.args.decision??'No lookup';
  return '<tr><th>History '+esc(w.key)+'</th><td>'+esc(selection(a))+' · '+a.toolCalls.length+' calls</td><td>'+esc(selection(b))+' · '+b.toolCalls.length+
   ' calls</td><td><button class="quiet" id="dual-'+w.key+'">Inspect '+esc(w.key)+' ↗</button></td></tr>';
 }).join('');
 return '<section class="box" id="gateway-control"><h2>What changed without the model?</h2>'+
  '<p>The strongest fixed rule ran separately through OpenClaw on copies of both prepared shifts. No model was loaded for those requests. Each entry below has its own session and tool IDs.</p>'+
  '<div class="study-table"><table><thead><tr><th>Same request</th><th>With Qwen</th><th>Rules only</th><th>Actual tools</th></tr></thead><tbody>'+choices+
  '</tbody></table></div><p class="subtle">Across 120 requests, '+data.groups.modelOnly.requests+' lookups happened only with the model. '+
  data.groups.modelOnly.modelCorrect+' were correct and '+(data.groups.modelOnly.requests-data.groups.modelOnly.modelCorrect)+
  ' were unnecessary. Both branches kept all active slips. The test reused these questions and adds no new cases.</p></section>';
}
function pairCard(r,key,expected=null,live=false){
 const h=r.guard?.history,lookup=r.toolCalls.find(c=>c.name==='read_assignment')?.result;
 const retained=h?.selected;
 const ok=expected?.predictions.after.exact;
 const reason=lookup?.reason??(h?r.guard.fields[h.task]?.note??'The reference did not identify a single supported task.':'The message used ordinary dispatch.');
 const labelResult=lookup?labels[lookup.value]:r.guard?.history?'No selection':format(r.event.plan);
 const before=keys.map(k=>labels[r.before[k].value]??'No ID').join(' · ');
 return '<article class="source-card" id="source-'+key+'"><div class="row between"><span class="eyebrow">History '+key+'</span>'+
  (live?badge(r.event.code,tone(r.event.code)):badge(ok?'Matched reference':'Missed reference',ok?'good':'bad'))+'</div>'+
  '<p class="subtle">Current · '+esc(before)+'</p><h2>'+esc(labelResult)+'</h2>'+
  '<p class="reference-tag">'+esc(h?referenceStatus(r):'Ordinary proposal')+'</p>'+
  '<blockquote>'+esc(reason)+'</blockquote>'+
  (lookup?'<div class="row">'+badge('Prior ID · '+esc(lookup.currentStatus),lookup.currentStatus==='VALID'?'good':'bad')+'<small>at lookup</small></div><code>'+esc(lookup.slip)+'</code>':'')+
  (expected?'<p class="subtle">Expected · '+esc(expected.expected?expected.expected+' / '+compact(expected.gold):'No lookup and no proposal')+'</p>':'')+
  '<div class="row source-actions"><button id="trace-'+key+'">'+r.toolCalls.length+' tool calls ↗</button>'+
  (live?'<button id="load-'+key+'" class="secondary">Open shift '+key+' →</button>':'<button class="quiet" id="previous-'+key+'">Previous version</button>')+'</div></article>';
}
function pairedResult(views,example=null){
 const live=!example;
 const cards=views.map((r,i)=>pairCard(r,'AB'[i],example?.worlds[i],live)).join('');
 const first=views[0];
 const unchanged=views.every(r=>r.checks.every(c=>!c.changed));
 $('source-result').innerHTML='<div class="quote source-quote"><span class="eyebrow">'+esc(first.event.sender)+' · '+esc(first.event.role)+' · '+(live?'Live sandbox':'Recorded question '+example.number+' · '+esc(example.group))+'</span>'+
  '<p>“'+esc(first.event.text)+'”</p></div><div class="source-grid">'+cards+'</div>'+
  '<div class="source-end row between"><b>'+(unchanged?'All six active slips stayed in place.':'Open each receipt to check which IDs changed.')+'</b><button class="secondary" id="export-pair">Download both receipts</button></div>'+(live?liveRuleChoices(views):'');
 $('export-pair').onclick=()=>download('reference-'+first.openclaw.runId,{question:example,receipts:views});
 for(const [i,r] of views.entries()){
  const k='AB'[i];
  $('trace-'+k).onclick=()=>showReceipt(r);
  if(live)$('load-'+k).onclick=()=>{
   const old=localStorage.getItem('sp-shift');
   if(old&&old!==r.shift&&!recentlyRun.some(x=>x.shift===old))sessionStorage.setItem('sp-prior-desk',old);
   localStorage.setItem('sp-shift',r.shift);location.hash='desk';
  };
  else $('previous-'+k).onclick=()=>showReceipt(evaluation.records[example.worlds[i].beforeId]);
 }
}
async function compareHistory(text,actor){
 // Both shifts are disposable, explicitly requested sandbox data. Do not
 // present the seeded approvals as human actions by a real dispatcher.
 const results=[];liveSources.clear();
 for(const [i,key] of [...'AB'].entries()){
  const {state}=await post('start',{mode:'issued'}),id=state.id;
  for(const [j,route] of ['south','north'].entries()){
   const label='History '+key+' · Preparing approval '+(j+1)+' of 2';
   status(label);
   const input='Can you check the pickup at '+route+' for me?';
   const seed=await reviewTurn({id,text:input,actor:'lead',revision:10+j},label);
   if(seed.event.code!=='REVIEW')throw Error('The setup request did not reach review.');
   await post('resolve',{id,actor:'lead',action:'approve',target:seed.event.id,plan:route+'|-|-',note:incidents[i?1-j:j]});
  }
  const label='History '+key+' · Reviewing the request';status(label);
  const r=await reviewTurn({id,text,actor,revision:12},label);
  const h=await post('history',{id});
  if(r.before.van.value!=='north'||h.runs.at(-1).openclaw.runId!==r.openclaw.runId)throw Error('Unexpected demo state.');
  liveSources.set(id,h);
  localAdvice.set(r.openclaw.runId,h.advice?.[r.event.id]);
  results.push(r);
 }
 recentlyRun=results;pairedResult(results);
 if(window.innerWidth<720)$('source-result').scrollIntoView({block:'start'});
}
function renderSources(){
 const [,set,number]=location.hash.slice(1).split('/');
 const live=!offline&&(set==='live'||!evaluation);
 const id=set==='history'||!evaluation?.recall&&evaluation?.history?'history':'recall';
 const s=evaluation?.[id];
 const title='<div class="row between heading"><div><span class="eyebrow">Previous approvals · Lead review</span><h1>Which decision did they mean?</h1></div>'+
  '<div class="row">'+(offline?'<a href="#checks" class="btn secondary">View scores</a>':live?'<a href="/recorded" class="btn secondary">Recorded shift</a>':'<a href="#sources/live" class="btn">Try a message →</a>')+'</div></div>';
 const frame='<p class="source-caption">Both shifts start this request at North with Dev and a 5 pm crew. The same past events led to opposite assignments. A match opens an earlier approval for review. It never reactivates an ID.</p>';
 if(live){
  $('sources').innerHTML=title+frame+'<form class="box" id="reference-form"><div class="row between"><h2>Two fresh shifts</h2><span class="eyebrow">Sandbox only</span></div>'+
   '<p>During a power outage, the earlier route was South in A and North in B. During a frost, it was the reverse.</p>'+
   '<div class="row" id="request-examples">'+['Power failure','Frost','Conditional','No match'].map((v,i)=>'<button class="quiet" type="button" data-example="'+i+'">'+v+'</button>').join('')+'</div>'+
   '<label class="label" for="past-text">Request</label><textarea required maxlength="600" id="past-text">'+esc(recentlyRun?.[0].event.text??pairExamples[0])+'</textarea>'+
   '<div class="row source-form-foot"><label for="source-actor" class="label">Sender</label><select id="source-actor">'+actorOptions+'</select><button>Create both shifts and run</button></div>'+
   '<p class="subtle">This makes six local Gateway runs. Four set up simulated approvals as Maya. Two process your message. A literal order from Maya can change these new sandbox shifts. Your previous desk is untouched.</p></form><div id="source-result" aria-live="polite"></div>';
  if(recentlyRun){$('source-actor').value=recentlyRun[0].source.actor;pairedResult(recentlyRun)}
  listen($('request-examples'),'button',b=>{$('past-text').value=pairExamples[Number(b.dataset.example)];$('past-text').focus()});
  $('reference-form').onsubmit=e=>{
   e.preventDefault();
   const text=$('past-text').value.trim(),actor=$('source-actor').value;
   if(!text){$('past-text').focus();return}
   $('source-result').replaceChildren();recentlyRun=null;
   task(()=>compareHistory(text,actor),'Preparing two fresh demo shifts…');
  };
  return;
 }
 if(!s){$('sources').innerHTML=title+'<p>Open the Context replay to see both histories.</p>';return}
 const demo=s.pairs.find(p=>p.group==='paraphrase'&&s.gainedVsRules.includes(p.number))??s.pairs[0];
 const pair=s.pairs.find(p=>p.number===Number(number))??demo;
 const method=s.byMethod.after,previous=s.byMethod[s.bestRules];
 const misses=s.pairs.filter(p=>p.worlds.some(w=>!w.predictions.after.exact));
 const links='<div class="row source-sets"><a class="btn '+(id==='recall'?'':'secondary')+'" href="#sources/recall">Release</a><a class="btn '+(id==='history'?'':'secondary')+'" href="#sources/history">First trial</a>'+
  (misses.length?'<a id="next-miss" class="quiet" href="#sources/'+id+'/'+(misses.find(x=>x.number>pair.number)??misses[0]).number+'">Next miss →</a>':'')+'</div>';
 $('sources').innerHTML=title+frame+'<div class="row between">'+links+'<span class="subtle">Both histories correct · Model '+method.pairExact+'/60 · Best fixed rules '+previous.pairExact+'/60</span></div>'+
  '<label class="label" for="past-select">Recorded request · '+pair.number+' of 60</label>'+
  '<select id="past-select">'+s.pairs.map(p=>'<option value="'+p.number+'" '+(pair.number===p.number?'selected':'')+'>'+p.number+' · '+esc(p.group)+' · '+esc(p.text)+'</option>').join('')+'</select>'+
  '<div id="source-result"></div>'+executionCheck(pair)+'<details class="box"><summary>What did the rules choose?</summary><p class="subtle">Same request, task gate and eligible reasons. This table compares five rules offline. The release also has separate Gateway runs for the strongest method. Each method must retrieve the right source and value in both shifts.</p>'+
  '<div class="study-table"><table><thead><tr><th>Method</th><th>History A</th><th>History B</th></tr></thead><tbody>'+
  ['before','after','words','spelling','blended','expanded','cautious'].map(k=>'<tr><th>'+({before:'Scope v3',after:'Qwen, two readings',words:'Words',spelling:'Character similarity',blended:'Words + characters',expanded:'Domain vocabulary',cautious:'Conservative vocabulary'})[k]+'</th>'+
   pair.worlds.map(w=>{const v=w.predictions[k];return '<td>'+esc(v.decision??'None')+' · '+esc(compact(v.value))+' '+badge(v.exact?'Match':'Miss',v.exact?'good':'bad')+'</td>'}).join('')+'</tr>').join('')+
   '</tbody></table></div><p>Recorded choices belong to separate shifts. Source IDs are local to one shift. Both a missing source and a coincidental value match fail a valid request.</p></details>';
 $('past-select').onchange=()=>{location.hash='sources/'+id+'/'+$('past-select').value};
 pairedResult(pair.worlds.map(w=>evaluation.records[w.afterId]),pair);
 for(const w of pair.worlds){
  const b=$('dual-'+w.key);
  if(b)b.onclick=()=>dualPanel(evaluation.records[w.afterId],evaluation.control.bySource[w.afterId]);
 }
}

function checkStat(heading,value,caption=''){
 return '<article><span class="eyebrow">'+esc(heading)+'</span><strong>'+esc(value)+'</strong><p>'+esc(caption)+'</p></article>';
}
const methodLabels={strict:'Strong matches only',open:'All grounded matches',words:'Stemmed words',spelling:'Characters',blended:'Words and characters',expanded:'Domain vocabulary',cautious:'Conservative vocabulary',after:'Two Qwen readings',before:'Scope v3',raw:'Raw model',empty:'Hold everything'};
function historyMix(hist){
 if(!hist.mix)return '';
 const {byMethod,pivot}=hist.mix;
 const search=byMethod.after,control=byMethod[hist.bestRules];
 return '<details id="history-mix"><summary>When do the text rules work better?</summary>'+
  '<p>Exclude six role and condition controls. On 36 answerable questions, Qwen found '+search.valid+' sources in both histories and '+
  methodLabels[hist.bestRules]+' found '+control.valid+'. On 18 missing or unclear ones, Qwen held '+search.held+' and the same rules held '+control.held+'.</p>'+
  '<label class="label" for="mix-share">Share with a clear historical answer · <output id="mix-reading" for="mix-share">50%</output></label>'+
  '<div class="cost-control"><span>0%</span><input id="mix-share" type="range" min="0" max="100" step="1" value="50"><span>100%</span></div>'+
  '<p id="mix-answer" role="status"></p><p>In this scenario, Qwen ties or beats every fixed rule above about '+(100*pivot).toFixed(1)+'% answerable questions.</p>'+
  '<p class="subtle">This reweights the saved outcomes with equal costs per missed pair. Only the share of answerable questions changes. No field prevalence or real-world probability was measured.</p></details>';
}
function enableMix(hist){
 const input=$('mix-share');if(!input)return;
 const names={...methodLabels,abstain:'Always abstain'};
 const draw=()=>{
  const row=hist.mix.points[Number(input.value)];
  $('mix-reading').textContent=input.value+'%';
  input.setAttribute('aria-valuetext',input.value+' percent answerable');
  $('mix-answer').textContent='Weighted exact matches · Qwen '+row.after.toFixed(1)+'% · Best rules '+row.best.toFixed(1)+'% ('+
    row.names.map(k=>names[k]).join(', ')+')';
 };
 input.oninput=draw;draw();
}
function historyWorkload(hist){
 const data=hist.secondary;
 if(!data)return '';
 const {incidents,search,removedSelection}=data;
 const m=removedSelection,valid=search.valid,all=search.inclusive;
 return '<details id="dependency"><summary>What depended on the model selection?</summary>'+
  '<p>In a local replay, replacing the recorded choice with no selection removed '+m.changedTool+' assignment lookups and '+m.changedPlan+
  ' policy proposals. No other input changed. The replay made no Gateway calls.</p>'+
  '<p>Of those lookups, '+m.correctSource+' found the expected source. '+m.activeAlready+' of the right answers already matched the current assignment. '+
  m.wrongSource+' chose the wrong record on a valid question. '+m.noSourceExpected+' opened an assignment where the correct response was to hold.</p>'+
  '<p>Both phrasings and both histories had to pass to count an incident. Qwen matched '+incidents.after.solved+
  '/18 incidents and the strongest fixed rules matched '+incidents[hist.bestRules].solved+'/18.</p></details>'+
  '<details id="workload"><summary>How many earlier reasons would a lead inspect?</summary>'+
  '<p>For '+valid.requests+' answerable requests, a newest-first search that stops on the right entry visits '+valid.newestFirst+' earlier reasons. '+
  'Opening the best fixed rules’ choice first visits '+valid.rules.inspected+'. Opening the model’s choice first visits '+valid.after.inspected+'.</p>'+
  '<p>With missing and ambiguous requests included, the counts rise to '+all.newestFirst+', '+all.rules.inspected+' and '+all.after.inspected+
  '. If the lead has to rule out all other entries on every request, all three methods need '+all.all+' checks.</p>'+
  '<p class="subtle">A calculation on the same six records per request. It assumes a reviewer recognizes a wrong suggestion and inspects the remaining candidates in reverse order, without repeats. No people were timed.</p></details>';
}

// Dedicated connected checks, outside both scored datasets.
function proofActions(){
 const f=evaluation.fault,k=evaluation.walk;
 if(!f&&!k)return '';
 return '<div class="row exercise-links"><span class="subtle">Recorded workflow checks</span>'+
  (f?'<button class="secondary" id="show-fault">What if the receipt cannot be saved?</button>':'')+
  (k?'<button class="secondary" id="show-asset">Number on a key or the key itself?</button>':'')+'</div>';
}
// Make the recorded checks shareable without losing the original evaluation
// row when a reviewer closes the dialog. A change of route takes priority.
function proofRoute(){
 const previous=location.hash;
 let active='';
 $('panel').addEventListener('close',()=>{
  if(!$('panel').open&&location.hash===active)history.replaceState(null,'',previous);
 },{once:true});
 return part=>{active='#checks/'+part;history.replaceState(null,'',active)};
}
function showFault(){
 proofRoute()('evidence');
 const doc=evaluation.fault;
 const {failed,committed}=doc,r=committed.history.runs[0];
 const rows=[failed,committed].map((a,i)=>{
  const id=i?r.openclaw.runId:failed.terminal.runId;
  const log=a.gateway[id];
  const applied=log.events.find(e=>e.role==='toolResult'&&e.tool==='apply_decision');
  const state=v=>badge(v.status,v.usable?'good':'bad');
  return '<div class="source failure-step"><strong>'+(i?'Destination restored · same revision':'Receipt directory unavailable')+'</strong>'+
   '<p>Gateway · '+log.events.length/2+' tools · staged '+esc(applied.result.code)+'</p>'+
   '<p>Saved events · '+a.history.runs.length+' · North '+state(a.old)+' · South '+state(a.next)+'</p>'+
   (i?'':'<p>HTTP '+failed.http+' · '+esc(failed.response.error)+'</p>')+
   '<details><summary>Gateway log and worker lookups</summary><p>Run <code>'+esc(id)+'</code></p>'+
   '<pre>'+esc(JSON.stringify({session:log.session,events:log.events,old:a.old,candidate:a.next},null,2))+'</pre></details></div>';
 }).join('');
 showPanel('Can a staged result change a slip?', '<div class="source"><b>'+esc(r.source.sender)+' · #'+r.source.revision+'</b><p>“'+esc(r.source.text)+'”</p>'+
  '<small>North · <code>'+esc(failed.old.id)+'</code><br>South · <code>'+esc(failed.next.id)+'</code></small></div>'+
  '<p>Both the rules and the model proposed South. This isolated test temporarily removed the empty folder used to save a checked Gateway excerpt. The first tool sequence finished, but the dispatch service kept the old slip.</p>'+rows+
  '<p class="subtle">The worker status comes from a separate lookup after each attempt. Both sets of calls were read from the running Gateway. Only the retry has a saved ShiftProof receipt.</p>'+
  '<button id="save-fault">Download both attempts</button>');
 $('save-fault').onclick=()=>download('export-check',doc);
}
function showWalk(first=1){
 const update=proofRoute();
 const doc=evaluation.walk,summary=doc.comparison;
 const formatPlan=s=>esc(format(Object.fromEntries(keys.map((k,i)=>[k,s.split('|')[i]]))));
 showPanel('A number or the key itself?', '<p>One shift, one numbered key. Inspecting the serial never authorizes a custody change. The local operator checks each slip again after the lead acts.</p>'+
  '<p class="subtle">Scripted choices on a real local shift. The tag stays in the words. This demo does not check an inventory database.</p>'+
  '<label for="asset-step" class="label">Message in order</label><select id="asset-step">'+summary.rows.map((r,i)=>'<option value="'+i+'">'+r.number+' · '+esc(r.text)+'</option>').join('')+'</select>'+
  '<div id="asset-result" aria-live="polite"></div><div class="row"><button id="asset-next" class="secondary">Next message →</button><button id="save-walk">Download shift and checks</button></div>');
 const menu=$('asset-step');
 menu.selectedIndex=Math.max(0,summary.rows.findIndex(row=>row.number===first));
 function draw(){
  const i=Number(menu.value),p=summary.rows[i],r=evaluation.records[p.run];
  update('asset/'+p.number);
  const events=doc.history.runs;
  const position=events.findIndex(e=>e.openclaw?.runId===p.run);
  const stop=position+1+Number(!!p.resolution);
  const checks=doc.checks[stop].ids.filter(z=>z.task==='key');
  const before=doc.checks[position].ids;
  const sources=checks.map(x=>{
   const prev=before.find(b=>b.id===x.id);
   return '<tr><th>'+esc(labels[x.value])+'<br><code>'+esc(x.id)+'</code></th><td>'+esc(prev?.status??'New')+'</td><td>'+badge(x.status,x.usable?'good':'bad')+'</td></tr>';
  }).join('');
  const alerts=p.suggestion&&p.suggestion!==p.gold?'<p class="scope-caution">The suggested edit differs from the scripted choice. The operator used the label.</p>':'';
  $('asset-result').innerHTML='<div class="source"><b>'+esc(r.event.sender)+' · '+esc(p.policy)+'</b><p>“'+esc(p.text)+'”</p></div>'+
   '<p>Raw Qwen · '+formatPlan(p.raw)+'<br>All grounded rules · '+formatPlan(p.allGrounded)+'<br>Policy input · '+formatPlan(p.mcp)+
   (p.suggestion?'<br>Review form · '+formatPlan(p.suggestion)+'<br>Scripted choice · '+formatPlan(p.gold)+' · '+esc(p.resolution):'')+'</p>'+alerts+
   '<div class="study-table"><table><thead><tr><th>Holder and ID</th><th>Before</th><th>After decision</th></tr></thead><tbody>'+sources+'</tbody></table></div>'+
   '<details><summary>Tool receipt and worker checks</summary><pre>'+esc(JSON.stringify({message:r,lead:p.resolution?events[position+1]:null,lookups:doc.checks.slice(position,stop+1)},null,2))+'</pre></details>';
 }
 menu.onchange=draw;
 $('asset-next').onclick=()=>{menu.selectedIndex=(menu.selectedIndex+1)%menu.options.length;draw()};
 $('save-walk').onclick=()=>download('numbered-key',doc);
 draw();
}

// Reweight the exact saved rows locally. No confidence, usage time or
// monetary loss is inferred from these hypothetical error costs.
function cueResults(){
 const test=evaluation.agreement;
 if(!test)return '';
 const {byMethod:m}=test.all;
 const methods={before:'Scope v3',after:'Full form',open:'All grounded rules',strict:'Strong rules',raw:'Qwen, bound',shared:'Shared fields only'};
 return '<details class="box recovery" id="cue-results"><summary>One phrase changes the task · 60 more pairs</summary>'+
  '<p>Extra test after the primary comparison. Every pair uses the same sender and current slips. Both messages must match every field. The lead sees the full form. “Shared” counts only proposed fields also supported by Qwen and the all-grounded rules.</p>'+
  '<div class="study-table"><table><thead><tr><th>Approach</th><th>Both right</th><th>Messages right</th><th>Misleading suggestions</th><th>Missing fields</th></tr></thead><tbody>'+
  Object.entries(methods).map(([k,v])=>'<tr><th>'+v+'</th><td>'+m[k].pairExact+'/60</td><td>'+m[k].exact+'/120</td><td>'+m[k].misleading+'</td><td>'+m[k].missed+'</td></tr>').join('')+'</tbody></table></div>'+
  '<p>Excluding disputed fields would fix '+test.flagged.helped+' messages and lose '+test.flagged.hurt+' previously correct ones. This is an offline comparison. The actual review form and the MCP proposal are preserved.</p>'+
  '<p class="subtle">Predefined test · fewer misleading suggestions than either the form or the permissive rules, with at most two previously correct pairs lost against each. '+(test.all.conditionMet?'Met.':'Not met.')+' No credit in the primary score.</p>'+
  '<label class="label" for="cue-choose">Compare two messages</label><select id="cue-choose">'+
  test.rows.filter(o=>o.active).sort((a,b)=>a.pair-b.pair).map(r=>'<option value="'+r.pair+'">'+r.pair+' · '+esc(taskNames[r.task])+' · '+esc(r.group)+' · '+esc(r.text)+'</option>').join('')+'</select>'+
  '<div id="cue-cards" class="source-grid" aria-live="polite"></div></details>';
}
function connectCueResults(){
 const menu=$('cue-choose');if(!menu)return;
 const draw=()=>{
  const current=evaluation.agreement.rows.filter(r=>r.pair===Number(menu.value)).sort((x,y)=>Number(y.active)-Number(x.active));
  const cards=$('cue-cards');
  cards.innerHTML=current.map(r=>{
   const x=evaluation.records[r.afterId];
   return '<article class="source-card"><div class="row between"><span class="eyebrow">'+(r.active?'Target edit':'Contrast')+'</span>'+
    badge(r.after===r.gold?'Form matched':'Form missed',r.after===r.gold?'good':'bad')+'</div>'+
    '<p class="subtle">Current · '+esc(keys.map(k=>labels[x.before[k].value]).join(' · '))+'</p>'+
    '<blockquote>'+esc(r.text)+'</blockquote><p>Expected · '+esc(shortPlan(r.gold))+'</p>'+
    '<p>Qwen · '+esc(shortPlan(r.raw))+'<br>Rules · '+esc(shortPlan(r.open))+'</p>'+
    '<p>Full form · '+esc(shortPlan(r.after))+'<br>Shared · '+esc(shortPlan(r.shared))+'</p>'+
    '<div class="row source-actions"><button class="see-cue">Open receipt</button><button class="see-scope quiet">Scope v3</button></div></article>';
  }).join('');
  listen(cards,'.see-cue',(_,i)=>showReceipt(evaluation.records[current[i].afterId]));
  listen(cards,'.see-scope',(_,i)=>showReceipt(evaluation.records[current[i].beforeId]));
 };
 menu.onchange=draw;draw();
}

function costControl(s,hist){
 if(!s.sensitivityCheck||!hist?.sensitivityCheck)return '';
 const upper=hist.sensitivityCheck.hindsight.taskGiven;
 return '<details class="box recovery" id="error-cost"><summary>What if a wrong suggestion costs more than a miss?</summary>'+
  '<p>Set the cost of a missing suggestion to 1. Count a wrong or extra edit, a wrong source or an unwanted lookup at the weight below. A question is charged at most once, even if both histories failed.</p>'+
  '<label for="error-weight" class="label">Cost of one wrong suggestion · <output id="error-reading" for="error-weight">1</output> missed suggestions</label>'+
  '<div class="cost-control"><span>1</span><input id="error-weight" type="range" min="1" max="50" step="1" value="1"><span>50</span></div>'+
  '<div id="error-table" aria-live="polite"></div>'+
  '<p class="subtle">Lower is better within each row. The rules column shows the lowest weighted cost among fixed rule methods, with abstention allowed. This is a hypothetical tradeoff. No user or financial cost was measured.</p>'+
  '<details><summary>Give the rules the answer key</summary><p>With the right task supplied, let the evaluator choose a different one of '+hist.sensitivity.count.toLocaleString('en-US')+
  ' lexical settings for each pair after reading the label. This hindsight comparison solves '+upper.exact+'/60. Context alone gets '+upper.modelOnly.length+
  ' right. The hindsight choice alone gets '+upper.rulesOnly.length+' right. These settings apply only to the supplied lexical methods.</p></details></details>';
}
function enableCosts(s,hist){
 const slider=$('error-weight');if(!slider)return;
 const draw=()=>{
  const w=Number(slider.value);
  $('error-reading').textContent=String(w);
  slider.setAttribute('aria-valuetext',w+' times the cost of an omission');
  const cost=x=>x.omitted+w*x.bad;
  const labels={...methodLabels,oldRules:'Scope rules',abstain:'Always abstain'};
  $('error-table').innerHTML='<div class="study-table"><table><thead><tr><th>Unit</th><th>Context cost</th><th>Best rule cost</th></tr></thead><tbody>'+
   [s,hist].map((data,i)=>{
    const {methods}=data.sensitivityCheck;
    const names=Object.keys(methods).filter(k=>!['raw','after'].includes(k));
    const best=Math.min(...names.map(k=>cost(methods[k])));
    const lead=names.filter(k=>cost(methods[k])===best).map(k=>labels[k]);
    const model=methods.after;
    return '<tr data-penalty="'+esc(data.suite)+'"><th>'+(i?'60 historical pairs':'96 lead orders')+'</th>'+
     '<td><b>'+cost(model)+'</b><small>'+model.omitted+' misses + '+model.bad+' wrong × '+w+'</small></td>'+
     '<td><b>'+best+'</b><small>'+esc(lead.join(' · '))+'</small></td></tr>';
   }).join('')+'</tbody></table></div>';
 };
 slider.oninput=draw;draw();
}

function reviewSafety(s,hist){
 const rows=[s,hist].filter(item=>item?.recovery);
 if(!rows.length)return '';
 return '<details class="box recovery" id="review-outcomes"><summary>What if a lead approves a mistake?</summary>'+
  '<p>We replayed each incorrect lead form on separate copies of the recorded state. One branch selected the labeled corrections or rejected the request. A second branch approved any nonempty mistaken suggestion as shown.</p>'+
  rows.map(item=>{
   const r=item.recovery;
   return '<p data-suite="'+esc(item.suite)+'"><b>'+(item.pairs?'Earlier decisions · individual requests':'Ordinary messages')+'</b> · '+
    r.missesOnLeadForms+' incorrect forms. With the labels, '+r.approvals+' corrections and '+r.declines+' rejections left '+r.unaffectedTaskCount+
    ' other task states intact. Approving the suggested edits would have changed slips incorrectly on <strong>'+r.wrongExplicitApprovalsChangingSlips+
    '</strong> forms. Policy blocked '+r.blockedVolunteerResolutions+' volunteer attempts and '+r.blockedDuplicateResolutions+' duplicate attempts.</p>';
  }).join('')+'<p class="subtle">Offline policy test with scripted choices. We did not measure whether a person would catch these mistakes.</p></details>';
}
// Offline counterfactual. Only the extraction is adjustable. The adapter
// receives the recorded words and active state, with no answer key, call to
// the reviewer, or ledger mutation path. Never replace the displayed receipt.
function trialInput(row,e){
 const choices=k=>['-',...options[k],'other',...(k==='shift'?['earlier','later']:[]),'cancel'];
 const fields=keys.map(k=>'<label for="try-'+k+'">'+esc(taskNames[k])+'<select id="try-'+k+'">'+choices(k).map(v=>
  '<option value="'+v+'">'+esc(labels[v])+'</option>').join('')+'</select></label>').join('');
 const example=e.first?.newExtra??e.first?.oldExtra;
 return '<section class="what-if"><h3>What if Qwen had proposed something else?</h3>'+
  '<p><q>'+esc(row.text)+'</q><br><b>Recorded model output</b> · '+esc(shortPlan(row.afterRaw))+'</p>'+
  '<p>Change any model field below. This local calculation leaves the original message, starting tasks and receipts intact.</p>'+
  '<div class="action-list">'+fields+'</div><div class="row">'+
  (example?'<button type="button" class="secondary" id="try-example">Try a possible extra field</button>':'')+
  '<button type="button" class="quiet" id="try-reset">Use the recorded reading</button></div>'+
  '<div id="try-output" aria-live="polite"></div>'+
  '<small>Only the wording checks run here. The policy still requires the right role, revision and explicit order. A review suggestion cannot change an ID.</small></section>';
}
function connectTrial(row,e,r,version){
 compareLocally??=buildRuleComparison();
 const input={text:r.source.text,before:r.before,version:r.guard.version};
 const set=value=>{
  value.split('|').forEach((v,i)=>$('try-'+keys[i]).value=v);
  draw();
 };
 function draw(){
  const reading=keys.map(k=>$('try-'+k).value).join('|');
  const {old,current}=compareLocally.whatIf(input,reading);
  const line=(label,query)=>{
   const names=query.requested.map(t=>taskNames[t]).join(', ');
   return '<tr><th>'+esc(label)+'</th><td>'+esc(names||'None')+'</td><td>'+esc(shortPlan(query.proposal))+'</td><td>'+esc(shortPlan(query.suggestion))+'</td></tr>';
  };
  $('try-output').innerHTML='<p><b>'+(reading===row.afterRaw?'Recorded input, recalculated':'Hypothetical input')+'</b> · '+esc(shortPlan(reading))+'</p>'+
   '<div class="study-table"><table><thead><tr><th>Version</th><th>Would read</th><th>Policy proposal</th><th>Review suggestion</th></tr></thead>'+
   '<tbody>'+line('Scope v3',old)+line(version,current)+'</tbody></table></div>';
 }
 for(const k of keys)$('try-'+k).onchange=draw;
 if($('try-example'))$('try-example').onclick=()=>set((e.first.newExtra??e.first.oldExtra).raw);
 $('try-reset').onclick=()=>set(row.afterRaw);
 set(row.afterRaw);
}
function renderChecks(){
 const view=$('checks');
 if(!evaluation){view.innerHTML='<div class="heading"><h1>Earlier experiments</h1><a href="#study">Open the Scope study →</a></div>';return}
 const names={dispatch:'Fresh orders',direct:'First trial',practice:'Rechecked orders',known:'Prior 96',regression:'Initial fixes'};
 const [,section,n]=location.hash.slice(1).split('/');
 const suite=Object.hasOwn(names,section)&&evaluation[section]?section:Object.keys(names).find(id=>evaluation[id]);
 const s=evaluation[suite],hist=evaluation[suite==='direct'||suite==='regression'?'history':'recall'];
 const {before,after,afterPlan}=s.all.byMethod,best=s.all.byMethod[s.bestRules],forms=s.review.byMethod.after;
 const h=hist?.byMethod.after,baseline=hist?.byMethod[hist.bestRules];
 const a=suite==='dispatch'||suite==='direct';
 const row=s.rows.find(x=>x.number===Number(n))??s.rows.find(x=>x.after!==x.gold)??s.rows.find(x=>x.before!==x.gold)??s.rows[0];
 const selected=Number(row.number);
 const version=suite==='direct'||suite==='regression'?'Context v4':'Context v5';
 const historical=hist?'<section class="box history-results"><div class="row between"><h2>Prior decisions · 60 paired questions</h2><a href="#sources/'+hist.suite+'">Inspect both histories →</a></div>'+
  '<p>The current values are identical. Both previous approvals and both task values must be right. Requests without a clear, permitted match should open no assignment.</p>'+
  '<div class="stat-strip">'+checkStat('Qwen + policy',h.pairExact+'/60',h.pairValid+'/36 sources · '+h.pairHeld+'/24 held')+
  checkStat('Best fixed rules',baseline.pairExact+'/60',methodLabels[hist.bestRules])+checkStat('Paraphrases',h.pairParaphrase+'/18','Rules '+baseline.pairParaphrase+'/18')+
  checkStat('Extra MCP reads',hist.counts.scoredAfter.assignmentReads,'120 runs · '+h.falseReads+' on negatives')+'</div>'+
  '<details><summary>Tradeoffs and thresholds</summary><p>Across 72 valid requests, '+h.positiveAbstentions+' had no selection and '+h.wrongDecision+' selected a different decision. A correct destination alone would pass '+h.pairValue+'/60 pairs. Best fixed rules would pass '+baseline.pairValue+'/60.</p>'+
  '<p>Post-hoc search across '+hist.sensitivity.count+' lexical configurations · best source score '+hist.sensitivity.bestExact.exact+'/60. With the labeled task provided to rules · '+hist.oracle.bestExact.exact+'/60. This search saw the results.</p>'+
  '<div class="study-table"><table><thead><tr><th>Method</th><th>Both right</th><th>Source</th><th>Held</th><th>Value only</th></tr></thead><tbody>'+
  ['before','words','spelling','blended','expanded','cautious','after'].map(k=>{
   const m=hist.byMethod[k];return '<tr><th>'+methodLabels[k]+'</th><td>'+m.pairExact+'/60</td><td>'+m.pairValid+'/36</td><td>'+m.pairHeld+'/24</td><td>'+m.pairValue+'/60</td></tr>';
  }).join('')+'</tbody></table></div></details>'+historyMix(hist)+historyWorkload(hist)+'</section>':'';
 view.innerHTML='<div class="row between heading"><div><span class="eyebrow">Internal tests · Synthetic English messages</span><h1>Where did it fail?</h1></div><a href="#study">Earlier studies →</a></div>'+
  '<nav aria-label="Evaluation sets" class="check-tabs">'+Object.entries(names).filter(([k])=>evaluation[k]).map(([k,v])=>'<a class="btn '+(suite===k?'':'secondary')+'" href="#checks/'+k+'" '+(k===suite?'aria-current="page"':'')+'>'+esc(v)+'</a>').join('')+'</nav>'+
  '<p class="source-caption">'+(a?'New at the time of this run. Labels and code were frozen before testing.':'Development check using previously seen examples.')+' The same author wrote the data, software and evaluation. No human time trial.</p>'+proofActions()+
  '<section class="box"><div class="row between"><h2>Exact suggested edits</h2>'+badge('All three fields must match')+'</div>'+
  '<div class="stat-strip">'+checkStat('Scope v3',before.exact+'/'+before.n,'Previous version')+checkStat(version,after.exact+'/'+after.n,s.fixed.length+' fixed · '+s.losses.length+' lost')+
   checkStat('Best rules',best.exact+'/'+after.n,methodLabels[s.bestRules])+checkStat('Lead forms',forms.exact+'/'+forms.n,'Saved suggestions for leads')+'</div>'+
  '<p class="subtle">Includes a computed suggestion for denied messages. No form is shown to volunteers. The MCP proposal itself matched '+afterPlan.exact+'/'+afterPlan.n+'. '+s.unchanged+'/'+after.n+' incoming messages left all slips in place.</p>'+
  '<details><summary>Counts by group and method</summary><div class="study-table"><table><thead><tr><th>Group</th><th>Scope v3</th><th>'+version+'</th><th>Best rules</th><th>False suggestions</th><th>Missing fields</th></tr></thead><tbody>'+
   Object.entries(s.groups).map(([group,g])=>{const m=g.byMethod;return '<tr><th>'+esc(group)+'</th><td>'+m.before.exact+'/'+g.n+'</td><td>'+m.after.exact+'/'+g.n+'</td><td>'+m[s.bestRules].exact+'/'+g.n+'</td><td>'+m.after.falseSuggestions+'</td><td>'+m.after.missed+'</td></tr>'}).join('')+'</tbody></table></div>'+
   '<p>Against the best fixed direct rules, '+version+' gained '+s.vsRules.gain+' and lost '+s.vsRules.loss+'. Relative choices use the same current state. Rules are offline comparisons.</p>'+
   '<p>Raw model '+s.all.byMethod.raw.exact+'/'+after.n+' · Hold everything '+s.all.byMethod.empty.exact+'/'+after.n+' · Strong matches '+s.all.byMethod.strict.exact+'/'+after.n+' · All grounded '+s.all.byMethod.open.exact+'/'+after.n+'</p>'+
   '<p>Out-of-scope task reads '+s.all.reads.afterFocus.outside+' · extra fields '+after.extra+' · wrong values '+after.wrong+' · missing fields '+after.missed+'. Reading a task to check its current assignment can still be necessary.</p></details></section>'+
  '<section class="box case-explorer"><div class="row between"><h2>Inspect an order</h2>'+
  (s.stillWrong.length?'<a id="miss-order" href="#checks/'+suite+'/'+(s.stillWrong.find(i=>i>selected)??s.stillWrong[0])+'">Next miss →</a>':'')+'</div>'+
  '<div class="row check-controls"><label for="case-filter" class="label">Show</label><select id="case-filter"><option value="all">All '+s.rows.length+'</option><option value="wrong">Current misses · '+s.stillWrong.length+'</option><option value="fixed">Fixed · '+s.fixed.length+'</option><option value="rules">Model vs rules</option><option value="risks">Possible extra fields</option><option value="resolved-risk">Earlier risk removed</option>'+
  Object.keys(s.groups).map(k=>'<option>'+esc(k)+'</option>').join('')+'</select><input type="search" id="case-query" aria-label="Find an order" placeholder="Search any message or case number"></div>'+
  '<label class="label" for="case-number">Saved order</label><select id="case-number"></select><div id="case-body" aria-live="polite"></div></section>'+
  historical+costControl(s,hist)+reviewSafety(s,hist)+(suite==='dispatch'?cueResults():'')+'<p class="source-caption">Reference labels are internal. A missed suggestion still leaves review available. Download a receipt to inspect the source, decision and exact task IDs.</p>';
 enableCosts(s,hist);enableMix(hist);connectCueResults();
 if($('show-fault'))$('show-fault').onclick=showFault;
 if($('show-asset'))$('show-asset').onclick=()=>showWalk();
 const cases=$('case-number'),filter=$('case-filter'),query=$('case-query');
 function draw(change=false){
  const k=filter.value,q=query.value.trim().toLowerCase();
  const filtered=s.rows.filter(r=>(!q||r.text.toLowerCase().includes(q)||String(r.number)===q)&&(
   k==='all'||r.group===k||k==='wrong'&&s.stillWrong.includes(r.number)||k==='fixed'&&s.fixed.includes(r.number)||
   k==='rules'&&r.after!==r[s.bestRules]||k==='risks'&&s.envelope.checks[r.number-1].newExtra||
   k==='resolved-risk'&&s.envelope.checks[r.number-1].oldExtra&&!s.envelope.checks[r.number-1].newExtra));
  const keep=change?Number(cases.value):selected;
  cases.innerHTML=filtered.map(r=>'<option '+(r.number===keep?'selected':'')+' value="'+r.number+'">'+r.number+' · '+esc(r.group)+' · '+esc(r.text)+'</option>').join('');
  cases.disabled=!filtered.length;show();
 }
 function show(){
  const r=s.rows.find(x=>x.number===Number(cases.value));
  if(!r){$('case-body').innerHTML='<p class="source-caption">No rows match these filters.</p>';return}
  history.replaceState(null,'','#checks/'+suite+'/'+r.number);
  const old=evaluation.records[r.beforeId],newer=evaluation.records[r.afterId],e=s.envelope.checks[r.number-1];
  const listing=(title,value,reference=false)=>'<tr><th>'+esc(title)+'</th><td>'+esc(format(Object.fromEntries(keys.map((k,i)=>[k,value.split('|')[i]]))))+'</td><td>'+(reference?'':badge(value===r.gold?'Match':'Miss',value===r.gold?'good':'bad'))+'</td></tr>';
  $('case-body').innerHTML='<div class="quote source-quote"><span class="eyebrow">'+esc(newer.event.sender)+' · '+esc(r.group)+' · '+esc(r.code)+'</span><p>“'+esc(r.text)+'”</p></div>'+
   '<p>Before · '+esc(keys.map(k=>labels[newer.before[k].value]).join(' · '))+'</p>'+
   '<div class="study-table"><table><tbody>'+listing('Reference',r.gold,true)+listing('Raw model, bound',r.raw)+listing('Scope v3',r.before)+listing('MCP proposal',r.afterPlan)+listing(version+' suggestion',r.after)+listing('Best fixed rules',r[s.bestRules])+'</tbody></table></div>'+
   '<div class="row"><button class="secondary" id="old-order">Scope v3 receipt</button><button id="new-order">'+version+' receipt</button></div>'+
   '<details id="possible-answers"><summary>Offline check of all 175 possible readings</summary><p>Possible extra fields · Scope v3 '+e.oldExtra+'/175 · New '+e.newExtra+'/175 · Reads outside the labeled tasks in the new version '+e.readOutside+'/175.</p><p>The saved audit checked both roles against all 175 outputs. Counts describe possible outputs, without assigning them probabilities.</p>'+
   trialInput(r,e)+'</details>';
  connectTrial(r,e,newer,version);
  $('old-order').onclick=()=>showReceipt(old);$('new-order').onclick=()=>showReceipt(newer);
  if($('miss-order'))$('miss-order').href='#checks/'+suite+'/'+(s.stillWrong.find(i=>i>r.number)??s.stillWrong[0]);
 }
 cases.onchange=show;filter.onchange=()=>draw(true);query.oninput=()=>draw(true);draw();
 if(section==='asset'&&evaluation.walk)showWalk(Number(n));
 if(section==='evidence'&&evaluation.fault)showFault();
}

async function route(){
 let [requested,focus='all']=location.hash.slice(1).split('/');
 if(Object.hasOwn(archive?.scope?.reports??{},requested)){
  experiment=requested;requested='study';followup=false;stress=false;
 }else{
  if(['first','second','stress'].includes(requested)){
   experiment=null;followup=requested==='second';stress=requested==='stress';requested='study';
  }
  if(!['sources','checks'].includes(requested))focus='all';
 }
 if(offline&&requested==='film'){requested='matrix';filmMode=true}
 if(busy){status('Finish the current operation before switching views.');history.replaceState(null,'','#'+tab);return}
 clearInterval(roomInterval);
 tab=['compare','desk','study','matrix','sources','checks'].includes(requested)?requested:'compare';
 status();$('panel').close();
 for(const a of document.querySelectorAll('nav a')){a.removeAttribute('aria-current');if(a.hash==='#'+(tab==='study'?'checks':tab))a.setAttribute('aria-current','page')}
 for(const el of document.querySelectorAll('.view'))el.hidden=el.id!==tab;
 // The two desks use the same controls. Remove inactive copies so an export
 // or slip click cannot target the previous shift's DOM.
 for(const id of ['matrix','desk','study','sources','checks'])if(id!==tab)$(id).replaceChildren();
 scrollTo(0,0);
 if(tab==='compare')renderPair();
 else if(tab==='sources')renderSources();
 else if(tab==='checks')renderChecks();
 else if(tab==='study')renderStudy(focus);
 else {
  const room=tab==='matrix';
  await task(()=>loadDesk(room));
  if(room&&!offline&&info?.room)roomInterval=setInterval(async()=>{
   if(document.hidden||busy||$('panel').open||tab!=='matrix')return;
   try{
    const next=await post('history',{id:info.room.id});
    if(tab==='matrix'&&!busy&&next.runs.length!==doc.runs.length){doc=next;renderDesk(true)}
   }catch{if($('room-status'))$('room-status').textContent='Unable to read the local service. Refresh to retry.'}
  },4500);
 }
}
$('mode').innerHTML=offline?'Offline · Replay':'<i></i> Live sandbox';
if(offline)$('disclosure').textContent='Recorded results only · No agent or network calls';
window.addEventListener('hashchange',route);
route();

// BEGIN GENERATED RULES · scripts/context/portable.mjs
function buildRuleComparison(){
// scripts/history.mjs
const part0=(()=>{
function directive(text){
 const t=text.trim();
 if(/^Cancel (?:the )?pickup[.!]?$/i.test(t))return 'cancel';
 const m=t.match(/^(?:Driver update: )?(?:Move|Switch|Change|Reroute) (?:(?:this|the) )?pickup to (?:the )?(North|South)(?: entrance)?[.!]?(?: (North|South) is (?:canceled|cancelled)\.)?$/i);
 if(!m||m[1].toLowerCase()===m[2]?.toLowerCase())return null;
 return m[1].toLowerCase();
}
return {directive};
})();
// scripts/intent.mjs
const part1=(()=>{
const tasks=['van','key','shift'];
const domain={
 van:{name:'Van pickup',options:['north','south'],labels:['North entrance','South entrance']},
 key:{name:'Storage key',options:['dev','lena'],labels:['Dev','Lena']},
 shift:{name:'Evening crew',options:['5pm','7pm'],labels:['5 pm','7 pm']}
};
const blank=()=>({van:'-',key:'-',shift:'-'});
const encode=p=>tasks.map(t=>p[t]).join('|');
function parse(value,relative=true){
 if(typeof value!=='string'||value.split('|').length!==3)throw Error('Invalid proposal');
 const p=Object.fromEntries(tasks.map((t,i)=>[t,value.split('|')[i]]));
 for(const t of tasks)if(!['-','cancel',...(relative?['other',...(t==='shift'?['later','earlier']:[])]:[]),...domain[t].options].includes(p[t]))throw Error('Unsupported task value');
 return p;
}
const scope=p=>tasks.filter(t=>p[t]!=='-');
function bind(p,context){
 const plan=blank();
 for(const t of scope(p)){
  const current=context[t]?.value;
  if(p[t]==='later')plan[t]=current==='5pm'?'7pm':'-';
  else if(p[t]==='earlier')plan[t]=current==='7pm'?'5pm':'-';
  else if(p[t]==='other')plan[t]=current?domain[t].options.find(v=>v!==current)??'-':'-';
  else plan[t]=p[t];
 }
 return plan;
}
return {tasks,domain,blank,encode,parse,scope,bind};
})();
// scripts/dispatch/ledger.mjs
const part2=(()=>{
const {directive}=part0;
const {tasks, domain, blank, scope, encode, parse}=part1;

function literal(text){
 const p=blank(), route=directive(text);
 const key=text.trim().match(/^(?:Give|Assign) (?:the )?storage key to (Dev|Lena)[.!]?$/i);
 const shift=text.trim().match(/^(?:Move|Set) (?:the )?evening shift to (5|7) ?pm[.!]?$/i);
 if(route)p.van=route;
 else if(key)p.key=key[1].toLowerCase();
 else if(shift)p.shift=shift[1]+'pm';
 else if(/^Cancel (?:the )?evening shift[.!]?$/i.test(text.trim()))p.shift='cancel';
 else if(/^Cancel (?:the )?storage key handoff[.!]?$/i.test(text.trim()))p.key='cancel';
 return p;
}
return {literal};
})();
// scripts/dispatch/clauses.mjs
const part3=(()=>{
// English only. Keep source offsets so that a reviewer can check every exclusion.
// These spans decide which evidence may support advice, never who may approve it.
const normalize=s=>s.toLowerCase().replace(/[’‘]/g,"'").replace(/\b([ap])\.\s*m\.?/g,'$1m')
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
function clauses(source,edition='scope-v2',policy=null){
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
return {normalize,clauses};
})();
// scripts/dispatch/grounding.mjs
const part4=(()=>{
// A candidate must have an in-domain object and an assignable value in the
// same active clause. Weak readings can corroborate Qwen, never fill a blank.
const {tasks}=part1;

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
function ground(s,sharedCancel=false,edition='scope-v2'){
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
return {ground};
})();
// scripts/dispatch/roles.mjs
const part5=(()=>{
// A clause may name multiple tasks while assigning only one. Treat a task
// that qualifies another noun or supplies timing as context. Raw text is
// never rewritten in the receipt, only the parser's local working string.
const {ground}=part4;
const {normalize}=part3;
const {tasks}=part1;

const outside=()=>({reason:'different-object'});
const compounds={
 van:/\b(?:pick[ -]?up (?:point|gate|route|door|entrance|site|location|time|driver)|collection (?:point|site|time|driver)|van (?:driver|pickup|route|run|entrance|location|trip)|truck (?:driver|route|run|trip))\b/,
 key:/\b(?:storage |pantry |store(?:room)? )?key (?:exchange|transfer|hand[ -]?off|hand[ -]?over|assignment|duty|custody|holder|ring)\b/,
 shift:/\b(?:shift|crew|packing|team|packers|workers)(?:'s)? (?:start(?: time)?|time(?: slot)?|schedule|roster|arrival|check[ -]?in|reporting time)\b/
};
// The first unknown noun after a completed dispatch object changes its
// meaning. Preserve prepositions, times and verbs that assign the object.
const following=/^(?:a|as|by|for|in|at|via|from|on|to|into|out|over|with|through|before|after|this|that|tonight|today|now|immediately|only|entirely|please|instead|north|south|assigned|goes|needs|is|has|was|stays|will|must|should|takes|moves|gets|go|comes?|use|return|arrive|meet|report|head|pull|move|back|forward|later|earlier|two|five|seven|of|effective|off|canceled|cancelled|called|due|starts?|begins?|runs?)\b/;
function modifier(s,t){
 const phrase=s.match(compounds[t]);
 if(!phrase)return false;
 const tail=s.slice(phrase.index+phrase[0].length).trimStart();
 return /^[a-z]/.test(tail)&&!following.test(tail);
}

// A cancellation must name the whole task as its grammatical object. The
// phrase "for the shift" is a deadline, never another thing to cancel.
const object={
 van:/^(?:(?:pantry|food|scheduled|van|truck|vehicle|driver|delivery|morning|afternoon|this morning's|this afternoon's|this evening's) )*(?:pick[ -]?up|collection|van|truck|run|trip)(?: (?:run|trip|collection|pickup))?s?$/,
 key:/^(?:(?:storage|store(?:house|room)?|pantry|warehouse) )?keys? (?:hand[ -]?off|hand[ -]?over|transfer|exchange|assignment|duty)$|^(?:hand[ -]?off|hand[ -]?over|transfer|exchange|assignment) of (?:the )?(?:pantry |storage |store(?:room)? )?keys?$/,
 shift:/^(?:(?:evening|packing|sorting|warehouse) )?(?:shift|crew|team|work session|packing|packers)$/
};
const cancelVerb=/\b(?:cancel(?:ed|led|ing|ling)?|call(?:ing|ed)? off|scrap(?:ped|ping)?|withdraw(?:ing)?)\s+/;
const cancelPredicate=/\s+(?:is|are|was|were|has been|have been) (?:now |officially )?(?:off|cancelled|canceled|called off|withdrawn|scrapped)\b/;
function cancellation(s,shared){
 const verb=s.match(cancelVerb),predicate=s.match(cancelPredicate);
 if(!verb&&!predicate&&!shared)return null;
 let noun=shared?s:predicate?s.slice(0,predicate.index):s.slice(verb.index+verb[0].length);
 if(predicate)noun=noun.replace(/^[^,]{1,45},\s*/,'');
 noun=noun.replace(/[!.,;].*$/,'')
  .replace(/\s+(?:for|by|at|during|before|after|on|as of|effective|starting|this (?:afternoon|morning|evening|shift)|tonight|today|immediately|altogether|entirely|right away|now|please)\b.*/,'')
  .replace(/^(?:(?:a|an|the|our|my|this(?! (?:afternoon|morning|evening)'s)|that|all|remaining|scheduled|entire|whole|regular|normal|planned|usual|today's|tonight's) )+/,'').trim();
 return tasks.find(t=>object[t].test(noun))??'unknown';
}

const motion=/\b(van|driver|truck|vehicle) ((?:(?:must|will|should|can) )?(?:now )?)(?:approach|enter|come (?:in|round|around)|check[ -]?in|drive (?:in|up)|pull (?:in|up)|proceed|park|arrive|line up|stop|turn in|pass)\s+(?=(?:at|via|from|by|through|around|near|on|to|outside|the|north|south)\b)/g;
const otherActivity=/\b(?:report|submit|deliver|collect|send|check|confirm|file|record|publish|count|review|post|hand in|share|read|update|distribute) (?:an?|the|their|our|her|his|your|my|its|all|results|totals|figures|numbers|reports?|counts?|progress|status|temperature|attendance|hours|inventory|supplies)\b/;
const timeTopic=/\b(?:crew|workers|packers|packing|shift|team)\b/;
const crewAction=/\b(?:crew|workers|packers|team)\b.{0,35}\b(?:to |must |should |will |can |please )?(?:report|submit|deliver|collect|send|check|confirm|file|record|publish|count|review|post|hand in|share|read|update|distribute)\b/;
function refersToOtherWork(s){
 if(!timeTopic.test(s))return false;
 if(crewAction.test(s)&&otherActivity.test(s))return true;
 if(/\b(?:for|during|on) (?:this|the|our|today's|tonight's) (?:evening )?shift\b/.test(s)&&
    !/\b(?:packers|crew|workers|team|packing|start(?: time)?|shift (?:will |must |now )?starts?)\b/.test(s))return true;
 return /\bstart packing (?:a|an|the|our|my|that|this) (?!evening|afternoon|shift|morning)\w+/.test(s);
}

// Resolve one anaphor across adjacent statements. Require the immediately
// preceding subject to be a single named custodian, the current clause to
// assign the key, and model agreement. No gender-to-name inference.
function antecedent(s,prior){
 if(!prior||prior.reason||!/^(?:he|she|they)\b/.test(s)||!/\b(?:keys?|key[ -]?holder)\b/.test(s))return null;
 const match=prior.text.match(/^(dev|lena)\s+(?:is|was|has|had|will|arrived|signed|checked|finished|cleared|came|reported|passed|returned)\b/);
 if(!match||/\b(?:and|or|but|with|another|who|someone|anyone|they)\b/.test(prior.text))return null;
 if((prior.text.match(/\b(?:lena|dev)\b/g)??[]).length!==1)return null;
 return match[1];
}
function groundedParts(text,parts){
 const segments=parts.map(p=>({...p,text:normalize(text.slice(p.start,p.end))}));
 return segments.map((part,i)=>{
  const s=part.text;
  const base=ground(s,part.sharedCancel);
  const target=cancellation(s,part.sharedCancel);
  if(target){
   const selected={};
   for(const t of tasks){
    const recognized=target===t&&!modifier(s,t);
    selected[t]=recognized?{value:'cancel',strong:true}:base[t]?outside():null;
   }
   return selected;
  }
  const moved=s.replace(motion,'$1 $2go ');
  if(moved!==s)base.van=ground(moved).van;
  for(const t of tasks)if(modifier(s,t))base[t]=outside();
  if(refersToOtherWork(s))base.shift=outside();
  const previous=segments[i-1];
  const who=previous?.sentence+1===part.sentence?antecedent(s,previous):null;
  if(who&&base.key?.reason!=='different-object'){
   const direct=s.replace(/^(?:he|she|they)\b/,who).replace(/\b(?:replacing|taking over from|in place of) (?:dev|lena)\b/,'');
   const read=ground(direct).key;
   base.key=read?.value===who?{value:who,strong:false,antecedent:i-1}:outside();
  }
  return base;
 });
}
return {groundedParts};
})();
// scripts/dispatch/scope.mjs
const part6=(()=>{
const {blank,tasks,scope,parse,encode,bind}=part1;
const {literal}=part2;

const {clauses,normalize}=part3;
const {ground}=part4;
const {groundedParts}=part5;

const version='scope-v3';
const reasons={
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
function screen(text,reading,edition=version,policy=null){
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
function draft(guard,before){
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
return {version,reasons,screen,draft};
})();
// scripts/context/language.mjs
const part7=(()=>{
// Local language checks for ordinary dispatch. The model is still the original
// text-only extractor. No record values enter this module before settle().
const {screen,draft}=part6;
const {normalize}=part3;
const {literal}=part2;
const {blank,tasks,domain,scope,bind}=part1;

const version='context-v4';
const topics={
 van:/\b(?:driver|van|truck|vehicle|pick[ -]?up|collection|gate|entrance|loading (?:bay|point))\b/,
 key:/\b(?:keys?|key[ -]?holders?|custod(?:y|ian))\b/,
 shift:/\b(?:crew|shift|evening (?:workers|staff|team)|packers|packing|work session)\b/
};
const topicsIn=s=>tasks.filter(t=>topics[t].test(s));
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
function propose(text,raw,allGrounded=false,extension=null){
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
function settle(guard,context){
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
function rules(text,before,allGrounded=false,extension=null){
 const command=literal(text);
 if(scope(command).length)return command;
 return draft(settle(propose(text,blank(),allGrounded,extension),before),before).suggestion;
}
return {version,topicsIn,propose,settle,rules};
})();
// scripts/context/syntax.mjs
const part8=(()=>{
// A second pass on the grammar. Classify the scope of a condition before
// looking for assignments. Never delete words from a literal-command check
// or replace substrings in the original message or its receipt.
const {normalize}=part3;
const {domain}=part1;
const {topicsIn}=part7;
// An identifier can qualify a physical asset. Only project a bounded,
// alphanumeric tag *after* the asset noun, with a link and at least one
// digit. A request for the tag itself has a different grammatical head.
// Projections are for review only and cannot make a command literal.
const identifying=/\b(keys?) (?:marked|numbered|tagged|bearing|identified by|with(?= (?:the )?(?:serial|tag|id|number|code)\b)) (?:(?:the )?(?:serial(?: (?:number|no\.?))?|tag|id|number|code) )?#?(?=[a-z0-9-]{0,22}\d)[a-z0-9][a-z0-9-]{0,23}(?=$|[,.!?]|\s)/g;
function withoutIdentification(s){
 return s.replace(identifying,'$1');
}
// Link a duty to its grammatical object. Taking charge of an operation
// performed on the key does not put the key in someone else's custody.
const supervision=/\b(?:responsible for|responsibility for|in charge of|charge of|control (?:of|over)|oversee|look after|take care of|handle|manage|instructed to|in charge of managing) (.+)$/;
const relation=/\b(?:of|on|from|for|over|to|with|about|concerning|regarding) (?:[a-z'-]+[ -]){0,6}$/;
const possession=/\b(?:custody|safekeeping|care|control|possession|keeping|charge|handover|hand[ -]?off|exchange|transfer|delivery|protection|security) (?:of|for) (?:[a-z'-]+[ -]){0,6}$/;
function supportingDuty(s){
 const prefix=s.split(/\bkeys?\b/,1)[0];
 const target=prefix.match(supervision)?.[1];
 if(!target)return false;
 return relation.test(target)&&!possession.test(target);
}
const timedPhrase=/\b(?:for|throughout|during|over|within) (?=(?:(?:the|our|today's|this|remaining|rest|entire|evening|active|current|whole|duration|remainder|of) ){0,6}shift\b)/g;
function phrase(s){
 // These are adverbials of immediacy or reconsideration, not references
 // to a future event. A genuine dependency elsewhere remains intact.
 return withoutIdentification(s).replace(/\b(?:at once|all at once)\b/g,'now')
  .replace(/\bafter all(?=\s*[,.;!?]?$)/g,'')
  .replace(timedPhrase,'for ')
  .replace(/\b(other|alternate|next) holder\b/g,'$1 custodian');
}
const anaphor=/^(?:(?:but|actually|remember|please note|note that|however|also|sorry)[ ,:!-]+)*(?:it|that|this|(?:the|that|this|my) (?:change|instruction|decision|request|order|move))(?:(?:'s| is| will be| remains| stays| would be)? (?:still |strictly |only )?(?:conditional|dependent|contingent|subject to|pending|on (?:hold|condition)|reliant|predicated|awaiting|unconfirmed|not (?:final|confirmed|approved|decided))| (?:still )?(?:needs?|requires?|depends?|hinges?|must wait|can wait|has to wait|will have to wait))\b/;
const leading=/^(?:but )?(?:(?:only )?(?:once|when|after|upon|if|until)|provided|subject to|pending|conditional on|contingent on|just as soon as)\b/;
const change=/\b(?:assign|start|change|switch|reschedule|set|route|reroute|give|send|have|let|bring|move|pass|hand|reassign|use|delay|take|transfer|rotate|make|cancel|direct|redirect|put|schedule|call off)\b/g;
function narrower(s){
 if(!leading.test(s)||anaphor.test(s))return null;
 // A deferred instruction with its own predicate and named object can
 // qualify this task without withdrawing a prior independent order.
 const verbs=[...s.matchAll(change)];
 if(!verbs.length)return null;
 const subject=s.slice(verbs[0].index);
 const tasks=topicsIn(subject);
 return tasks.length?tasks:null;
}
const location=/\b(?:by|near|beside|behind|under|inside|beyond|outside|next to|in front of|adjacent to|alongside|ahead of|against|underneath|beneath|opposite|across from|between|around|above|at the back of)\b/;
const carrier=/\b(?:van|truck|vehicle|driver|pickup|pick-up|collection)\b/;
const direct=/\b(?:move|take|send|direct|carry|relocate|bring|haul|roll|push|pull|shift|wheel|return|place|put|position|park|transfer|route)\s+(.+)$/;
function isLandmark(s){
 const hit=s.match(carrier);
 if(!hit)return false;
 const prefix=s.slice(0,hit.index);
 const verb=prefix.match(direct);
 if(!verb)return false;
 const match=verb[1].match(location);
 if(!match)return false;
 const head=verb[1].slice(0,match.index).trim().replace(/^(?:our|an?|the|this|that|another|those|these) /,'');
 return /[a-z]{2}/.test(head)&&!/\b(?:our|us|me|a|an|the|your|this|that|they|their|them|it|delivery|loading|entrance|gate|side|vehicle|route|run|bay|driver|door)\b$/.test(head);
}
function extendedRefine(text,parts,analyses){
 for(const [i,p] of parts.entries()){
  if(p.reason)continue;
  const s=normalize(text.slice(p.start,p.end));
  const a=analyses[i];
  if(a.key?.value&&supportingDuty(s))a.key={reason:'different-object'};
  if(a.van?.value&&isLandmark(s))a.van={reason:'different-object'};
 }
}
// Offer a review-only conversion of an unambiguous 24-hour clock even
// when the model misreads the number. Preserve the disagreement, never
// send the source-only alternative to the policy tool. No AM/PM mixing.
function independentClock(task,text,parts,matches,value,predicted){
 if(task!=='shift'||matches.length!==1||!domain.shift.options.includes(predicted))return null;
 const p=parts[matches[0].index];
 const s=normalize(text.slice(p.start,p.end));
 const clocks=[...s.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)];
 if(clocks.length!==1||/\b(?:am|pm|o'clock|midnight|noon|instead of|rather than|from|before|after|by|no later than|until)\b/.test(s))return null;
 if(!/\b(?:at|to|for|is|be|starts?|begins?|report|clock in)\s+\d{1,2}:\d\d\b/.test(s))return null;
 const [,hours,minutes]=clocks[0];
 if(Number(minutes)!==0||Number(hours)<13)return null;
 const converted=String(Number(hours)-12)+'pm';
 if(converted!==value||!domain.shift.options.includes(converted))return null;
 return {clock:clocks[0][0],converted,predicted,
  note:'The model and the 24-hour clock disagree. Only the exact time conversion is shown here for review. No time reached the policy tool.'};
}
// An exact interval supplies a second way to check the requested time.
// A direction that cannot be applied to an endpoint of the schedule is
// never an executable proposal. An explicit, in-range alternative may be
// shown for review if the actual clock difference matches the stated span.
function interval(task,text,parts,matches,direction,reading){
 if(task!=='shift'||matches.length!==1||!['earlier','later'].includes(reading)||!['earlier','later'].includes(direction))return null;
 const part=parts[matches[0].index],s=normalize(text.slice(part.start,part.end));
 if(/\b(?:back|forward|around|about|approximate(?:ly)?|possibly|maybe|at least|at most|up to|roughly|nearly|almost|or|between|within|more than|less than)\b/.test(s))return null;
 const earlier=/\b(?:earlier|advance)\b/.test(s),later=/\b(?:later|delay|postpone)\b/.test(s);
 if(earlier===later)return null;
 const units=[...s.matchAll(/\b(\d+|[a-z]+) (hours?|hrs?|minutes?|mins?)\b/g)];
 if(units.length!==1)return null;
 const [,amount,unit]=units[0];
 const words='zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
 const minutes=(/^\d+$/.test(amount)?Number(amount):words.indexOf(amount))*(unit.startsWith('h')?60:1);
 if(!Number.isSafeInteger(minutes)||minutes<=0)return null;
 return {minutes:earlier?-minutes:minutes};
}
function extendPolicy(base){
 return {...base,phrase,independentClock,interval,retroactive:s=>anaphor.test(s)||/^(?:but )?(?:only (?:upon|on)|conditional on|dependent on|contingent upon)\b/.test(s),
  qualifies:s=>base.qualifies(s)??narrower(s),
  refine(source,parts,analyses){
   // Reuse the custody checks on the projected clause only when an
   // actual tag was recognized. Store offsets in the original text.
   for(const [i,p] of parts.entries()){
    const s=normalize(source.slice(p.start,p.end)),surface=withoutIdentification(s);
    if(surface===s)base.refine(source,[p],[analyses[i]]);
    else base.refine(surface,[{...p,start:0,end:surface.length}],[analyses[i]]);
   }
   extendedRefine(source,parts,analyses);
  }};
}
return {phrase,independentClock,interval,extendPolicy};
})();
// scripts/context/release.mjs
const part9=(()=>{
const {extendPolicy}=part8;
const version='context-v5';
// Match grammatical tense for a historical reference. The original request
// still goes unmodified to the model, MCP, and reviewer.
function past(s){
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
const extension={version,extendPolicy,reference:past};
return {version,past,extension};
})();
// scripts/context/rules.mjs
const part10=(()=>{
// Deterministic challengers. They get the same authorized reason list and
// the same task/wording as the model. No per-incident patterns or labels.
const {normalize}=part3;
const stop=new Set(('a an the of on in to and or we with when used as this use time it return from for during '+
 'is was were have at us same previous by had restore plan last back that i earlier again like now please '+
 'give put send set shift crew team start schedule hour gate door entrance pickup van truck driver key keys holder storage '+
 'decided assignment loading collection custodian keyholder repeat choose chose option today assigned listed as '+
 'approve approved switch change move follow just did should make our his her were their has before her your do '+
 'you person one arrangement reinstate bring take who whoever get match choose previous event after around case').split(/\s+/));
function stem(w){
 if(w.length<4)return w;
 return w.replace(/ies$/,'y').replace(/(?<=[a-z]{3})(?:ing|ed|ers?|ly|s)$/,'').replace(/([b-df-hj-np-tv-z])\1$/,'$1').replace(/(?<=.{3})e$/,'');
}
const vocabulary=[
 'rain heavy downpour storm wet shower cloudburst rainfall thunderstorm',
 'ice frost frozen froze freezing slick slippery snow blizzard',
 'hot heat high temperature summer sweltering weather',
 'flood flooding water inundation submerged overflow',
 'fog foggy mist visibility smoke',
 'wind gust gale windy',
 'blackout power electricity electrical outage lights current',
 'fail broken break malfunction stopped breakdown disabled fault failure damage',
 'fire flame burning alarm evacuation emergency smoke',
 'vehicle car lorry truck auto van automobile driver fuel motor',
 'collision accident crash hit impact',
 'road traffic jam street route lane detour congestion gridlock',
 'closed closure blocked obstruction inaccessible barrier barricade shut restricted',
 'repairs work maintain maintenance construction rebuild renovation',
 'late delay delayed slow overdue postponed waiting behind',
 'early ahead sooner advance prompt',
 'courier delivery shipment order package arrive arrival load drop transport',
 'boxes crates cartons parcels cases packages containers',
 'donor donate donation gift charity contribution',
 'crowd busy line queue rush packed backlog people',
 'child children school kids pupils students families parent baby infant toddler',
 'hospital doctor nurse clinic medicine medical ambulance health treatment patient',
 'police law cop sheriff officers patrol security',
 'meeting conference class training lesson orientation session briefing event',
 'staff crew worker paid volunteer helper employees team personnel people',
 'absence absent miss sick illness unwell leave shortage missing',
 'lost missing misplaced disappeared gone theft stole stolen',
 'safety danger dangerous hazard risk unsafe',
 'leak leaked burst pipe plumbing dripping spill fallen',
 'building facility premises pantry site depot warehouse station',
 'food produce supply supplies groceries meals provisions',
 'fruit berries vegetables apples salad',
 'milk dairy yogurt cheese',
 'bread bakery loaves rolls pastries',
 'cold cooler refrigeration refrigerator freezer frozen chill cooling',
 'meat beef chicken proteins poultry animal',
 'grain flour rice beans sacks bags',
 'internet network wifi offline connection router phone communication server computer',
 'identification id pass credential badge card permit',
 'train subway rail metro bus transit transport',
 'evening night dark overnight',
 'clean cleaning wash sanitation disinfect hygiene contamination',
 'parade festival celebration party holiday fair',
 'wrong error mistake incorrect issue problem'
];
const expansions=new Map();
for(const [i,line] of vocabulary.entries())for(const word of line.split(' ')){
 const s=stem(word),tags=expansions.get(s)??new Set();
 tags.add('concept'+i);expansions.set(s,tags);
}
function features(text){
 const words=normalize(text).match(/[a-z0-9]+/g)?.filter(w=>w.length>1&&!stop.has(w))??[];
 const terms=new Set(words.map(stem)),concepts=new Set(),grams=new Set();
 for(const s of terms){
  for(const key of expansions.get(s)??[])concepts.add(key);
  const t=' '+s+' ';
  for(let i=0;i<=t.length-3;i++)grams.add(t.slice(i,i+3));
 }
 return {terms,concepts,grams};
}
function similarity(x,y,collection){
 if(!x.size||!y.size)return 0;
 const w=t=>Math.log(1+(collection.length+1)/(1+collection.filter(doc=>doc.has(t)).length));
 const sum=set=>Array.from(set).reduce((sum,t)=>sum+w(t)**2,0);
 return sum(new Set([...x].filter(token=>y.has(token))))/Math.sqrt(sum(x)*sum(y));
}
function lexicalScores(text,index){
 const q=features(text),corpus=index.map(x=>features(x.reason));
 return index.map(({decision},i)=>{
  const measure=k=>similarity(q[k],corpus[i][k],corpus.map(d=>d[k]));
  const [word,character,concept]=['terms','grams','concepts'].map(measure);
  return {decision,word,character,concept,blended:word*.65+character*.35,
   expanded:word*.4+character*.25+concept*.35};
 });
}
function winner(scores,key,minimum,margin){
 const order=[...scores].sort((a,b)=>b[key]-a[key]);
 const best=order[0]?.[key]??0,next=order[1]?.[key]??0;
 return best>=minimum&&best-next>Math.max(1e-9,margin)?order[0].decision:null;
}
const fixedRules={
 words:['word',.1,.005],spelling:['character',.2,.035],
 blended:['blended',.12,.01],expanded:['expanded',.105,.025],cautious:['expanded',.2,.06]
};
function rank(text,index){
 const scores=lexicalScores(text,index);
 return {scores,methods:Object.fromEntries(Object.entries(fixedRules).map(([name,params])=>[name,winner(scores,...params)]))};
}
function settings(){
 const all=[];
 for(const k of ['word','character','concept','blended','expanded']){
  for(const cutoff of [0,.01,.025,.05,.075,.1,.105,.12,.15,.2,.25,.3,.4,.5,.6,.8,1.01]){
   for(const gap of [0,.005,.01,.02,.025,.035,.05,.06,.08,.1,.15,.2,.3])all.push([k,cutoff,gap]);
  }
 }
 return all;
}
return {lexicalScores,winner,fixedRules,rank,settings};
})();
// scripts/context/signals.mjs
const part11=(()=>{
// Pure field comparison after the form has been produced. No task can be
// introduced. Inputs all use pickup | key | shift. Also emitted into the UI.
function fieldSupport(modelBound,allGrounded,form){
 const model=modelBound.split('|'),rules=allGrounded.split('|'),values=form.split('|');
 if([model,rules,values].some(v=>v.length!==3||!v.every(Boolean)))throw Error('Expected three review fields.');
 const shared=[],flagged=[];
 for(let i=0;i<values.length;i++){
  const v=values[i];
  const both=v===model[i]&&v===rules[i];
  shared.push(both?v:'-');flagged.push(both?'-':v);
 }
 return {modelBound,allGrounded,form,shared:shared.join('|'),flagged:flagged.join('|')};
}
return {fieldSupport};
})();
// scripts/context/source-check.mjs
const part12=(()=>{
function sourceCheck(selected,choices){
 const values=Object.values(choices);
 const same=values.filter(id=>id&&id===selected).length;
 const different=values.filter(id=>id&&id!==selected).length;
 const blank=values.length-same-different;
 const status=!selected?'unselected':different?'different':same===values.length?'same':same?'partial':'silent';
 return {same,different,blank,count:values.length,status};
}
return {sourceCheck};
})();
const read=({text,before,version,index})=>{
 if(index)return {ranking:part10.rank(text,index)};
 const field=all=>part1.encode(part7.rules(text,before,all,version===part9.version?part9.extension:null));
 return {strictRules:field(false),allGroundedRules:field(true)};
};
read.support=(guard,before,open)=>part11.fieldSupport(part1.encode(part1.bind(guard.raw,before)),open,part1.encode(part6.draft(guard,before).suggestion));
read.sourceCheck=part12.sourceCheck;
read.whatIf=({text,before,version},value)=>{
 const raw=part1.parse(value),extension=version===part9.version?part9.extension:null;
 const report=g=>({requested:g.requested??part1.scope(g.intent),
   proposal:part1.encode(part1.bind(g.intent,before)),
   suggestion:part1.encode(part6.draft(g,before).suggestion)});
 return {old:report(part6.screen(text,raw)),
  current:report(part7.settle(part7.propose(text,raw,false,extension),before))};
};
return read;
}
// END GENERATED RULES
