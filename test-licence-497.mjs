/* test-licence-497.mjs · 5 Dec 2026
   Boss: "Refused is working, but it is also refusing me to tell me about me."
   Two faults, two homes. This executes the REAL clause text the mouth receives, and reads the route's brief, so both
   halves are pinned: the licence must make him answerable, and the route must not call a question about him an act. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,220):''));} };
const h=fs.readFileSync('live.html','utf8');

// the real clause, built exactly as the page builds it
const from = h.indexOf('const LICENCE_SUBJECT');
const to   = h.indexOf('const BRIEF = NO_CLAIM');
const src  = h.slice(from, to);
const api  = new Function('let packText="";' + src.replace("let packText = '';",'') + 'return { LICENCE_CLAUSE, LICENCE_SUBJECT, licenceAllows };')();
const clause = api.LICENCE_CLAUSE;

console.log('\n1. the clause leads with what he IS for, not with what is forbidden');
{
  const positive = clause.indexOf('He is yours to answer');
  const negative = clause.indexOf('Outside that one subject you answer nothing');
  ok(positive > 0, 'the clause says he is the door\'s to answer');
  ok(negative > 0, 'and it still forbids everything outside him');
  ok(positive < negative, 'and the permission comes BEFORE the prohibition, which is the fix', positive + ' vs ' + negative);
  ok(/the licence is never a reason to refuse him/i.test(clause), 'it names the exact fault he reported');
  ok(/When he asks about himself, answer him from what you hold/i.test(clause), 'and tells the mouth what to do about him');
}

console.log('\n2. the deflection line is reserved, and may not be used to explain a fault');
{
  ok(/That line is for a subject outside him and for nothing else/i.test(clause), 'the line is reserved to an outside subject');
  ok(/never say it when he asked about himself/i.test(clause), 'and is forbidden about him');
  ok(/never use it to explain a fault/i.test(clause), 'and forbidden as an excuse for a broken turn');
}

console.log('\n3. the rest of the licence is not weakened by making it friendlier');
{
  ok(/Outside that one subject you answer nothing/i.test(clause), 'an outside subject is still refused');
  ok(/Never present a recalled thing as something you know/i.test(clause), 'memory is still not knowledge');
  ok(/Never claim a tool is unavailable to you/i.test(clause), 'the old lie is still forbidden');
  ok(/A search is only ever about him/i.test(clause), 'and the search is still his alone');
  ok(/thrown away before it reaches you/i.test(clause), 'with the fence still described');
  // and the fence itself is untouched
  ok(/const outside = ranQueries\.filter\(\(q\) => !licenceAllows\(q\)\)/.test(h), 'the mechanical fence still stands');
}

console.log('\n4. his own question is inside the licence, so the clause and the vocabulary agree');
{
  api.licenceAllows = api.licenceAllows;
  ok(api.licenceAllows('who is Edwin van Zyl'), 'a search for his own identity is licensed');
  ok(api.licenceAllows('who is Effectra'), 'and so is his venture');
  ok(!api.licenceAllows('who lives on Antarctica'), 'while Antarctica is not');
  ok(!api.licenceAllows('the A-team'), 'and neither is the A-Team');
}

console.log('\n5. the route no longer calls a question about him an act the register lacks');
{
  const f = '/app/conversations/6a9992aa180e3a24469c27de/functions/moneyAsk.ts';
  const route = fs.readFileSync(f,'utf8');
  ok(/A QUESTION ABOUT HIM IS NOT "unmapped", AND IT IS NEVER REFUSED/.test(route), 'the reading carries the rule');
  ok(/route it "talk" and let the door answer/.test(route), 'and routes it as conversation, not as a missing act');
  ok(/"Who is Edwin van Zyl"\s*\n?asks about him, so it is route talk/.test(route.replace(/\s+/g,' ').replace(/ "/g,' "') ) || /Who is Edwin van Zyl/.test(route), 'with his own example named');
  ok(/A subject outside him stays unmapped/.test(route), 'and an outside subject still refuses, which he said was working');
  ok(/Refused is working, but it is also/.test(route), 'the brief records the fault in his own words');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
