// Access control for the deployed reviewer. No jobs, incidents, names,
// assignment values, lists of cue nouns or corpus identifiers. A temporal
// qualifier can only remove permission to read. Nothing here picks a note,
// adds a field, changes a model answer or deletes words from the message.
export const policy='directive-window-1';
const time=new Set('on upon at by with following after before pending until unless if once when whenever should provided assuming contingent subject awaiting during'.split(' '));
const separable=new Set(['upon','after','before','following','pending','until','once','unless','if','whenever','provided','assuming','contingent','subject','awaiting']);
const courtesy=new Set(['please','kindly','now','then','just','but','and','only','first','right','effective','immediately','as','soon','strictly']);
const possessive=w=>/^(?:my|our|their|his|her|your|its|whose|someone's|.+(?:'s|s'))$/.test(w);
const preposition=new Set(['on','upon','at','with','by','following','after','before']);
const breakMark=/[,;:!?()[\]{}|…—–\r\n]|\.($|\s)|\s-\s/;
function words(text){
 const rows=[...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)?['’]?/gu)]
  .map(m=>({v:m[0].normalize('NFKC').toLowerCase().replaceAll('’',"'"),start:m.index,end:m.index+m[0].length}));
 let clause=0;
 for(const [i,row] of rows.entries()){
  if(i&&breakMark.test(text.slice(rows[i-1].end,row.start)))clause++;
  row.part=clause;
 }
 return rows;
}
// A detached time phrase before an instruction can refer to a future
// release even if the later incident is clearly in the past. Inside an
// incident, a joined place/date phrase alone is not a new condition.
export function qualifier(text){
 const tokens=words(text);
 for(const [i,t] of tokens.entries()){
  if(!time.has(t.v))continue;
  const rest=tokens.slice(i).filter(x=>x.part===t.part),phrase=rest.map(x=>x.v).join(' ');
  if(rest.length<2)continue;
  // Conventional adverbs of immediate application, not permissions.
  if(/^(?:at (?:once|present)|with immediate effect|on (?:this|the current) shift|at this moment|by now)\b/.test(phrase))continue;
  const prior=tokens.slice(0,i).filter(x=>x.part===t.part);
  const edge=prior.every(x=>courtesy.has(x.v));
  const leading=t.part===0&&edge;
  const separate=t.part>0&&edge;
  const adjunct=separate&&(separable.has(t.v)||tokens.some(x=>x.part>t.part));
  // Possessor-marked adjuncts can occur without punctuation. A joined
  // past event does not discharge a prospective dependency. A past
  // event containing an ambiguous possessive may also be held for review.
  // Limit the determiner chain to one nominal group. Never reach
  // through an arbitrary verb phrase to find its possessive object.
  const ownerWord=rest[1].v;
  const articulated=/^(?:a|the|an|any)$/.test(ownerWord)&&rest[2]?.v.endsWith("'s");
  const tail=tokens.slice(0,i).some(x=>/^(?:when|during|while|from)$/.test(x.v));
  const interlocutor=/^(?:my|your|our)$/.test(ownerWord);
  const owner=preposition.has(t.v)&&(possessive(ownerWord)||articulated)&&
   (separate||!tail||interlocutor);
  if(!leading&&!adjunct&&!owner)continue;
  const end=rest.at(-1).end;
  return {policy,position:leading?'opening':adjunct?'separate':'attached',
    start:t.start,end,quote:text.slice(t.start,end)};
 }
 return null;
}

export function limit(make){
 return (source,state)=>{
  const plan=make(source,state);
  // The planner has not read the ledger yet. It will call allowed()
  // before determining a focus and again before returning any reasons.
  const q=plan.req;
  if(!q||q.blocked||!q.task||source.actor!=='lead')return plan;
  const timing=qualifier(source.text);
  if(!timing)return plan;
  q.blocked=true;
  const start=plan.prepare;
  plan.prepare=raw=>{
   const intent=start(raw);
   const g=plan.guard;
   if(g.history?.status!=='scope'||g.requested.length||plan.options||plan.fetchArgs)
    throw Error('Conditional request reached the history reader.');
   g.history.timing=timing;
   g.fields[q.task].note='The instruction may depend on a future event. No reasons or assignments were opened. Ask the lead for a fresh instruction when it applies.';
   return intent;
  };
  return plan;
 };
}
