import {readFileSync,writeFileSync} from 'node:fs'
const read=p=>readFileSync('docs/tracing/'+p)
const data=JSON.parse(read('results.json'))
const html=readFileSync('scripts/tracing/view.html','utf8').replace('__RESULTS__',()=>JSON.stringify(data).replaceAll('<','\\u003c')).replace(/__(before|after|agents)__/g,(_,p)=>'data:image/png;base64,'+read(p+'.png').toString('base64'))
writeFileSync('ShiftProof-Sentry.html',html)
