/* Build 517: the resolved name on the screen, the raw reading in the log.
   Every assertion here runs the REAL functions lifted out of live.html, and the real index that ships beside it. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');
const idx = JSON.parse(fs.readFileSync('names.json', 'utf8'));

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
};

/* lift the resolver out of the page rather than re-implementing it, so the test cannot pass on a copy */
const a = src.indexOf('let nameIdx = null, nameIdxAsked = false;');
const b = src.indexOf('function heardSettle(text, why) {');
ok('the resolver block is in the page', a > 0 && b > a);
const block = src.slice(a, b);
const logged = [];
const sandbox = { logLine: (f, t) => logged.push([f, t]), fetch: () => ({ then: () => ({ then: () => ({ catch: () => {} }) }) }) };
const make = new Function('logLine', 'fetch', block + '\nreturn { nameKey, nameDist, nameResolveToken, nameResolveLine, nameResolveHeard, setName: (j) => { nameIdx = j; } };');
const R = make(sandbox.logLine, sandbox.fetch);
R.setName(idx);

console.log('the screen gets the name right');
ok('Dallstrom becomes Dullstroom', R.nameResolveLine('it was in Dallstrom').line === 'it was in Dullstroom');
ok('Dalstroom becomes Dullstroom', R.nameResolveLine('it was in Dalstroom').line === 'it was in Dullstroom');
ok('Dahlstrom becomes Dullstroom', R.nameResolveLine('it was in Dahlstrom').line === 'it was in Dullstroom');
ok('both mentions in one breath are fixed',
  R.nameResolveLine('a place called Dallstrom, yes Dallstrom').line === 'a place called Dullstroom, yes Dullstroom');
ok('Annalise becomes Annalize', R.nameResolveLine('my sister Annalise').line === 'my sister Annalize');
ok('Anneliese becomes Annalize', R.nameResolveLine('Her name is Anneliese.').line === 'Her name is Annalize.');

console.log('his ordinary speech is never rewritten');
[
  'we drove from Ballito to Dullstroom yesterday',
  'because it is impossible to build this patient in a couple of days',
  'it is not Valletta, it is Ballito',
  'let us talk about fishing, that is way better',
  'the other day I read about Donald Trump and what is happening',
  'I need to pay the Standard Bank card before the thirtieth',
  'Yeah, me too. Tammy, uhm, let us if you can, you know, I am looking for direction',
  'I wish I was like at least 20 years younger',
  'No, I do not really want to talk about my age. That is very depressing.',
].forEach((line) => ok('safe: ' + line.slice(0, 44), R.nameResolveLine(line).changes.length === 0,
  JSON.stringify(R.nameResolveLine(line).changes)));

console.log('the two damages the sweep found stay dead');
ok('"what is" never becomes Whites', R.nameResolveLine("I can see what's happening").changes.length === 0);
ok('a short word is never corrected', R.nameResolveToken('can') === null && R.nameResolveToken('what') === null);
ok('a name we already hold is left alone', R.nameResolveToken('Dullstroom') === null && R.nameResolveToken('Annalize') === null);
ok('Ballito is not rewritten to Bolata', R.nameResolveToken('Ballito') === null);

console.log('the record keeps what he actually said');
const heard = 'Ja, it was in Dallstrom, a place called Dallstrom.';
logged.length = 0;
const fixed = R.nameResolveHeard(heard);
ok('the screen text is corrected', fixed.indexOf('Dullstroom') > 0);
ok('a name.resolved line is written', logged.some((l) => l[0] === 'name.resolved'));
const row = logged.find((l) => l[0] === 'name.resolved');
ok('that line names the reading he gave', /Dallstrom/.test(row[1]));
ok('and the name it was resolved to', /Dullstroom/.test(row[1]));
ok('a clean line writes nothing', (logged.length = 0, R.nameResolveHeard('just talking about fishing'), logged.length === 0));

console.log('nothing else in the breath is touched');
ok('punctuation and spacing survive', R.nameResolveLine('well, Dallstrom... anyway!').line === 'well, Dullstroom... anyway!');
ok('an empty line is safe', R.nameResolveLine('').line === '' && R.nameResolveHeard('') === '');
ok('a missing index corrects nothing', (() => { R.setName(null); const r = R.nameResolveLine('it was in Dallstrom'); R.setName(idx); return r.changes.length === 0 && r.line === 'it was in Dallstrom'; })());

console.log('the page hands the resolved line to everything downstream');
ok('heardFlush resolves before it draws', /nameResolveHeard\(heard\)/.test(src));
ok('the breath is a let, so the resolved line is the one used',
  /let heard = String\(heardBuf \|\| ''\)\.trim\(\);/.test(src));
const flushAt = src.indexOf('async function heardFlush');
const resAt = src.indexOf('heard = nameResolveHeard(heard)', flushAt);
const drawAt = src.indexOf("appendLive('you', heard)", flushAt);
const noteAt = src.indexOf('sittingNote(', flushAt);
ok('resolution happens before the screen is drawn', resAt > 0 && drawAt > resAt);
ok('resolution happens before the sitting note', resAt > 0 && noteAt > resAt);
ok('the raw reading is logged before the reassignment', src.indexOf("logLine('hear.source'", flushAt) < resAt);
ok('the index is fetched at page open, not on his first breath', /try \{ nameLoad\(\); \} catch/.test(src));

console.log('the shipped index is real');
ok('it holds the town', JSON.stringify(idx.places[R.nameKey('Dullstroom')] || []).indexOf('Dullstroom') >= 0);
ok('it holds his people', JSON.stringify(idx.people[R.nameKey('Annalize')] || []).indexOf('Annalize') >= 0);
ok('it is under 400KB so the page can carry it', fs.statSync('names.json').size < 400000, String(fs.statSync('names.json').size));
ok('the guard lists are present', (idx.guardPlace || []).length > 100 && (idx.guardPerson || []).length > 10);

/* BUILD 518: THE NAME MUST REACH PERCEPTION, NOT ONLY THE SCREEN.
   Boss, 5 Dec 2026 19:18: "the most important thing it that it also comes through as being correctly perceived.
   As if it isn't, everything's breaks down..." */
console.log('perception reads the resolved name, not the mishearing');
ok('the route is warmed on the resolved words', /let warmText = t;[\s\S]{0,200}nameResolveLine\(t\)\.line[\s\S]{0,120}warmRoute\(warmText\)/.test(src));
ok('the raw fragment is no longer the warm ask', !/try \{ warmRoute\(t\); \}/.test(src));
ok('resolution is idempotent, so the second pass cannot change the first',
  R.nameResolveLine(R.nameResolveLine('it was in Dallstrom').line).line === 'it was in Dullstroom');
ok('a corrected breath gives the route the same sentence the screen gets', (() => {
  const raw = 'Ja, it was in Dallstrom, a place called Dallstrom.';
  const warm = R.nameResolveLine(raw).line;
  const settled = R.nameResolveLine(raw).line;
  return warm === settled && /Dullstroom/.test(warm);
})());
ok('the note to the mouth carries the resolved line, not the raw',
  /He said, in his own words: ' \+ String\(acted\)/.test(src));
const flushFn = src.indexOf('async function heardFlush');
ok('acted is built from the resolved breath', src.indexOf('let acted = heard;', flushFn) > src.indexOf('heard = nameResolveHeard(heard)', flushFn));
ok('and the route is asked about acted', /m = await lakeAsk\(acted\)/.test(src));

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
