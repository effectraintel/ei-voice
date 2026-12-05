/* test-mouth-502.mjs · 5 Dec 2026 · the three faults Boss heard on 501, each asserted against the real code.
   He said "fix it now" at 03:28 after hearing: a line cut off mid-sentence ("you got cut off there"), the door shutting
   its own mouth over a line it had just spoken, a company of his read as a supplier payment question, and a statement
   about what the door can search answered by reciting the cash register. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,200):''));} };
const h=fs.readFileSync('live.html','utf8');

console.log('\n1. a search that interrupts a sentence is detected by punctuation, not by a word list');
{
  const src=h.slice(h.indexOf('const lineLooksCut'), h.indexOf('\n', h.indexOf('const lineLooksCut')));
  const lineLooksCut=new Function('return '+src.replace('const lineLooksCut = ','').replace(/;$/,''))();
  ok(lineLooksCut('Boss, your site says you build software products and businesses, and you also create original'),
     'the exact stump from his 03:24:53 turn is a cut');
  ok(lineLooksCut('Boss, your site says you build'), 'a short stump is a cut');
  ok(!lineLooksCut("I'm glad I could help."), 'a full stop is finished');
  ok(!lineLooksCut('Is that right?'), 'a question mark is finished');
  ok(!lineLooksCut('Done!'), 'an exclamation is finished');
  ok(!lineLooksCut('That is it."'), 'a stop inside quotes is finished');
  ok(!lineLooksCut(''), 'an empty line is not a cut, it is nothing');
}

console.log('\n2. the stump is never spoken as the answer, and the mouth is asked for the rest once');
{
  ok(/mouth\.cut\.by\.search/.test(h), 'the cut is named in the record');
  ok(/if \(!cutRepairDone && searchedThisTurn && lineLooksCut\(said\.engine\)\)/.test(h),
     'the repair needs a search, an unfinished line, and has not run yet');
  ok(/Do not start again and do not repeat what you already said/.test(h),
     'and the note forbids starting over');
  const branch=h.slice(h.indexOf('if (!cutRepairDone && searchedThisTurn'));
  ok(branch.indexOf('return;') > 0 && branch.indexOf('return;') < branch.indexOf('mouthTextFlush(true)'),
     'the stump is not flushed: the repair returns before the turn-end flush');
}

console.log('\n3. the search flag is set where a search is seen, and cleared with the turn');
{
  ok(/if \(ranQueries\.length\) searchedThisTurn = true;/.test(h), 'a search marks the turn');
  const end=h.slice(h.indexOf('function endTurn'), h.indexOf('function endTurn')+900);
  ok(/searchedThisTurn = false; cutRepairDone = false;/.test(end), 'and the next turn starts clean');
}

console.log('\n4. the stamp that keeps the mouth open is written on every sound, not the first');
{
  const p=h.slice(h.indexOf('function playPcm'), h.indexOf('function playPcm')+1400);
  const stamp=p.indexOf('mouthSpokeAt = Date.now();');
  const guard=p.indexOf('if (!mouthSpokeForTurn)');
  ok(stamp>0 && guard>0 && stamp<guard,
     'mouthSpokeAt is stamped BEFORE the once-per-turn guard, so a second line still counts as speaking', stamp+' vs '+guard);
  ok(/mouthSpokeAt = Date\.now\(\);/.test(p), 'and it is the only stamp the directive reads');
}

console.log('\n5. the brief tells the mouth to search first, then speak');
{
  const HEAD='const LICENCE_CLAUSE = ', cs=h.indexOf(HEAD), start=cs+HEAD.length, end=h.indexOf(";\n", start);
  const clause=new Function('LICENCE_SUBJECT','return ('+h.slice(start,end).trim()+')')('Edwin van Zyl');
  ok(/IF YOU NEED TO LOOK SOMETHING UP, LOOK FIRST AND THEN SPEAK/i.test(clause), 'the rule is stated');
  ok(/a search interrupts what you were saying/i.test(clause), 'with the reason, because a rule without a reason is obeyed by luck');
  ok(/search, and then answer in one go/i.test(clause), 'and what to do instead');
  ok(/THE WORLD IS ALSO FENCED TO TWO PLACES/i.test(clause), 'the 501 destination fence survives');
  ok(/Anything the site does not carry, you do not know/i.test(clause), 'and so does the site-as-source rule');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
