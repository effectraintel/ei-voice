/* test-licence-496.mjs · 5 Dec 2026
   Boss: "for now I want to control what can be searched and invented. In the answer is simple only one, information on
   me edwin van zyl". This executes the REAL licenceVocabulary and licenceAllows out of live.html against the query
   shapes that actually occur, so the fence is proved rather than described. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,200):''));} };
const h=fs.readFileSync('live.html','utf8');

// the real code: the constants and both functions, exactly as shipped
const from = h.indexOf('const LICENCE_SUBJECT');
const to   = h.indexOf('const BRIEF = NO_CLAIM');
if (from<0||to<0) throw new Error('licence block not found');
const src = h.slice(from, to);
const api = new Function('let packText = "";' + src.replace('let packText = \'\';','') + 'return { licenceVocabulary, licenceAllows, setPack:(t)=>{packText=t;}, getPack:()=>packText };')();

console.log('\n1. with no pack at all, the licence knows only him and refuses everything else');
{
  api.setPack('');
  ok(api.licenceAllows('Edwin van Zyl'), 'his name is allowed', api.licenceAllows('Edwin van Zyl'));
  ok(api.licenceAllows('what is edwin working on'), 'a query naming him is allowed');
  ok(!api.licenceAllows('the A-Team movie cast'), 'a film is refused', api.licenceAllows('the A-Team movie cast'));
  ok(!api.licenceAllows('leprechaun films from Disney'), 'a leprechaun film is refused');
  ok(!api.licenceAllows('flights from Cape Town to Mexico'), 'travel logistics for a trip he has not declared is refused');
  ok(!api.licenceAllows(''), 'an empty query is refused rather than waved through');
  ok(!api.licenceAllows('   '), 'and so is whitespace');
}

console.log('\n2. the vocabulary is his record: what the pack holds, the licence knows');
{
  const pack = 'Edwin van Zyl is the owner. Marinda van Zyl is family. Aletta van Zyl is family. '
    + 'Georgie Simbithi is the garden. The Odyssey office is unit 6022. Static Atrium is his music project. '
    + 'Effectra Intelligence is his venture. He banks with Standard Bank.';
  api.setPack(pack);
  const v = api.licenceVocabulary();
  ok(v.includes('edwin'), 'his name is in the vocabulary');
  ok(v.includes('marinda'), 'a person the pack holds is in the vocabulary', v.slice(0,12).join(','));
  ok(v.includes('aletta'), 'and another');
  ok(v.includes('odyssey'), 'a place the pack holds is in the vocabulary');
  ok(v.includes('simbithi'), 'the estate is in the vocabulary');
  ok(!v.includes('the'), 'a stop word is NOT in the vocabulary', 'the');
  ok(!v.includes('boss'), 'nor is Boss, which is what he is called rather than who he is');
  ok(api.licenceAllows('Aletta van Zyl birthday'), 'so a search about his people is allowed');
  ok(api.licenceAllows('Odyssey office 6022 electricity'), 'and one about his office');
  ok(api.licenceAllows('Static Atrium new release'), 'and one about his music');
  ok(api.licenceAllows('Effectra Intelligence funding'), 'and one about his venture');
  ok(!api.licenceAllows('Darby O\'Gill and the Little People'), 'while a 1959 Disney film is still refused');
  ok(!api.licenceAllows('current weather in Tokyo'), 'and so is the weather somewhere that is not his');
}

console.log('\n3. the fence reads the queries that were RUN, so a model cannot talk its way past it');
{
  const fence = (gm) => {
    const ranQueries = (gm.webSearchQueries || []).map((x) => String(x || ''));
    const outside = ranQueries.filter((q) => !api.licenceAllows(q));
    return { outside, allowed: outside.length === 0 };
  };
  ok(fence({ webSearchQueries: ['Edwin van Zyl Effectra Intelligence'] }).allowed,
     'a query about him passes and its grounding would stand');
  ok(!fence({ webSearchQueries: ['Edwin van Zyl', 'best leprechaun films'] }).allowed,
     'a turn that ran one query about him and one about films is refused as a whole');
  ok(fence({ webSearchQueries: [] }).allowed,
     'a grounding with no queries listed is not a search outside the licence, so it is left alone');
  const one = fence({ webSearchQueries: ['Edwin van Zyl', 'best leprechaun films'] });
  ok(one.outside.length===1 && one.outside[0]==='best leprechaun films',
     'and the refusal names exactly the query that broke the licence', JSON.stringify(one.outside));
}

console.log('\n4. the page really routes the search through the fence, and the false sentence is gone');
{
  const code = h.replace(/\/\*[\s\S]*?\*\//g,'');
  ok(/const outside = ranQueries\.filter\(\(q\) => !licenceAllows\(q\)\)/.test(code),
     'the grounding path filters the queries through the licence');
  ok(/if \(outside\.length\)/.test(code), 'and branches on the result');
  ok(/licence\.search\.refused/.test(code) && /licence\.search\.allowed/.test(code),
     'both outcomes are recorded, so the fence is visible in the trace');
  // the refused branch must NOT set any of the three things that make grounding real
  const refusedBranch = code.slice(code.indexOf('if (outside.length)'), code.indexOf('} else {', code.indexOf('if (outside.length)')));
  ok(!/worldGrounding\s*=\s*true/.test(refusedBranch), 'a refused search sets no grounding flag', refusedBranch.slice(0,80));
  ok(!/shelfFromGrounding/.test(refusedBranch), 'it writes no shelf card');
  ok(!/looked\s*=/.test(refusedBranch), 'and it does not claim the door looked');
  ok(!/No tool is available to you this turn/.test(code), 'the false sentence is gone from the code');
  ok(/Your licence is one subject and it is him/.test(code), 'and the talk note now carries the licence instead');
  ok((h.match(/BRIEF \+ LICENCE_CLAUSE/g)||[]).length===2, 'the licence travels with the brief on both pack paths',
     (h.match(/BRIEF \+ LICENCE_CLAUSE/g)||[]).length);
  ok(/THE LICENCE, and it outranks every other instruction/.test(code), 'the clause states that it outranks the rest');
  ok(/Never claim a tool is unavailable to you/.test(code), 'and forbids the lie it replaces');
}

console.log('\n5. acts are untouched by the licence, which is the boundary he drew');
{
  const code = h.replace(/\/\*[\s\S]*?\*\//g,'');
  /* A REAL ASSERTION, not a tautology. The act dispatch is the region from the believing read to the talk branch; the
     licence must not appear in it, because a licence that could veto an act would be a second decider on the one thing
     the register already decides. */
  const dispatch = code.slice(code.indexOf("logLine('act.list'"), code.indexOf("logLine('route.talk'"));
  ok(dispatch.length > 500, 'the act dispatch region was actually found', dispatch.length);
  ok(!/licenceAllows|licenceVocabulary|LICENCE_/.test(dispatch),
     'the licence is never consulted to decide an act', (dispatch.match(/licence\w*/i)||[])[0]);
  ok(/warrantsAct|warrant/.test(code), 'the act gate still stands on the warrant, not on the licence');
  ok(/route\.talk/.test(code) && /route\.unmapped/.test(code), 'and the four routes are unchanged');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
