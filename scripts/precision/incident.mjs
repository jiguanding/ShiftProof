// Extract only the incident clause for an independent comparison. The
// offset is in the original message. Never provide an expected answer,
// slip identifier, role, time, destination or previous vote to this check.
const boundary=/\b(?:(?:as (?:we did )?)?(?:when|during|while)|(?:(?:we|you) (?:used|chose|picked|approved|assigned|opted for|went with|settled on|selected|decided on|had)|as|like) (?:on|at|in|for)|from|on the occasion of|at the time of|like (?:the|that))\s+/i;
const prefix=/^(?:(?:that|the)\s+)?(?:(?:time|occasion|day|morning|evening|night|week|shift)\s+(?:(?:when|that|of)\s+)?)?(?:a |an |the )?/i;
export function incident(text){
 const m=boundary.exec(text);
 if(!m)return null;
 let start=m.index+m[0].length;
 start+=prefix.exec(text.slice(start))[0].length;
 const quote=text.slice(start).replace(/[\s.,!?:;]+$/,'');
 if(!/[a-z]/i.test(quote))return null;
 return {start,end:start+quote.length,quote};
}
