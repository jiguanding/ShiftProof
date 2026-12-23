import qrcode from './vendor/qrcode.mjs';
const $=id=>document.getElementById(id);
const names={van:'Van pickup',key:'Storage key',shift:'Evening crew'};
const labels={north:'North entrance',south:'South entrance',dev:'Dev',lena:'Lena','5pm':'5 pm','7pm':'7 pm'};
const idPattern=/^(van|key|shift)-[1-9][0-9]{0,5}@[a-f0-9]{16}$/;
const url=id=>location.origin+'/slip?id='+encodeURIComponent(id);
let current=null, seq=0,loading=false;
function parse(input){
 const v=input.trim();
 if(idPattern.test(v))return v;
 try{
  const u=new URL(v),id=u.searchParams.get('id');
  if(['127.0.0.1','localhost'].includes(u.hostname)&&u.protocol==='http:'&&u.pathname==='/slip'&&idPattern.test(id))return id;
 }catch{}
 return null;
}
function reset(state,title,why){
 current=null;
 $('verdict').dataset.state='wait';$('state').textContent=state;
 $('order').textContent=title;$('why').textContent=why;
 $('ticket').hidden=$('buttons').hidden=true;
 $('chain').replaceChildren();$('checked').textContent='';
}
function draw(ctx,x,y,w,id){
 const qr=qrcode(0,'M');qr.addData(url(id));qr.make();
 const n=qr.getModuleCount(),unit=Math.floor(w/(n+8)),pad=Math.floor((w-n*unit)/2);
 ctx.fillStyle='white';ctx.fillRect(x,y,w,w);ctx.fillStyle='#102e30';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr.isDark(r,c))ctx.fillRect(x+pad+c*unit,y+pad+r*unit,unit,unit);
}
function link(title,row,id){
 const card=document.createElement('div');card.className='source';
 const h=document.createElement('strong');h.textContent=title;
 const p=document.createElement('p');p.textContent=row.sender+' · #'+row.revision+' · “'+row.text+'”';
 card.append(h,p);
 if(id){const a=document.createElement('a');a.href=url(id);a.textContent='Check '+id+' →';card.append(a)}
 $('chain').append(card);
}
function render(r){
 if(!r.issued||!['VALID','REPLACED','REVOKED'].includes(r.status)){
  reset(r.status||'UNKNOWN','Do not use this slip','No active handoff could be verified.');return;
 }
 current=r;
 const valid=r.status==='VALID'&&r.usable===true&&r.current.receiptId===r.id;
 const next=r.current.receiptId;
 $('state').textContent=valid?'VALID · CURRENT':'INVALID · '+r.status;
 $('verdict').dataset.state=valid?'go':'stop';
 $('order').textContent=valid?'Use this slip':'Do not use this slip';
 $('why').textContent=valid?names[r.task]+' · '+labels[r.value]+' is confirmed.':!next?'No active '+names[r.task].toLowerCase()+' slip.':r.reason;
 $('type').textContent=names[r.task]+' · issued instruction';
 $('instruction').textContent=labels[r.value];$('printed').textContent=r.id;
 $('issued').textContent='Issued by '+r.issued.sender+' · #'+r.issued.revision;
 $('ticket').hidden=$('buttons').hidden=false;
 $('download').hidden=$('print').hidden=!valid;
 draw($('qr').getContext('2d'),0,0,280,r.id);
 $('chain').replaceChildren();
 if(r.ended)link('Why this slip stopped working',r.ended,r.replacement===next?next:null);
 if(r.latest&&r.latest.id!==r.ended?.id&&r.latest.id!==r.issued.id)link('Latest confirmation',r.latest,next);
 $('checked').textContent='Checked at '+new Date().toLocaleTimeString()+' · Recheck before acting.';
}
async function check(id){
 const request=++seq;loading=true;
 try{
  if(!id){reset('UNKNOWN','Do not use this slip','Enter a complete ShiftProof ID or a local QR image.');return}
  $('input').value=id;
  history.replaceState(null,'',url(id));
  if(current?.id!==id)reset('CHECKING','Checking this slip…','Wait for a current result.');
  else{
   $('verdict').dataset.state='wait';$('state').textContent='RECHECKING';
   $('order').textContent='Wait for confirmation';$('why').textContent='Querying the current handoff.';
   $('buttons').hidden=true;
  }
  const response=await fetch('/api/dispatch/lookup',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({slip:id}),signal:AbortSignal.timeout(5000)});
  const r=await response.json();
  if(!response.ok||id!==r.id)throw Error();
  if(request===seq)render(r);
 }catch{
  if(request===seq)reset('UNVERIFIED','Do not use this slip','Unable to confirm this ID with the local service. Try again.');
 }finally{if(request===seq)loading=false}
}
$('download').onclick=()=>{
 if(!current?.usable||loading)return;
 const c=document.createElement('canvas');c.width=1180;c.height=512;const g=c.getContext('2d');
 g.fillStyle='#fffdf7';g.fillRect(0,0,1180,512);
 g.fillStyle='#103c3b';g.fillRect(0,0,1180,82);g.fillStyle='white';g.font='bold 30px system-ui';
 g.fillText('ShiftProof    /    '+names[current.task]+'    /    Local sandbox',46,53);
 g.fillStyle='#142e31';g.font='bold 64px system-ui';g.fillText(labels[current.value],46,202);
 g.font='32px monospace';g.fillText(current.id,46,275);
 g.font='bold 29px system-ui';g.fillStyle='#b63a14';g.fillText('Check before use. This copy can expire.',46,374);
 g.fillStyle='#35575a';g.font='24px system-ui';g.fillText('Open the local reviewer on this device and load this image.',46,430);
 draw(g,756,100,394,current.id);
 const a=document.createElement('a');a.download=current.id+'.png';a.href=c.toDataURL('image/png');a.click();
};
$('copy').onclick=async()=>{
 if(!current)return;
 try{await navigator.clipboard.writeText(url(current.id));$('checked').textContent='Local check link copied.'}
 catch{$('input').select();$('checked').textContent='Copy the selected ID.'}
};
$('print').onclick=()=>window.print();
$('refresh').onclick=()=>check(parse($('input').value));
$('scan').onsubmit=e=>{e.preventDefault();check(parse($('input').value))};
$('input').oninput=()=>{seq++;loading=false;reset('AWAITING CHECK','Check the new ID','No slip is authorized yet.')};
$('load').onclick=()=>$('picture').click();
$('picture').onchange=async()=>{
 const file=$('picture').files[0];$('picture').value='';
 if(!file)return;
 const request=++seq;loading=true;reset('READING QR','Checking the image…','Wait for a current result.');
 try{
  if(file.size>8000000)throw Error();
  const image=await createImageBitmap(file);
  const scale=Math.min(1,1800/Math.max(image.width,image.height));
  const c=document.createElement('canvas');c.width=image.width*scale;c.height=image.height*scale;
  const g=c.getContext('2d');g.drawImage(image,0,0,c.width,c.height);image.close();
  const code=globalThis.jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height);
  if(request===seq)await check(parse(code?.data??''));
 }catch{if(request===seq)await check(null)}
};
function refresh(){if(current&&!loading&&!document.hidden)check(current.id)}
addEventListener('offline',()=>{seq++;loading=false;reset('OFFLINE','Do not use this slip','Reconnect to check again.')});
addEventListener('focus',refresh);
addEventListener('pageshow',e=>{if(e.persisted)check(parse(location.href))});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&current){
  seq++;loading=false;
  reset('PAUSED','Recheck before use','Waiting for the current record.');
 }else if(!document.hidden&&parse($('input').value))check(parse($('input').value));
});
setInterval(refresh,12000);
if(location.search)check(parse(location.href));
