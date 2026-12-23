const $=id=>document.getElementById(id);
const say=message=>$('status').textContent=message;
let account=JSON.parse(sessionStorage.getItem('sp-room')??'null'),room,state=null,waiting=null;
async function post(path,data={}){
 const res=await fetch('/api/dispatch/'+path,{method:'POST',headers:{'content-type':'application/json',...(account?{'x-room-session':account.session}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
 const r=await res.json();if(!res.ok)throw Error(r.error);return r;
}
function screen(){
 $('login').hidden=!!account;$('chat').hidden=!account;
 $('who').textContent=account?'Signed in as '+account.id+' · Local room only':'Sign in to the private test room. Only use synthetic messages.';
}
async function poll(){
 if(!account||!room||document.hidden)return;
 const d=await post('history',{id:room.id});
 const list=d.state.events.filter(e=>e.kind==='message');
 if(state!==list.length){
  $('conversation').replaceChildren();
  for(const e of list.slice(-5)){
   const bubble=document.createElement('div');bubble.className='source';
   const who=document.createElement('strong'),msg=document.createElement('p');
   who.textContent=e.ref.sender+' · '+e.code;msg.textContent=e.text;
   bubble.append(who,msg);$('conversation').append(bubble);
  }
  $('conversation').scrollTop=$('conversation').scrollHeight;
  state=list.length;
 }
 if(waiting){
  const e=list.find(e=>e.ref?.id===waiting);
  if(e){
   waiting=null;say(e.id+' · '+e.code+' · '+e.reason);
   $('send').querySelector('button').disabled=false;
  }else{
   const info=(await post('info')).room;
   if(info.problem)say(info.problem);
  }
 }
}
$('login').onsubmit=async e=>{
 e.preventDefault();const b=$('login').querySelector('button');b.disabled=true;
 try{
  account=await post('login',{user:$('user').value,password:$('password').value});
  sessionStorage.setItem('sp-room',JSON.stringify(account));
  say('Signed in.');screen();await poll();
 }catch(err){say(err.message)}finally{$('password').value='';b.disabled=false}
};
$('logout').onclick=async()=>{
 try{await post('logout')}catch{}
 account=null;state=null;waiting=null;sessionStorage.removeItem('sp-room');
 $('send').querySelector('button').disabled=false;$('conversation').replaceChildren();
 screen();say('Signed out.');
};
$('send').onsubmit=async e=>{
 e.preventDefault();const b=$('send').querySelector('button');b.disabled=true;
 try{
  const result=await post('send',{text:$('message').value});
  waiting=result.event_id;$('message').value='';
  say('Matrix accepted '+waiting+' · Waiting for OpenClaw…');
 }catch(err){say(err.message);b.disabled=false}
};
screen();
try{
 room=(await post('info')).room;
 if(!room)throw Error('Matrix is disabled in this reviewer.');
 await poll();setInterval(()=>poll().catch(err=>say(err.message)),3000);
}catch(err){say(err.message)}
