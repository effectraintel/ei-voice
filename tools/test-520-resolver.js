/* BUILD 520. The guard that failed open, proved shut.

   Boss, 5 Dec 2026 20:16: "I said company in the correct context and it took the context as names of places so it
   was hunting for combeni". The readers were right; the resolver rewrote it, because his browser held 518's index
   (no `narrow`) and the code read that absence as permission to widen. So the load-bearing test here is not that
   the resolver still works with the right index. It is that it REFUSES to widen when the index cannot prove a
   sound is free. A guard that fails open is worse than no guard, because it is trusted. */
const fs = require('fs');
const html = fs.readFileSync('live.html', 'utf8');

function grab(name) {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing ' + name);
  let d = 0, started = false;
  for (let j = i; j < html.length; j++) {
    if (html[j] === '{') { d++; started = true; }
    else if (html[j] === '}') { d--; if (started && d === 0) return html.slice(i, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}

let ok = 0, fail = 0;
const check = (label, cond, detail) => {
  if (cond) { ok++; console.log('  ok   ' + label); }
  else { fail++; console.log('  FAIL ' + label + (detail !== undefined ? ' · ' + JSON.stringify(detail) : '')); }
};

function load(idx) {
  let nameIdx = idx;
  eval(grab('nameKey')); eval(grab('nameDist')); eval(grab('nameResolveToken'));
  return { resolve: (t) => nameResolveToken(t), key: (t) => nameKey(t) };
}

const full = JSON.parse(fs.readFileSync('names.json', 'utf8'));
const stale = { places: full.places, people: full.people, guardPlace: full.guardPlace, guardPerson: full.guardPerson };
delete stale.narrow;

const A = load(full);    // the index this build ships
const B = load(stale);   // the 518 index his browser was actually holding

console.log('the fault he reported, on the index his browser had (no narrow field)');
check('"company" is NOT rewritten into Combeni', B.resolve('company') === null, B.resolve('company'));
check('and it is still refused on the shipped index', A.resolve('company') === null, A.resolve('company'));

console.log('the wider allowance is what the missing field disabled, so prove it is the only thing lost');
check('the guard is armed on the shipped index', A.key('company') !== '' && full.narrow.indexOf(A.key('company')) >= 0);
check('Viralim resolves to Verulam WITH the guard', A.resolve('Viralim') === 'Verulam', A.resolve('Viralim'));
/* THE DEGRADATION IS THE POINT, and it must be the safe one. Without `narrow` the resolver cannot prove any sound is
   free, so it refuses to widen and a three-edit name like Viralim is left as heard. That LOSES the Verulam fix for
   as long as the index is stale, and loses nothing else. Losing a correction is the acceptable failure; inventing
   one is not. */
check('without the guard it refuses to widen, so Viralim is left as heard',
  B.resolve('Viralim') === null, B.resolve('Viralim'));
check('and "company" is refused either way, which is the fault he reported',
  B.resolve('company') === null && A.resolve('company') === null, [B.resolve('company'), A.resolve('company')]);

console.log('every ordinary word the wider allowance ever damaged, on the stale index too');
for (const w of ['position','already','tonight','sitting','basement','America','company','country','coming','combine'])
  check(`"${w}" is never rewritten`, B.resolve(w) === null && A.resolve(w) === null, [B.resolve(w), A.resolve(w)]);

console.log('a name one edit from a held one needs no widening at all, so a stale index still fixes it');
for (const w of ['KwaMboni','Dallstrom'])
  check(`"${w}" reaches a held name on both indexes`, B.resolve(w) !== null && A.resolve(w) !== null, [B.resolve(w), A.resolve(w)]);
console.log('a name three edits away is the only thing the guard unlocks');
for (const w of ['Viralim','Virilim'])
  check(`"${w}" reaches a held name only WITH the guard`, A.resolve(w) !== null && B.resolve(w) === null, [B.resolve(w), A.resolve(w)]);

console.log('the rewrites that were always right are unchanged');
for (const [from, to] of [['Annelise','Annalize'],['Anneliese','Annalize'],['Annalise','Annalize'],['Dahlstrom','Dullstroom'],['Dallstrom','Dullstroom']])
  check(`${from} -> ${to}`, A.resolve(from) === to, A.resolve(from));

console.log('the floors and the ordinary-word guard still hold');
for (const w of ['whats',"what's",'cane','Thea','TI','for','and'])
  check(`"${w}" is left alone`, A.resolve(w) === null, A.resolve(w));

console.log('the whole corpus, on the index this build ships');
const readings = JSON.parse(fs.readFileSync('/tmp/readings.json', 'utf8'));
const changes = new Set();
for (const line of readings)
  for (const tok of line.split(/[^A-Za-z]+/))
    if (tok) { const r = A.resolve(tok); if (r) changes.add(tok.toLowerCase() + '->' + r); }
console.log('   ' + readings.length + ' readings, ' + changes.size + ' distinct rewrites: ' + [...changes].join(', '));
const allowed = new Set(['annalise->Annalize','annelise->Annalize','anneliese->Annalize','dahlstrom->Dullstroom','dallstrom->Dullstroom','viralum->Verulam','virilim->Verulam','virilum->Verulam']);
const stray = [...changes].filter(c => !allowed.has(c));
check('no rewrite over his own speech is anything but intended', stray.length === 0, stray);

console.log('\n' + ok + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
