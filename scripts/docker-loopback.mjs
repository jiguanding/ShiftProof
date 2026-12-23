// Forward just the reviewer over docker exec. The worker origin is read-only.
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {startWorker} from './worker.mjs';
const port=Number(process.env.SP_REVIEW_PORT??19775),inside=Number(process.env.SHIFTPROOF_BASE_PORT??19772)+3;
if(![port,inside].every(n=>Number.isSafeInteger(n)&&n>=1024&&n<65536))throw Error('Invalid loopback ports.');
const relay=`const s=require('node:net').connect(${inside},'127.0.0.1');
process.stdin.pipe(s).pipe(process.stdout);
s.on('error',()=>process.exit(1));s.on('close',()=>process.exit());`;
createServer(socket=>{
 const proc=spawn('docker',['exec','-i',process.env.REVIEW_CONTAINER??'shiftproof-review','node','-e',relay],{stdio:['pipe','pipe','ignore']});
 proc.stdin.on('error',()=>socket.destroy());
 proc.on('error',()=>socket.destroy());
 socket.on('error',()=>proc.kill());
 socket.on('close',()=>proc.kill());
 proc.on('close',()=>socket.end());
 socket.pipe(proc.stdin);
 proc.stdout.pipe(socket);
}).listen(port,'127.0.0.1',()=>{
 console.log('Open http://127.0.0.1:'+port+'/');
 if(process.env.SP_WORKER_PORT!=='0')startWorker({review:port});
});
