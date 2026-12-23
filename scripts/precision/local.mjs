// Unix socket for private macOS inference. In the ordinary Linux sandbox
// only llama.cpp's isolated loopback port is used.
import {request} from 'node:http';
export function inferBytes(body,target,{timeout=150000}={}){
 const path='/v1/chat/completions';
 const url=typeof target==='string'&&target.endsWith('.sock')?{socketPath:target}:{host:'127.0.0.1',port:Number(target)};
 if(!url.socketPath&&(!Number.isInteger(url.port)||url.port<1024||url.port>65535))throw Error('Local inference endpoint required.');
 return new Promise((resolve,reject)=>{
  const req=request({...url,path,method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},
   signal:AbortSignal.timeout(timeout)},res=>{
   let data='';
   res.setEncoding('utf8');
   res.on('error',reject);
   res.on('data',d=>{data+=d;if(data.length>512*1024)req.destroy(new Error('Unexpected response size'))});
   res.on('end',()=>{if(res.statusCode!==200)reject(Error('Local inference failed with code '+res.statusCode));else resolve(data)});
  });
  req.on('error',reject);req.end(body);
 });
}

