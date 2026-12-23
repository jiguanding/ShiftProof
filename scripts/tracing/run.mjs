// Existing sealed reviewer is verified first and never modified. Apply a
// checked instrumentation overlay in a fresh staging directory per process.
import {execFileSync,spawn} from 'node:child_process'
import {readFileSync as read,writeFileSync as write,mkdirSync,cpSync,copyFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
const variant=process.argv[2]??'distinct'
assert.ok(['original','distinct'].includes(variant))
const dir='.runtime/sp-observe-'+variant+'-'+randomBytes(6).toString('hex')
const base=execFileSync(process.execPath,['scripts/stage.mjs'],{encoding:'utf8'}).trim().split('\n').at(-1)
assert.match(base,/^\.runtime\/precision-review-v7-[0-9a-f]+$/)
for(const list of ['serving','client'])execFileSync('shasum',['-a','256','-c',list+'.sha256'],{cwd:base})
mkdirSync(dir,{mode:0o700})
cpSync(base+'/scripts',dir+'/scripts',{recursive:true})
const source=f=>read(f,'utf8')
const change=(s,a,b)=>{assert.equal(s.split(a).length,2,'Unexpected upstream at '+a);return s.replace(a,()=>b)}
const hashes={}
function edit(f,fn){
 const path=dir+'/scripts/'+f+'.mjs'
 const next=fn(source(path))
 write(path,next)
 hashes[f]=createHash('sha256').update(next).digest('hex')
}
edit('dispatch/api',s=>{
 s="import {agent} from '../tracing/instrument.mjs';\n"+s
 s=change(s,'  const start=performance.now();','  return agent(base,async ctx=>{\n  turn.trace=ctx;\n  const start=performance.now();')
 return change(s,'}finally{monitor=null}','}finally{monitor=null}\n  });')
})
edit('rpc-entry',s=>{
 s="import {tool,scoped} from './tracing/instrument.mjs';\n"+s
 s=change(s,'current?.tool(params?.name,params?.arguments)','tool(current?.trace,params?.name,()=>current?.tool(params?.name,params?.arguments))')
 return change(s,'const action=await adapter();','const action=await scoped(turn.trace,adapter);')
})
edit('intent',s=>{
 s="import {chat} from './tracing/instrument.mjs';\n"+s
 const payload='JSON.stringify({model:\'shiftproof-local\',messages,grammar,max_tokens:36,temperature:0,seed:42,stream:false})'
 s=change(s,'body:'+payload,'body:payload')
 s=change(s,' const result=await fetch(',` const payload=${payload};
 const body=await chat('intent',payload,async()=>{
 const result=await fetch(`)
 return change(s,'const body=await result.json();','return result.json();\n });')
})
edit('context/model',s=>{
 s="import {chat} from '../tracing/instrument.mjs';\n"+s
 s=change(s," const res=await fetch("," const {choices,usage,id,created,model}=await chat(reverse?'reverse':'forward',payload,async()=>{\n const res=await fetch(")
 s=change(s,'const {choices,usage,id,created,model}=await res.json();','return res.json();\n });')
 if(variant==='distinct')s=change(s,'for(const reverse of [false,true])','for(const reverse of index.length===1?[false]:[false,true])')
 return s
})
edit('precision/second/questions',s=>{
 s="import {chat} from '../../tracing/instrument.mjs';\n"+s
 s=change(s,'function query(body,port){',"function query(body,port,phase='recheck'){")
 return change(s,'const bytes=JSON.stringify(body);',"const bytes=JSON.stringify(body);\n return chat(phase,bytes,async()=>{").replace('return entry;\n}', 'return entry;\n });\n}')
})
edit('precision/next/lookup',s=>{
 s=change(s,'await query(request,port)','await query(request,port,kind)')
 return variant==='distinct'?fixLookup(s):s
})
if(variant==='distinct')edit('context/reference',fixVotes)
function fixLookup(s){
 s=change(s,'votes[0].decision===votes[1].decision','votes.length===2&&votes[0].decision===votes[1].decision')
 s=change(s," resolved:'"," single:'One recorded reason. Individual checks support it. Confirm the source before approving.',\n resolved:'")
 // One vote cannot unlock the consensus-only recovery or contrast paths.
 return change(s,"consensus?'confirmed':'resolved'","consensus?'confirmed':votes.length===1?'single':'resolved'")
}
function fixVotes(s){
 s=change(s,'votes.length!==2||votes[0].id===votes[1].id','votes.length!==(index.length===1?1:2)||!votes.every(x=>x?.id)||new Set(votes.map(v=>v.id)).size!==votes.length')
 s=change(s,'if(!id||votes[1].decision!==id)','if(votes.length!==2||!id||votes[1].decision!==id)')
 return s
}
mkdirSync(dir+'/scripts/tracing')
copyFileSync('scripts/tracing/instrument.mjs',dir+'/scripts/tracing/instrument.mjs')
write(dir+'/profile.json',JSON.stringify({base,variant,hashes},null,2))
let live=source(base+'/live.sh').replaceAll(base,dir)
live=change(live,'-w /work ',`-v "$PWD/scripts/tracing/node_modules:/work/node_modules:ro" -e SP_VARIANT=${variant} -e SP_OUTBOX=${dir}/sdk.jsonl -w /work `)
write(dir+'/live.sh',live)
let serve=source('scripts/precision/access/serve.sh')
serve=serve.slice(0,serve.indexOf('build="$('))+'dir='+dir+'\n'+serve.slice(serve.indexOf('case "'))
write(dir+'/serve.sh',serve)
let runner=source('scripts/precision/reviewer.mjs').replaceAll("from './","from '"+pathToFileURL(resolve('scripts/precision')).href+'/')
runner=change(runner,'scripts/precision/access/serve.sh',dir+'/serve.sh')
write(dir+'/launch.mjs',runner)
console.log('Capture:',dir)
if(process.argv.includes('--stage'))process.exit(0)
const env={...process.env,SP_INFERENCE_LOG:dir.replace('sp-observe-','sp-observe-log-')+'.jsonl'}
delete env.SENTRY_DSN
const child=spawn(process.execPath,[dir+'/launch.mjs','--v7'],{stdio:'inherit',env})
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>child.kill(sig))
child.on('exit',n=>process.exitCode=n??0)
