import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import qr from '../../app/vendor/qrcode.mjs'

const file=f=>readFileSync(f,'utf8')
const load=s=>JSON.parse(file('evidence/showcase/film'+s+'.json'))

const data=load(''), gateway=load('-gateway'), model=load('-inference')
const codes={}
for(const {result:{id}} of data.lookups){
 const q=qr(0,'M');q.addData(id);q.make()
 codes[id]=q.createSvgTag({cellSize:6,margin:24,scalable:true})
}
const bundle=JSON.stringify({data,gateway,model,codes}).replaceAll('<','\\u003c')
const out=file('app/gate.html').replace('/*styles*/',()=>file('app/gate.css')).replace('/*evidence*/',()=>bundle).replace('/*script*/',()=>file('app/gate.js'))
if(process.argv.includes('--check'))assert.equal(file('ShiftProof.html'),out)
else writeFileSync('ShiftProof.html',out)
console.log('ShiftProof recorded shift',Buffer.byteLength(out),'bytes')

