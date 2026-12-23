// Single-process launcher for the local two-sender exercise. A request
// supplies text only. Each run uses its own new issued sandbox shift.
import {spawn} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {post,url} from '../dispatch/client.mjs'
import {matches} from '../context/provenance.mjs'
import assert from 'node:assert/strict'
assert.equal(url,'http://127.0.0.1:19775')
const page=readFileSync('ShiftProof.html','utf8').replace('<html lang="en">','<html lang="en" data-local>')
const host='127.0.0.1:19777'
let ready=false,busy=false,child
const server=createServer(async(req,res)=>{
 const reply=(code,body='',type='text/plain')=>{
  if(res.destroyed)return
  res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff'})
  res.end(body)
 }
 if(req.headers.host!==host)return reply(403)
 if(req.url==='/'&&req.method==='GET')return ready?reply(200,page,'text/html'):reply(503,'Starting the Gateway. Refresh when ready.')
 if(req.url!=='/compare'||req.method!=='POST')return reply(404)
 if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return reply(403)
 if(!ready||busy)return reply(503)
 if(!Number.isSafeInteger(+req.headers['content-length'])||+req.headers['content-length']>1500)return reply(413)
 busy=true
 try{
  let body=''
  req.setEncoding('utf8')
  for await(const chunk of req)body+=chunk
  let input
  try{input=JSON.parse(body)}catch{return reply(400)}
  if(typeof input?.text!=='string'||Object.keys(input).length!==1||!input.text.trim()||input.text.length>200)return reply(400)
  const result=[]
  for(const actor of ['volunteer','lead']){
   const {state:{id}}=await post('start',{mode:'issued'})
   const r=await post('review',{id,text:input.text.trim(),actor,revision:18})
   assert.ok(r.ok&&r.source.actor===actor&&r.source.text===input.text.trim()&&r.guard.version==='precision-v7')
   assert.ok(r.shift===id && matches(r),'Receipt does not match this shift and transcript')
   if(actor==='volunteer')assert.deepEqual(r.after,r.before)
   result.push(r)
  }
  reply(200,JSON.stringify(result),'application/json')
 }catch{reply(502,'No verified comparison.')}finally{busy=false}
})
function stop(){ready=false;server.close();server.closeAllConnections();child?.kill('SIGTERM')}
for(const sig of ['SIGINT','SIGTERM','SIGHUP'])process.on(sig,stop)
server.listen(19777,'127.0.0.1',()=>{
 child=spawn(process.execPath,['scripts/precision/reviewer.mjs'],{stdio:['ignore','pipe','inherit']})
 let buf=''
 child.stdout.on('data',d=>{
  process.stdout.write(d)
  buf+=d
  if(!ready&&buf.includes('ShiftProof v7 · directive-window-1 is ready.')){
   ready=true
   console.log('Try a message at http://'+host+'/')
  }
 })
 child.once('exit',code=>{process.exitCode=code??0;child=undefined;stop()})
})
