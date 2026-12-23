#!/usr/bin/env node
// Optional local transport. The normal Linux runner starts a real
// llama-server here. On Apple Silicon run that same server on a private
// host socket and forward only its chat-completions endpoint over stdio.
import {createServer as netServer,connect} from 'node:net';
import {createServer as httpServer} from 'node:http';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {setTimeout as pause} from 'node:timers/promises';
const path='/tmp/sp-inference.sock';
if(process.argv[2]==='--link'){
 for(let i=0;i<12000&&!existsSync(path);i++)await pause(100);
 const link=connect(path,()=>{process.stdin.pipe(link).pipe(process.stdout)});
 link.on('error',e=>{console.error(e.message);process.exit(1)});
 link.on('close',()=>process.exit());
}else{
 const port=Number(process.argv[process.argv.indexOf('--port')+1]);
 if(!Number.isInteger(port)||port<1024||port>=65536)throw Error('Invalid model port');
 process.umask(0o077);
 let channel,active;
 const relay=netServer(socket=>{
  if(channel)return socket.destroy();
  channel=socket;
  socket.on('close',()=>{channel=null;active?.(null)});
  socket.on('error',()=>socket.destroy());
  const lines=createInterface({input:socket,crlfDelay:Infinity});
  lines.on('line',s=>{
   try{const obj=JSON.parse(s);active?.(obj)}catch{socket.destroy()}
  });
 });
 relay.listen(path);
 httpServer(async(req,res)=>{
  function reply(status,raw='{}'){
   if(res.writableEnded)return;
   res.writeHead(status,{'content-type':'application/json'});res.end(raw);
  }
  if(req.method==='GET'&&req.url==='/health')return reply(channel?200:503,'{"status":"'+(channel?'ok':'waiting')+'"}');
  if(req.method!=='POST'||req.url!=='/v1/chat/completions')return reply(404);
  if(!channel||active)return reply(503);
  try{
   let body='';
   req.setEncoding('utf8');
   for await(const c of req){body+=c;if(body.length>65536)throw Error('Size')}
   if(!channel||active)return reply(503);
   const id=randomUUID(),timer=setTimeout(()=>active?.(null),115000);
   active=obj=>{
    if(obj&&obj.id!==id)return;
    clearTimeout(timer);active=null;
    if(!obj?.raw)return reply(502);
    reply(200,obj.raw);
   };
   channel.write(JSON.stringify({id,body})+'\n');
  }catch{reply(500)}
 }).listen(port,'127.0.0.1');
}
