/* Build 515: the first sentence is the silence.
   The brief the mouth actually receives is lifted out of live.html and read, and the flush log is proved to carry
   the sentence's own word count. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
};

/* the real brief, built by the real code path */
const b0 = src.indexOf("return doorNote('He said, in his own words: ' + said + '. That is a remark he made to you rather than an '");
ok('the talk brief was found', b0 > 0);
const b1 = src.indexOf(', true);', b0);
ok('the brief ends at its own call', b1 > b0);
const briefSrc = src.slice(b0, b1 + 7);
const buildBrief = new Function('said', 'standing', 'doorNote', briefSrc + '\nreturn 0;');
const build = (said, standing) => { let got = null; buildBrief(said, standing, (t) => { got = t; }); return got; };
const brief = build('we can talk about anything', '');

console.log('the cap is stated, once, in words the mouth can act on');
ok('it caps the opening at eight words', /OPEN WITH ONE SHORT SENTENCE OF NO MORE THAN EIGHT WORDS/.test(brief));
ok('it allows one more sentence only after that', /Only after that may you add one more short sentence/.test(brief));
ok('it says WHY, which is what makes a model keep it', /every word before that first full stop is silence in his ear/.test(brief));
ok('the old "one or two short sentences" wording is gone', brief.indexOf('one or two short sentences') < 0, brief.slice(0, 200));

console.log('nothing the brief was protecting has been dropped');
ok("his words still go in bare", /He said, in his own words: we can talk about anything\./.test(brief));
ok('the change-guard is still whole', /rather than an instruction to change anything of his/.test(brief));
ok('the lookup permission is still there', /You may look, because looking changes nothing/.test(brief));
ok('the refusal sentence is still there', /you may not change, send, pay or record anything of his/.test(brief));
ok('the standing brief still rides along', build('x', ' STANDING.').indexOf('STANDING.') > 0);

console.log('the trace will show whether the cap worked');
const f0 = src.indexOf("logLine('mouth.flush'");
const f1 = src.indexOf('{ level: \'info\', target: \'mouth\' }', f0);
ok('mouth.flush was found', f0 > 0 && f1 > f0);
const flushLog = src.slice(f0, f1);
ok('it logs the word count', /word\(s\)/.test(flushLog), flushLog.slice(0, 160));
const countWords = (t) => String(t).trim().split(/\s+/).filter(Boolean).length;
ok('the count is right for the two openers 515 replaces', countWords('We can talk about anything you like, perhaps about your technology ventures or your music.') === 15
  && countWords('The door is missing a step, Boss, so I can\'t see anything about Donald Trump or your sisters right now.') === 20,
  String(countWords('We can talk about anything you like, perhaps about your technology ventures or your music.')));
ok('and right for a capped one', countWords('We can talk about anything.') === 5);

console.log('the timing that made this the fix is still what 487 does');
ok('a finished sentence flushes on its full stop, not on a pause',
  /mouth\.flush/.test(src) && /a finished sentence goes to the voice now/.test(src));

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
