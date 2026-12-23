import {literal} from './ledger.mjs';
import {blank,scope,bind} from '../intent.mjs';

// A non-model challenger with access to the same task state. It allows mixed
// clauses, common names, cancellation, local negation, and relative requests.
export function patterns(text,before){
 const exact=literal(text);
 if(scope(exact).length)return exact;
 const p=blank();
 const lower=text.toLowerCase().replace(/[’‘]/g,"'");
 if(/\?|\b(?:maybe|could|might|if|unless|pending|wait|tentative|propose|possibly|unconfirmed)\b/.test(lower))return p;
 const clauses=lower.replace(/"[^"]*"|“[^”]*”/g,'').split(/[.;!\n]|\b(?:and|but|however)\b/);
 for(const part of clauses){
  if(/\b(?:unchanged|keep|still|remains?|stays?|same|do not|don't|never|old|earlier|no change|ignore|as planned)\b/.test(part))continue;
  const clause=part.replace(/\b(?:instead of|rather than|away from)\s+(?:the )?(?:dev|lena|north|south|five|seven)\b/g,'');
  const cancel=/\b(?:cancel|call off|called off|scrap|withdraw)\b/.test(clause);
  const swap=/\b(?:other|swap|opposite|alternate|reverse)\b/.test(clause);
  const first=(pattern)=>clause.match(pattern)?.[0];
  const area=first(/\b(?:south|north)(?:ern)?\b/);
  const holder=first(/\b(?:dev|lena)\b/);
  const time=first(/\b(?:5|7|five|seven|17:00|19:00)\b/);
  if(/\b(?:pickup|driver|van|truck|collection|door|entrance|gate|route)\b/.test(clause)||area){
   if(cancel)p.van='cancel';
   else if(area)p.van=area.startsWith('n')?'north':'south';
   else if(swap)p.van='other';
  }
  if(/\b(?:keys?|keyholders?|custodian|lockbox)\b/.test(clause)){
   if(cancel)p.key='cancel';
   else if(holder)p.key=holder;
   else if(swap)p.key='other';
  }
  if(/\b(?:crew|shift|evening|team|packers|staff|roster|packing)\b/.test(clause)||time){
   if(cancel)p.shift='cancel';
   else if(time)p.shift=['5','five','17:00'].includes(time)?'5pm':'7pm';
   else if(/\blater\b/.test(clause))p.shift='later';
   else if(swap)p.shift='other';
  }
 }
 return bind(p,before);
}
