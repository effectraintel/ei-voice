/* Build 510: an unsure ear is not an unheard man.
   The decision is lifted out of live.html and run for real, not copied. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');

const s0 = src.indexOf('function wordsForOverlap(');
const s1 = src.indexOf('function earAcceptsHearing(');
if (s0 < 0 || s1 < 0 || s1 < s0) { console.error('could not lift the guard'); process.exit(1); }
const lifted = src.slice(s0, s1);
const relayMayCarry = new Function(lifted + '; return relayMayCarry;')();

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
};

/* THE DECISION ITSELF MOVED IN 513 and is owned by t513.js. 513 added the missing half — two hearings of one breath
   must share a word, because on the night of 5 Dec the relay answered a breath with a Dutch line and 510's
   hand-over put it in Boss's mouth as his own words. These assertions were retired here rather than rewritten,
   so this file keeps proving only what it still owns: the branch, the wait, and the apology. */
console.log('the decision now needs the ear reading as well');
const T = 1000;
ok('the guard takes the ear reading', /function relayMayCarry\(relayText, relayAt, unsureAt, ownWords, earText\)/.test(src));
ok('a newer stamp with a word in common still carries', relayMayCarry('And do you know who my sister is?', T + 200, T, false, 'who my sister') === true);
ok('the door\'s own line is still refused', relayMayCarry('Sorry, Boss, I did not catch that.', T + 200, T, true, 'sorry boss did not catch that') === false);

console.log('the branch that caused the loop now hands the turn over first');
const lowAt = src.indexOf("logLine('ear.lowconf'");
const branchEnd = src.indexOf('/* BUILD 351.', lowAt);
const branch = src.slice(lowAt, branchEnd);
ok('the lowconf branch exists', lowAt > 0 && branchEnd > lowAt);
ok('it asks the relay before it apologises',
  branch.indexOf('takeRelay') > 0 && branch.indexOf('takeRelay') < branch.indexOf('doorAsk'));
ok('it carries the turn with the relay words', /heardSettle\(t, 'the relay carried a hearing the ear was unsure of'\)/.test(branch));
ok('it logs which reader carried and what each heard', /ear\.lowconf\.relay/.test(branch));
ok('the apology survives as the fallback', /Sorry, Boss, I did not catch that/.test(branch));
ok('the apology waits for a late reading rather than firing at once',
  branch.indexOf('setTimeout(') < branch.indexOf('doorAsk'));
ok('the wait is the same 700ms the empty branch already uses', /\}, 700\);/.test(branch));
ok('nothing is cleared before the decision is made',
  branch.indexOf('turnInFlight = false') > branch.indexOf('takeRelay'));
ok('a carried turn still clears the three in-flight flags', /awaitingFirstAudio = false; sentenceInFlight = false/.test(branch));

console.log('the gate itself is untouched');
ok('the confidence line is still 0.55', /return Number\(conf\) >= 0\.55;/.test(src));
ok('an exact door phrase is still accepted', /if \(earPhraseExact\(text\)\) return true;/.test(src));

console.log('the empty-hearing path is unchanged');
ok('ear.empty.relay still waits 700ms for a newer reading', /ear\.empty\.relay/.test(src) && /\}, 700\);/.test(src));

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
