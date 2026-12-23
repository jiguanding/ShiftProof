// A crew can be the subject of a timed action on a different object.
// Keep the grammatical object. Do not treat any event involving the
// people on a shift as the time at which they go on duty.
import {normalize} from '../../dispatch/clauses.mjs';
const transitive=/\b(?:crew|packers|team|workers|staff|volunteers)\b(?: (?:will|shall|must|should|can|are|have|need|now|also|each|to|all|please|just|be|asked|going)){0,5} ([a-z'-]+)(?: up| out| in| on| over| off)? (?:a|an|some|the|that|this|these|those|its|their|our|his|her|my|your|all|each|both|every|several|more|another) ([a-z'-]+(?: [a-z'-]+){0,3})\b/;
const governing=/^(?:start|begin|commence|lead|work|take|report|join|arrive|clock|resume|attend|cover|keep|go|come|move|set|shift|reschedule|change|switch|cancel|delay|advance|postpone|bring|push)$/;
const duty=/\b(?:shift|work|watch|duty|duties|start|time|slot|hours|session|team|crew|packing|assignment|clock|schedule)\b/;
export function outside(source,guard,option){
 if(option.task!=='shift')return false;
 for(const index of option.spans){
  const part=guard.parts[index],s=normalize(source.text.slice(part.start,part.end));
  const direct=s.match(transitive);
  if(direct&&!(governing.test(direct[1])&&duty.test(direct[2])))return true;
 }
 return false;
}
