// Contradiction checks only. Shared vocabulary cannot select a record.
// Small English comparative lexicon. A single opposed pair vetoes a
// candidate only if each side expresses a single polarity on that axis.
const dimensions={
 time:[/\b(?:earl(?:y|ier)|soon(?:er)?|ahead of (?:schedule|time)|mov(?:e|ed|ing) .{0,24}forward|advanc(?:e|ed|ing)|brought forward)\b/,
       /\b(?:late(?:r)?|delays?|delayed|postpon(?:e|ed|ement)|behind schedule|push(?:ed|ing)? .{0,24}back)\b/],
 amount:[/\b(?:decreas(?:e|ed)|fewer|less|reduc(?:e|ed)|shr[aiu]nk|fell|drop(?:ped)?|halv(?:e|ed)|half|went down)\b/,
         /\b(?:increas(?:e|ed)|rais(?:e|ed)|rose|rise|more|grew|grown|doubl(?:e|ed)|tripled?|twice|went up)\b/],
 elevation:[/\b(?:down(?:stairs|wards?)?|lower(?:ed)?|below|underneath|bottom|under|basement|descend(?:ed)?)\b/,
            /\b(?:upstairs|upwards?|upper|above|top|higher|upright|raised|ascend(?:ed)?)\b/],
 entry:[/\b(?:entered|came in|went in|went inside|let in|admitted|moved in)\b/,
        /\b(?:exited|came out|went out|went outside|let out|evacuated|moved out)\b/],
 outcome:[/\b(?:approved|authorized|granted|permitted|accepted|allowed)\b/,
          /\b(?:denied|refused|rejected|forbidden|banned|declined)\b/]
};
function sign(line,[neg,pos]){
 const a=neg.exec(line),b=pos.exec(line);
 if(!!a===!!b)return 0;
 const left=line.slice(0,(a??b).index);
 if(/\b(?:not|never|no|neither|unable|failed|couldn't|didn't|wasn't|wouldn't|instead of|rather than)\b(?: [a-z'-]+){0,4}\s*$/.test(left))return 0;
 return a?-1:1;
}
const ignore=new Set(('a an the by of at on to when while before after for from in out into through then near another our us we there it this that they their his her its he she me i them during as with over and but around about over under again who whose or had have has am be been being is are was were did do does would could will can got too not no one much more little same today yesterday two came went only some down up just came off after first last that onto away past').split(' '));
const words=s=>(s.match(/[a-z]+/g)??[]).map(w=>w.length>=5?w.replace(/s$/,''):w);
// Look for two shared, unique noun anchors with a predicate between
// them. The first must be a plausible subject. Passive "by" reverses
// the order. Fronted phrases and compounds leave the decision to the
// semantic checks. No learned or hardcoded actor names are needed.
function order(xs,common){
 const [a,b]=common.map(x=>xs.indexOf(x)).sort((a,b)=>a-b);
 if(a>2||xs.slice(0,a).some(w=>!['the','a','an','our','my','their','his','her','one'].includes(w)))return null;
 const link=xs.slice(a+1,b);
 if(!link.length||link.length>6||link.some(w=>['and','or','but','then','whose','which','while'].includes(w)))return null;
 if(!link.some(w=>!ignore.has(w)&&!['with','to','from','near','in','at','by','of','on'].includes(w)))return null;
 const passive=link.includes('by')&&link.some(w=>['is','was','were','been','are','got','being'].includes(w));
 if(!passive&&['of','on','near','at','for','next'].includes(link[0]))return null;
 // A change of subject need not invert the event when the verb
 // itself describes the converse transaction or a symmetric relation.
 if(link.some(w=>/^(?:receiv\w*|obtain\w*|borrow\w*|bought|purchas\w*|collect\w*|acquir\w*|got|heard|met|collid\w*|exchang\w*|swapp\w*|join\w*)$/.test(w)))return null;
 return passive?xs[b]:xs[a];
}
// Only compare unambiguous counts of the same named unit. Skip
// intervals, ordinals, codes, negation and different ways of grouping.
function countOf(s){
 if(/(?:\b(?:not|no|only|except|nearly|about|over|under|more|less|another|every|at least|at most|from|between|per|each|including)\b|\d[.,:/-]\d)/.test(s))return null;
 const numbers='zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
 const pair=[...s.matchAll(/\b(\d{1,4}|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) ([a-z]{2,})\b/g)];
 if(pair.length!==1)return null;
 const [,amount,unit]=pair[0];
 if(/^(?:of|and|or|for|to|out|at|in|on|up|down|by|left|back|was|were|is|are|had|has|did|said|came|went|got|more|fewer|additional|extra|large|small|new|old|first|last)$/.test(unit))return null;
 return {number:/^\d+$/.test(amount)?Number(amount):numbers.indexOf(amount),unit:unit.replace(/s$/,'')};
}
export function contradiction(description,reason){
 const a=description.toLowerCase(),b=reason.toLowerCase();
 for(const [axis,terms]of Object.entries(dimensions)){
  const left=sign(a,terms),right=sign(b,terms);
  if(left&&left===-right)return {axis,left,right};
 }
 const l=countOf(a),r=countOf(b);
 if(l&&r&&l.unit===r.unit&&l.number!==r.number)return {axis:'count',unit:l.unit,left:l.number,right:r.number};
 const xs=words(a),ys=words(b);
 let common=xs.filter(w=>w.length>2&&!ignore.has(w)&&xs.indexOf(w)===xs.lastIndexOf(w)&&ys.includes(w)&&ys.indexOf(w)===ys.lastIndexOf(w));
 // Repetition of the same predicate is common in a role reversal.
 // Remove the shared middle verb only when two other anchors flank it
 // in both clauses. Do not delete a classifier in a compound noun.
 if(common.length===3){
  const [first,verb,last]=common;
  if(ys.indexOf(first)>ys.indexOf(verb)&&ys.indexOf(verb)>ys.indexOf(last)&&
   (/(?:ed|ing)$/.test(verb)||/^(?:hit|met|gave|saw|sent|told|took|made|caught|led|chose|drove|brought|paid|hurt|bit|struck|found|cut|fed|held|sold)$/.test(verb)))common=[first,last];
 }
 if(common.length===2){
  const left=order(xs,common),right=order(ys,common);
  if(left&&right&&left!==right)return {axis:'participant order',left,right};
 }
 return null;
}
