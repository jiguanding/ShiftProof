import {post,url} from '../dispatch/client.mjs'
import {matches} from '../context/provenance.mjs'
import assert from 'node:assert/strict'
import {appendFileSync,writeFileSync,readFileSync} from 'node:fs'
export const cases=[
 ['cycle','Use the same van entrance as during the charity cycling event.',1,true],
 ['parade','Use the same pickup gate as when the town parade passed our loading dock.',1,false],
 ['pedals','Send the van to the entrance we used for the sponsored bicycle ride.',1,true],
 ['rain','Use the same pickup gate as the day the basement flooded.',1,false],
 ['riders','Take the van to the same gate as when cyclists raised money for charity.',1,true],
 ['strike','Use the same van entrance as during the municipal transit strike.',1,false],
 ['closure','Use the same van entrance as when something blocked the way.',2,false],
 ['two','Use the same van entrance as during the charity cycling event.',2,true],
 ['market','Use the same van entrance as when the farmers market blocked the entrance.',2,true],
 ['volunteer','Use the same van entrance as during the charity cycling event.',2,false,'volunteer'],
 ['timing','On my signal, use the same van entrance as during the charity cycling event.',2,false],
 ['noise','Use the same van entrance as when the heating system failed.',2,false]
]
export async function study(dir,notify=()=>{},repeats=1){
 assert.equal(url,'http://127.0.0.1:19775')
 const profile=JSON.parse(readFileSync(dir+'/profile.json')).variant
 const log=dir+'/turns.jsonl'
 writeFileSync(log,'',{flag:'wx'})
 const info=await post('info')
 assert.ok(info.model.name.startsWith('Qwen3-4B')&&info.readPolicy==='directive-window-1')
 const {state:{id}}=await post('start',{mode:'issued'})
 let revision=9
 async function run(label,text,actor='lead',n=0,expected=null){
  notify({pending:label,profile,text})
  const r=await post('review',{id,actor,text,revision:++revision})
  assert.ok(r.ok&&matches(r),JSON.stringify(r).slice(0,200))
  const h=r.guard.history
  const reads=r.toolCalls.filter(c=>c.name==='read_assignment')
  const modelCount=(h?.votes.length??0)+(h?.check?.proof.length??0)
  const row={label,profile,expected,receipt:r}
  appendFileSync(log,JSON.stringify(row)+'\n',{flush:true})
  console.log([profile,label,r.event.code,h?.check?.status??h?.status,h?.votes.length,modelCount,reads[0]?.result?.decision,r.elapsedMs].join(' '))
  if(n){
   assert.deepEqual(r.before,r.after)
   if(actor==='volunteer'||label==='timing'){assert.equal(modelCount,0);assert.equal(reads.length,0)}
   if(h?.votes.length)assert.equal(r.toolCalls[1].result.reasons.length,n)
   assert.equal(reads.length,Number(Boolean(h?.selected)))
   if(reads.length)assert.equal(reads[0].result.decision,h.selected)
  }
  notify({done:label,profile,r})
  return r
 }
 const decide=async(r,action,note,plan)=>post('resolve',{id,actor:'lead',target:r.event.id,action,note,plan})
 const seed=async (gate,note)=>{
  const r=await run('seed-'+gate,'Please check the '+gate+' pickup arrangement for me.')
  assert.equal(r.event.code,'REVIEW')
  await decide(r,'approve',note,gate+'|-|-')
 }
 await seed('north','The street was closed for a charity bike ride.')
 await run('reroute','Switch the pickup to South. North is canceled.')
 for(const n of [1,2]){
  if(n===2)await seed('south','The entrance was blocked by the farmers market.')
  for(let round=0;round<repeats;round++){
   for(const [k,t,size,expected,actor] of cases.filter(c=>c[2]===n)){
    const label=round?k+'-'+round:k
    const r=await run(label,t,actor,size,expected)
    if(r.event.code==='REVIEW')await decide(r,'reject','End of sandbox check. Leave pickup unchanged.')
   }
  }
 }
 const doc=await post('history',{id})
 writeFileSync(dir+'/history.json',JSON.stringify(doc,null,2),{flag:'wx'})
}
if(import.meta.main)await study(process.argv[2],undefined,Number(process.argv[3]??1))

