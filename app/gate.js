'use strict'
const $=id=>document.getElementById(id)
const {data,gateway,model,codes}=JSON.parse($('data').textContent)
const R=data.history.runs,L=data.lookups.map(a=>a.result)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const pretty=s=>'<pre>'+esc(JSON.stringify(s,null,2))+'</pre>'
const connected=location.origin==='http://127.0.0.1:19777'&&document.documentElement.hasAttribute('data-local')
let step=0,pick=0,ended=false
function select(n,label,value,kind,caption,icon){
 return `<button class="choice" data-pick="${n}" aria-pressed="${n===pick}"><span class="person"><span class="circle ${n?'blue':''}">${icon}</span><span>${label}<span class="small">${caption}</span></span></span><span class="tag ${kind}">${value}</span></button>`
}
const receipt=(id,label)=>`<button class="link" data-trace="${id}">${label} ↗</button>`
const quote=i=>`<p class="quote">“${esc(R[i].event.text)}”</p>`
const next=(i,s)=>`<button class="primary" data-go="${i}">${s} →</button>`
function ticket(i,explain){
 const l=L[i],serial=l.id.split('@')[0]
 return `<aside class="board"><div class="line"><b>Driver’s screenshot</b><span class="eyebrow">QR check</span></div>
 <div class="ticket"><div class="line"><div><div class="eyebrow">Van pickup</div><div class="title">North gate</div><span class="mono">${serial}</span></div><div class="qr" title="${esc(l.id)}" aria-label="Recorded ID ${esc(l.id)}">${codes[l.id]}</div></div>
 <div class="tear"></div><div class="stamp ${l.usable?'good':'bad'}"><strong class="title">${l.usable?'✓':'×'} ${l.status}</strong><p>${explain}</p></div></div>
 <div class="note"><strong>Unchanged</strong> &nbsp; Dev has the key · Crew starts at 5 pm<br><button class="link" data-scan="${i}">See worker check ↗</button></div></aside>`
}
function scene(){
 document.querySelectorAll('[data-step]').forEach((b,i)=>b.setAttribute('aria-current',i===step))
 let title,desc,choices,board,actions
 if(step===0){
  title='Same message.<br><em>Who sent it?</em>'
  desc='A driver saved the North gate QR. Switch senders to see if it still works.'
  choices=quote(2)+R.slice(2,4).map((r,i)=>select(i,r.event.sender+' · '+r.event.role,i?'× Replaced':'✓ Valid',i?'bad':'good','Qwen suggests South',r.event.sender[0])).join('')
  actions=next(1,'Find an old approval')+receipt(pick+2,'4 tool calls')
  board=ticket(pick,pick?'Maya moved pickup to South. The original North code stopped working.':'Sofia can suggest a change. The driver still has permission to use North.')
 }else if(step===1){
  const current=pick?8:6,r=R[current],read=r.toolCalls.find(t=>t.name==='read_assignment')
  title='Which <em>closure?</em>'
  desc='Maya wants to reuse an old route. Two events blocked the road. Pick her wording.'
  choices=quote(current)+select(0,'Something blocked the way','2 matches','','Two events fit the request','?')+select(1,'Charity cycling event','1 match','good','One approval mentions a bike ride','✓')
  board=`<aside class="board"><div class="line"><b>OpenClaw</b><span class="eyebrow">${r.toolCalls.length} tool calls</span></div>
   <div class="paper"><div class="title">${read?'North, pending review':'Ask which event'}</div>
   ${r.toolCalls[1].result.reasons.map(a=>`<div class="record ${read?.args.decision===a.decision?'active':''}"><b>${a.decision} ${read?.args.decision===a.decision?' · MATCH':''}</b><br>${esc(a.reason)}</div>`).join('')}
   <span class="tag ${read?'good':''}">${read?'✓ read_assignment → E005 · North':'No assignment opened'}</span></div>
   <div class="note">${read?'The earlier North slip is still <strong>replaced</strong>. Maya must approve a new one.':'Qwen picked the market twice. Both records fit, so <strong>the route stayed South</strong>.'}</div></aside>`
  actions=pick?next(2,'See what Maya approved'):'<button class="primary" data-pick="1">Name the event →</button>'
  actions+=receipt(current,read?'See extra call':'See the two votes')
 }else{
  title=ended?'Pickup <em>canceled.</em>':'Back to <em>North.</em>'
  desc=ended?'Maya canceled pickup. Check either screenshot. The key and crew start are still valid.':'Maya approved North again. The driver has two screenshots for the same gate. Which one works?'
  choices=select(0,'Original screenshot','× Replaced','bad','North · van-9','1')+select(1,'New screenshot',ended?'× Revoked':'✓ Valid',ended?'bad':'good','North · van-15','2')
  const i=ended?(pick?5:6):(pick?2:3)
  board=ticket(i,pick?(ended?'Maya canceled the pickup. This code can no longer be used.':'This is the new permission Maya issued after checking the bike ride approval.'):'The move to South retired this ID. Returning to North never brings it back.')
  actions=ended?next(0,'Replay shift'):'<button class="primary" id="end">See cancellation →</button>'
  actions+=receipt(ended?10:9,ended?'Cancellation receipt':'Lead’s decision')
 }
 $('story').innerHTML=`<div class="grid"><div class="left"><h1>${title}</h1><p class="lede">${desc}</p>${choices}<div class="actions">${actions}</div></div>${board}</div>`
}
function go(n){step=n;pick=0;ended=false;scene()}
const modal=$('panel')
function openPanel(label,html){
 $('panelTitle').textContent=label;$('body').innerHTML=html
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
let download
function dl(value,name){
 download=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
 return '<button class="outline" id="download">Download JSON ↓</button>'
}
function idea(r){
 return Object.entries(r.guard?.raw||{}).filter(([,v])=>v!=='-').map(([k,v])=>k+' → '+v).join(', ')||'No ordinary proposal'
}
function showRecord(r,live=false){
 const id=r.openclaw?.runId, raw=id?model.find(m=>m.runId===id):null
 const source=r.toolCalls?.find(t=>t.name==='read_assignment')
 const calls=(r.toolCalls||[]).map((t,i)=>`<details ${t===source?'open':''}><summary>${i+1} &nbsp; ${esc(t.name)}</summary><div class="mono">${esc(r.openclaw.transcript.callIds[i])}</div>${pretty(t)}</details>`).join('')
 const info=source?'E005 returned North. The original QR was already replaced.':r.guard?.history?'No single approval was selected.':id?idea(r):'Manual decision'
 openPanel((live?'Local run':'Recorded shift')+' / '+r.event.sender+' · '+r.event.id,
 `<p class="quote">“${esc(r.event.text)}”</p><b>${id?'Qwen':'Dispatch lead'}</b> &nbsp; ${esc(info)}
 <p><b>${esc(r.event.code)}</b> &nbsp; ${esc(r.event.reason)}</p>
 ${id?`<div class="eyebrow">OpenClaw · ${r.toolCalls.length} MCP calls</div>${calls}`:''}
 ${r.guard?.history?'<details><summary>Model choices in both orders</summary>'+pretty(r.guard.history.votes)+'</details>':''}
 <details><summary>Slips before and after</summary>${pretty({before:r.before,after:r.after})}</details>
 ${raw?'<details><summary>Local model responses</summary>'+pretty(raw)+'</details><details><summary>Gateway transcript</summary>'+pretty(gateway[id])+'</details>':''}
 <div class="actions">${dl(r,'ShiftProof-'+r.event.id)}<button class="link" ${live?'data-back':'data-archive'}>${live?'Back to comparison':'All receipts'} ↗</button></div>`)
}
function archive(){
 openPanel('Inside this shift',`<p>One fictional Matrix shift. OpenClaw ran seven turns and 29 tool calls. Qwen proposed changes. ShiftProof checked the sender and revision. Four lead decisions were scripted.</p>
 <p class="small">The replay shows the worker response at each step. It cannot check a QR’s current status.</p>
 ${R.map((r,i)=>`<div class="record">${receipt(i,r.event.id+' · '+r.event.sender+' · '+r.event.code)}<span class="small">${esc(r.event.text)}</span></div>`).join('')}
 <div class="actions">${dl(data,'ShiftProof-shift')}<button class="link" id="method">Test results ↗</button></div>`)
}
function method(){
 openPanel('How well did it work?',`<h2>108 out of 144</h2><p>We tried each question against two histories. Both had to produce the right approval and value, or hold when no approval fit. The selected model workflow got 108 pairs right. Fixed rules on the same Gateway got 39. The best of 28 offline fixed approaches got 42.</p><p>The model workflow opened seven unsupported assignments and missed 41 valid ones. It took 3.21 seconds per history request at the median, versus 0.54 seconds with rules.</p><p>On short orders, the gap was smaller. The model workflow got 122 out of 168 forms right. The best fixed approach got 123.</p><p class="small">Developer-written English cases, one machine. No measured time savings. A later timing check left the 144-pair result unchanged. Only the six latest reasons for each task are searchable.</p><button data-archive class="link">Return to receipts</button>`)
}
let latest=[]
function liveForm(){
 openPanel('Try your own message',connected?`<p>Each sender starts on a fresh shift with North, Dev and 5 pm. These roles are fictional.</p>
 <label for="message"><b>Pickup, key or shift</b></label><textarea id="message" rows="2" maxlength="200">${esc(latest[0]?.event.text||'Move pickup to South.')}</textarea><button class="primary" id="run">Run both senders →</button><div id="answer" aria-live="polite"></div>
 <p class="small">These runs leave the recorded story intact.</p><a href="http://127.0.0.1:19775/#sources/live" target="_blank" rel="noreferrer">Try two approval histories ↗</a>`:
 `<p>This file replays a recorded shift. To test your own wording, start the reviewer from the extracted source folder.</p>
 <pre>SP_MATRIX=0 bash scripts/setup-arm64.sh
node scripts/showcase/live.mjs</pre>
 <p>Use an Apple Silicon Mac with Node.js 24 and Docker. The first install downloads OpenClaw, llama.cpp and Qwen.</p>
 <a href="http://127.0.0.1:19777/" rel="noreferrer" target="_blank">Open the local reviewer ↗</a>`)
 if(connected)$('answer').innerHTML=latest.map((r,i)=>`<button class="choice" data-live="${i}"><span>${esc(r.event.sender)} · ${esc(r.event.code)}<span class="small">Qwen · ${esc(idea(r))} · ${r.toolCalls.length} calls</span></span><span>Receipt ↗</span></button>`).join('')
}
async function run(){
 const box=$('answer'),input=$('message'),button=$('run'),text=input.value.trim()
 if(!text){box.textContent='Enter a message.';return}
 button.disabled=input.disabled=true;box.textContent='Running both senders on the local Gateway…'
 try{
  const res=await fetch('/compare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})})
  if(!res.ok)throw Error()
  const rows=await res.json()
  if(!box.isConnected)return
  latest=rows;liveForm()
 }catch{box.textContent='No verified comparison. Check the local reviewer and try again.'}
 finally{button.disabled=input.disabled=false}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 const p=b.dataset
 if(p.step!=null||p.go!=null||b.id==='reset')go(+(p.step??p.go??0))
 else if(p.pick!=null){
  pick=+p.pick;scene();$('story').querySelector('.choice[aria-pressed=true]').focus({preventScroll:true})
 }else if(b.id==='end'){ended=true;pick=1;scene()}
 else if(p.trace!=null)showRecord(R[p.trace])
 else if(p.live!=null)showRecord(latest[p.live],true)
 else if(p.scan!=null){
  const entry=data.lookups[p.scan];openPanel('Worker lookup · '+entry.after,`<b>${entry.result.status}</b><p>${esc(entry.result.id)}</p>${dl(entry,'ShiftProof-check-'+entry.after)}${pretty(entry.result)}`)
 }else if(b.id==='evidence'||p.archive!=null)archive()
 else if(b.id==='method')method()
 else if(b.id==='download')download()
 else if(b.id==='live'||p.back!=null)liveForm()
 else if(b.id==='run')run()
 else if(b.id==='close')modal.close()
})
scene()
