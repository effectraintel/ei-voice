/* test-licence-498.mjs · 5 Dec 2026
   Boss: "Well it didn't go to my website or googled me... but it did tell me it is me."
   Zero searches fired and a licensed lookup was refused. This executes the REAL note and brief text, and the REAL fence,
   to pin that a lookup is now permitted while every act stays shut. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,220):''));} };
const h=fs.readFileSync('live.html','utf8');
const from=h.indexOf('const LICENCE_SUBJECT'), to=h.indexOf('const BRIEF = NO_CLAIM');
const api=new Function('let packText="";'+h.slice(from,to).replace("let packText = '';",'')+'return { LICENCE_CLAUSE, licenceAllows, licenceVocabulary };')();

console.log('\n1. the fence now reads letters only, so a site or a handle is still his');
{
  ok(api.licenceAllows('etwinvanzyl.com'), 'the misheard domain still matches on van zyl');
  ok(api.licenceAllows('edwinvanzyl.com'), 'and his own domain matches');
  ok(api.licenceAllows('Edwin van Zyl bio'), 'a plain bio query matches');
  ok(api.licenceAllows('what is public about Edwin van Zyl'), 'and so does a public-record question');
  ok(!api.licenceAllows('darby o gill and the little people'), 'a 1959 film is still refused');
  ok(!api.licenceAllows('who lives on antarctica'), 'and Antarctica is still refused');
  ok(!api.licenceAllows(''), 'an empty query is still refused');
}

console.log('\n2. the brief says it CAN look, and forbids the denial it was making');
{
  const c=api.LICENCE_CLAUSE;
  ok(/never say \n?you cannot look something up: you can/i.test(c.replace(/\s+/g,' ')), 'the denial is named and forbidden');
  ok(/Looking is the one power you have beyond what you hold/i.test(c), 'the search is named as a power it has');
  ok(/when he asks \n?you to find something about himself/i.test(c.replace(/\s+/g,' ')), 'and his own request is the case named');
  ok(/answer from what you find, and say where it came from/i.test(c), 'it must answer from what it finds and cite it');
  ok(/What you may look for is him, and only him/i.test(c), 'and the subject is still only him');
}

console.log('\n3. the note permits the lookup and keeps every act shut');
{
  /* EXECUTE THE REAL NOTE, not a slice of it. The talkTurn note is built from concatenated strings, so the only honest
     way to assert on it is to evaluate the expression that builds it. Two stubs: his words, and the standing clause. */
  const a=h.indexOf("return doorNote('He said, in his own words: '");
  const b=h.indexOf("', true);", a);
  const expr=h.slice(a, b+9).replace(/^return doorNote\(/,'').replace(/,\s*true\);$/,'');
  const note=new Function('said','standing','return ('+expr+')')('just go and find my bio','');
  ok(typeof note==='string' && note.length>200, 'the note was actually built by the page\'s own code', note.length);
  ok(/rather than an instruction to change anything of his/i.test(note), 'the guard now forbids CHANGING, not reaching');
  ok(/if he asked you to find something about himself, look it up/i.test(note), 'and a lookup is explicitly permitted');
  ok(/you may not change, send, pay or record anything of his/i.test(note), 'every act is still shut, named one by one');
  ok(!/not a request for anything/.test(note), 'the phrase that caused the refusal is gone', note.slice(0,140));
  ok(/Reply to what he said, in one or two short sentences, in your own words/i.test(note), 'and it still asks for a short reply');
}

console.log('\n4. the fence still discards rather than grounds, which 496 proved');
{
  ok(/const outside = ranQueries\.filter\(\(q\) => !licenceAllows\(q\)\)/.test(h), 'the grounding path still filters');
  const code=h.replace(/\/\*[\s\S]*?\*\//g,'');
  const refused=code.slice(code.indexOf('if (outside.length)'), code.indexOf('} else {', code.indexOf('if (outside.length)')));
  ok(!/worldGrounding\s*=\s*true|shelfFromGrounding|looked\s*=/.test(refused), 'and a refused search still grounds nothing');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
