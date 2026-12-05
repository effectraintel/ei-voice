const fs = require('fs');
const html = fs.readFileSync('live.html', 'utf8');

// lift the three helpers out of the page as deployed, rather than re-implementing them
function grab(name) {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing ' + name);
  let depth = 0, started = false;
  for (let j = i; j < html.length; j++) {
    if (html[j] === '{') { depth++; started = true; }
    else if (html[j] === '}') { depth--; if (started && depth === 0) return html.slice(i, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}
let nameIdx = JSON.parse(fs.readFileSync('names.json', 'utf8'));
eval(grab('nameKey'));
eval(grab('nameDist'));
eval(grab('nameResolveToken'));

let ok = 0, fail = 0;
const check = (label, cond, detail) => {
  if (cond) { ok++; console.log('  ok   ' + label); }
  else { fail++; console.log('  FAIL ' + label + (detail !== undefined ? ' · ' + detail : '')); }
};

console.log('the two misses he reported');
check('Viralum resolves to Verulam', nameResolveToken('Viralum') === 'Verulam', nameResolveToken('Viralum'));
check('Virilum resolves to Verulam', nameResolveToken('Virilum') === 'Verulam', nameResolveToken('Virilum'));
check('a correct Verulam is left exactly as it is', nameResolveToken('Verulam') === null, nameResolveToken('Verulam'));

console.log('the damage the wider allowance caused before the guard, all still untouched');
for (const w of ['position','already','tonight','sitting','basement','America'])
  check(`"${w}" is not rewritten into a town`, nameResolveToken(w) === null, nameResolveToken(w));

console.log('the rewrites that already worked are unchanged');
for (const [from, to] of [['Annelise','Annalize'],['Anneliese','Annalize'],['Dahlstrom','Dullstroom'],['Dallstrom','Dullstroom'],['Dalstroom','Dullstroom']])
  check(`${from} -> ${to}`, nameResolveToken(from) === to, nameResolveToken(from));

console.log('the short-word floor and the guard still hold');
for (const w of ['whats',"what's",'cane','Thea','TI'])
  check(`"${w}" is left alone`, nameResolveToken(w) === null, nameResolveToken(w));

console.log('the guard is present and sized');
check('names.json carries the withheld skeletons', Array.isArray(nameIdx.narrow) && nameIdx.narrow.length > 1000, nameIdx.narrow && nameIdx.narrow.length);
check("Verulam's sound is free to widen", nameIdx.narrow.indexOf(nameKey('Verulam')) < 0);
check("Boston's sound is withheld", nameIdx.narrow.indexOf(nameKey('Boston')) >= 0);

console.log('the whole corpus, end to end');
const readings = JSON.parse(fs.readFileSync('/tmp/readings.json', 'utf8'));
let changes = [];
for (const line of readings) {
  for (const tok of line.split(/[^A-Za-z]+/)) {
    if (!tok) continue;
    const r = nameResolveToken(tok);
    if (r) changes.push([tok, r]);
  }
}
const uniq = [...new Set(changes.map(c => c[0].toLowerCase() + '->' + c[1]))];
console.log('   ' + readings.length + ' readings, ' + uniq.length + ' distinct rewrites');
for (const u of uniq) console.log('     ' + u);
const allowed = new Set(['annalise->Annalize','annelise->Annalize','anneliese->Annalize','dahlstrom->Dullstroom','dallstrom->Dullstroom','dalstroom->Dullstroom','viralum->Verulam','virilum->Verulam']);
const stray = uniq.filter(u => !allowed.has(u));
check('every rewrite over his own speech is one of the intended ones', stray.length === 0, stray.join(', '));
check('the corpus produces no ordinary word rewritten into a place', !uniq.some(u => /^(position|already|tonight|sitting|basement|america)->/.test(u)));

console.log('\n' + ok + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
