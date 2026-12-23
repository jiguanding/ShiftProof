import {createServer} from 'node:http'
import {writeFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
const host='127.0.0.1:19783',path='/'+randomBytes(16).toString('hex')
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'")
 if(req.headers.host!==host||req.url!==path){res.writeHead(404);return res.end()}
 if(req.method==='GET'){
  res.setHeader('Content-Type','text/html; charset=utf-8')
  return res.end('<title>ShiftProof local configuration</title><h1>ShiftProof · Sentry</h1><p>Store the ingestion address on this computer. No data is sent to Sentry here.</p><form method="post" autocomplete="off"><label>Project public DSN <input type="password" name="dsn" required autocomplete="off" size="68"></label><button>Save locally</button></form>')
 }
 if(req.headers.origin!=='http://'+host||req.method!=='POST'||!(Number(req.headers['content-length'])<512)){res.writeHead(403);return res.end()}
 let body=''
 for await(const b of req)body+=b
 const dsn=new URLSearchParams(body).get('dsn')
 if(!/^https:\/\/[a-f0-9]{24,64}@o\d+\.ingest(?:\.[a-z0-9-]+)?\.sentry\.io\/\d+$/.test(dsn)){res.writeHead(400);return res.end('Invalid project DSN.')}
 try{writeFileSync('.shiftproof-sentry-dsn',dsn+'\n',{flag:'wx',mode:0o600})}
 catch{res.writeHead(409);return res.end('Not saved. Check existing configuration.')}
 res.end('Project address saved locally. Close this tab.')
 server.close()
})
server.listen(19783,'127.0.0.1',()=>console.log('http://'+host+path))
setTimeout(()=>server.close(),600000).unref()
