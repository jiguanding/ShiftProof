// A separate, read-only origin for a worker. No external listener, generic
// proxy, login, editor, room or history route. Only handoff IDs are forwarded.
import {createServer} from 'node:http';
import {fileResponse} from './dispatch/api.mjs';

const paths=new Set(['/slip','/dispatch.css','/check.mjs','/vendor/jsQR.js','/vendor/qrcode.mjs']);
export function startWorker({port=Number(process.env.SP_WORKER_PORT??19776),review=Number(process.env.SP_REVIEW_PORT??19775)}={}){
 if(![port,review].every(n=>Number.isSafeInteger(n)&&n>1023&&n<=65535)||port===review)throw Error('Choose two distinct local ports.');
 const host='127.0.0.1:'+port,allowed=new Set([host,'localhost:'+port]);
 const worker=createServer(async(req,res)=>{
  function answer(status,body){
   res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   res.end(JSON.stringify(body));
  }
  try{
   if(!allowed.has(req.headers.host)||req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)
    return answer(403,{error:'Local kiosk only.'});
   if(req.method==='GET'){
    if(req.url==='/')req.url='/slip';
    if(paths.has(req.url.split('?')[0])&&fileResponse(req,res))return;
   }
   if(req.method!=='POST'||req.url!=='/api/dispatch/lookup')return answer(404,{error:'Lookup only.'});
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return answer(415,{error:'JSON required.'});
   let raw='';
   for await(const chunk of req){
    raw+=chunk;
    if(raw.length>200)return answer(413,{error:'ID too long.'});
   }
   let slip;
   try{({slip}=JSON.parse(raw))}catch{return answer(400,{error:'Invalid lookup.'})}
   if(typeof slip!=='string'||!/^(van|key|shift)-[1-9][0-9]{0,5}@[a-f0-9]{16}$/.test(slip))
    return answer(400,{status:'UNKNOWN',usable:false});
   const up=await fetch('http://127.0.0.1:'+review+'/api/dispatch/lookup',{
    method:'POST',headers:{'content-type':'application/json'},redirect:'error',
    body:JSON.stringify({slip}),signal:AbortSignal.timeout(4200)});
   if(!up.ok)return answer(404,{id:slip,status:'UNKNOWN',usable:false});
   const data=await up.json();
   if(data.id!==slip)throw Error('Unexpected identifier');
   if(data.usable&&!(data.status==='VALID'&&data.current?.receiptId===slip&&data.issued))throw Error('Missing confirmation');
   // Omit account and transport metadata. A decision may mention several
   // tasks in its text, so use only fictional messages in this demo.
   for(const row of [data.issued,data.ended,data.latest])if(row)delete row.ref;
   answer(200,data);
  }catch{answer(503,{status:'UNVERIFIED',usable:false})}
 });
 worker.listen(port,'127.0.0.1',()=>console.log('Worker checks only at http://'+host+'/slip'));
 return worker;
}
if(import.meta.main)startWorker();
