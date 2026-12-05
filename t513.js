/* Build 513: two hearings of one breath must agree on something, or neither is his.
   Both functions are lifted out of live.html and run against the REAL readings from 5 Dec 2026. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
};

const s0 = src.indexOf('function wordsForOverlap(');
const s1 = src.indexOf('function earAcceptsHearing(');
if (s0 < 0 || s1 < s0) { console.error('could not lift the guard'); process.exit(1); }
const lifted = new Function(src.slice(s0, s1) + '; return { wordsForOverlap, relayMayCarry };')();
const { wordsForOverlap, relayMayCarry } = lifted;

const T = 1000;

console.log('wordsForOverlap: words worth comparing');
ok('lowercases and drops punctuation', JSON.stringify(wordsForOverlap('Just have this time.')) === '["just","have","this","time"]', JSON.stringify(wordsForOverlap('Just have this time.')));
ok('drops one and two letter words', wordsForOverlap('a I of to de f').length === 0, JSON.stringify(wordsForOverlap('a I of to de f')));
ok('a three letter word is kept even when it is Dutch', JSON.stringify(wordsForOverlap('Hou het')) === '["hou","het"]', JSON.stringify(wordsForOverlap('Hou het')));
ok('keeps a three letter word', wordsForOverlap('the').length === 1);
ok('an empty reading yields nothing', wordsForOverlap('').length === 0 && wordsForOverlap(null).length === 0);

console.log('TONIGHT, 16:32:52 — the Dutch line must be refused');
const earNight = 'Just have this time.';
const relayNight = 'Dus jij zegt: "Hou de f* het allemaal in."';
ok('the two readings share no word', wordsForOverlap(earNight).filter((w) => wordsForOverlap(relayNight).includes(w)).length === 0);
ok('so the relay may NOT carry', relayMayCarry(relayNight, T + 200, T, false, earNight) === false);
ok('a newer stamp alone is no longer enough', relayMayCarry(relayNight, T + 200, T, false, '') === false);

console.log('THIS MORNING, 16:18 — the three good carries must still work');
const morning = [
  ['and, The know who my sister. I\'m gonna leave these.', 'And do you know who my sister Annalize is?'],
  ['the year know, my sister is, The name is annalize.', 'Do you know who my sister is? The name is Annalize.'],
  ['Can you tell me who my sister is? On the lease.', 'Can you tell me who my sister is, Annalize?']
];
morning.forEach(([ear, relay], i) => {
  ok('carry ' + (i + 1) + ' still allowed', relayMayCarry(relay, T + 200, T, false, ear) === true,
    ear + '  vs  ' + relay);
});

console.log('the guards 510 already had are untouched');
ok('an older reading is still refused', relayMayCarry('And do you know who my sister is?', T - 1, T, false, 'who my sister') === false);
ok('the same millisecond is still refused', relayMayCarry('And do you know who my sister is?', T, T, false, 'who my sister') === false);
ok("the door's own line is still refused", relayMayCarry('Sorry, Boss, I did not catch that.', T + 200, T, true, 'sorry boss did not catch that') === false);
ok('no relay reading is still refused', relayMayCarry('', T + 200, T, false, 'who my sister') === false);
ok('no stamp is still refused', relayMayCarry('who my sister', 0, T, false, 'who my sister') === false);

console.log('a relay reading that only half agrees still carries');
ok('one shared word is enough', relayMayCarry('It was a Ballito morning', T + 200, T, false, 'morning') === true);
ok('a genuinely different sentence is refused', relayMayCarry('It was a Ballito morning', T + 200, T, false, 'please send the invoice') === false);

console.log('the trace names a refusal');
ok('ear.lowconf.relay.refused is logged', /logLine\('ear\.lowconf\.relay\.refused'/.test(src));
ok('both call sites pass the ear reading', (src.match(/looksLikeOurOwnWords\((?:ready|late)\), text\)/g) || []).length === 2,
  String((src.match(/looksLikeOurOwnWords\((?:ready|late)\), text\)/g) || []).length));

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
