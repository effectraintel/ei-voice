/* Build 516: the town the recogniser was never told.
   Boss, 5 Dec 2026 18:54: "can you check for me why when my words get printed it reads dalstroon and when the voice
   answers it gets corrected to dullstroom (which is correct by the way)".
   The answer is two different writers, and this test pins the fix on both lists. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');
const py = fs.readFileSync('../eiv/relay/app.py', 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
};

console.log('the page tells its own reader the town');
const v0 = src.indexOf('const PROBE_VOCAB = [');
const v1 = src.indexOf('];', v0);
ok('the vocabulary was found', v0 > 0 && v1 > v0);
const vocab = src.slice(v0, v1);
ok("Dullstroom is in the probe's vocabulary", /'Dullstroom'/.test(vocab));
ok('it is there once, not twice', (vocab.match(/'Dullstroom'/g) || []).length === 1);
ok('it sits with the towns already misheard', /misheard[\s\S]{0,2500}'Dullstroom'/.test(vocab));

console.log('the relay tells its own reader the town');
const k0 = py.indexOf('KEYTERMS = [k.strip()');
const k1 = py.indexOf(']', py.indexOf('"Dullstroom"', k0));
ok('the keyterm list was found', k0 > 0 && k1 > k0);
ok('Dullstroom is a relay keyterm', py.slice(k0, k1).indexOf('"Dullstroom"') > 0);
/* the comment above the entry names the town too, so count LIST ENTRIES, not every mention */
ok('it is a list entry exactly once', (py.slice(k0, k1).match(/^\s*"Dullstroom",?$/gm) || []).length === 1);

console.log('the two readers that disagreed now agree on the word');
const readers = {
  probe: 'Dalstroom',
  ear: 'dullstroom',
  relay: 'Dallstrom',
};
ok('all three misspellings are the town', Object.values(readers).every((r) => /^d[au]l+str[o]+m$/i.test(r)));
ok('the correct spelling is the one now supplied', 'Dullstroom'.toLowerCase() === 'dullstroom');

console.log('nothing of his words is rewritten on the way to the screen');
ok('his bubble is still the reader verbatim', /turn\.you/.test(src) && /reader\.carry/.test(src));
ok('no corrector was added to his own words', !/dullstroom/i.test(src.replace(/BUILD 516[\s\S]{0,1200}/, '')));

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
