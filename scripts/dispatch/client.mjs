export const url=process.env.SHIFTPROOF_REVIEW_URL??'http://127.0.0.1:19775';
export async function post(path,body={},session){
 const res=await fetch(url+'/api/dispatch/'+path,{method:'POST',headers:{'content-type':'application/json',...(session?{'x-room-session':session}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(145000)});
 const value=await res.json();
 if(!res.ok)throw Error(value.error??'Request failed');
 return value;
}
