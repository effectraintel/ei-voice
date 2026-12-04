/* test-provisional-words.mjs · build 474, 4 Dec 2026

Boss: "the delay sits between my talking and when the first text of my words hits my screen."

472 taught the lesson that a grep cannot find a name that no longer exists, so this file does not grep for
a feature: it RUNS drawProvisional and settleProvisional against a fake DOM and asserts what the screen
would show. The point is that his words appear once, immediately, and are then replaced in place.
*/
import fs from 'fs';

const html = fs.readFileSync('live.html', 'utf8');
let pass = 0, fail = 0;
const ok = (c, w) => { if (c) { pass++; console.log('  ok   ' + w); } else { fail++; console.log('  FAIL ' + w); } };

/* ---- a DOM small enough to reason about, big enough to be honest ---- */
function makeEl(tag) {
  const set = new Set();
  const el = {
    tagName: tag, className: '', textContent: '', children: [],
    classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { return sel === '.said' ? this.said : null; },
  };
  if (tag === 'turn') el.said = makeEl('div');
  return el;
}
const document = { createElement: makeEl };

const turns = { you: null, engine: null };
const said = { you: '', engine: '' };
const streamMode = { you: null, engine: null };
const logEl = { scrollTop: 0, scrollHeight: 100 };
const added = [];
const logs = [];

function addTurn(who) {
  const t = makeEl('turn');
  t.className = 'turn ' + who;
  added.push(t);
  return t;
}
const isNoise = (t) => /^(um+|uh+|hmm+|mm+|ah+)$/i.test(String(t).trim());
const logLine = (facility, text, extra) => logs.push({ facility, text, extra });
const heardLine = (note, text) => ({ main: text, tag: note });

/* ---- load the real code out of the page, not a copy of it ---- */
const start = html.indexOf('let provTurn = null');
const end = html.indexOf('function appendLive(who, text) {');
ok(start > 0 && end > start, 'the provisional block is present in live.html');
const src = html.slice(start, end);
const api = new Function('document', 'turns', 'said', 'streamMode', 'logEl', 'addTurn', 'isNoise', 'logLine', 'heardLine', 'READER',
  src + '\nreturn { drawProvisional, settleProvisional, state: () => ({ provTurn, provWords, provAt }) };'
)(document, turns, said, streamMode, logEl, addTurn, isNoise, logLine, heardLine, 'scribe');

console.log('\n1. the ear\'s words go on screen at once');
const drew = api.drawProvisional('what is the weather in ballito');
ok(drew === true, 'drawProvisional reports it drew something');
ok(added.length === 1, 'exactly one turn block was created (got ' + added.length + ')');
ok(added[0].said.textContent === 'what is the weather in ballito', 'and it holds the ear\'s words');
ok(added[0].classList.contains('prov'), 'the block is marked provisional, so the dimming is honest');

console.log('\n2. the reader\'s words replace them, in the same block');
logs.length = 0;
const settled = api.settleProvisional('what is the weather in Ballito?');
ok(settled === true, 'settleProvisional reports a replacement');
ok(added.length === 1, 'NO second block was created (still ' + added.length + ')');
ok(added[0].said.textContent === 'what is the weather in Ballito?', 'the block now holds the settled words');
ok(!added[0].classList.contains('prov'), 'and the provisional mark is gone');
ok(said.you === 'what is the weather in Ballito?', 'the glue state starts from the settled words, not the ear\'s');
const provLog = logs.find((l) => l.facility === 'hear.prov');
ok(!!provLog, 'the win is recorded as hear.prov');
ok(provLog && provLog.extra && provLog.extra.reader === 'scribe', 'and it names which reader settled it');
ok(api.state().provTurn === null, 'nothing is left waiting for a settlement');

console.log('\n3. a noise is not drawn as his words');
const before = added.length;
ok(api.drawProvisional('um') === false, 'a filler is refused');
ok(added.length === before, 'and no block was made for it');
ok(api.drawProvisional('   ') === false, 'empty text is refused');

console.log('\n4. two ear closes cannot stack two lines');
api.drawProvisional('first hearing');
api.drawProvisional('first hearing corrected');
/* Reuse is the point: his previous turn's block is still the current one, so a second close must not stack
   a second line. Zero new blocks is the pass. */
ok(added.length === before, 'the second draw reuses the block, creating none (got ' + (added.length - before) + ' new)');
ok(added[added.length - 1].said.textContent === 'first hearing corrected', 'and it holds the newer words');
api.settleProvisional('first hearing, settled');

console.log('\n5. the words are drawn BEFORE the reader is asked, and the answer still waits');
const branch = html.slice(html.indexOf("if (READER === 'ear') { heardSettle(text, why); scribeDone(); }"));
const line = branch.slice(0, branch.indexOf('\n'));
ok(line.indexOf('drawProvisional(text)') > -1, 'the draw is on the turn-close line');
ok(line.indexOf('drawProvisional(text)') < line.indexOf('readerCarry(text, why)'),
  'and it happens BEFORE the reader is asked for better words');
ok(html.indexOf("logLine('hear.prov'") > 0, 'the settlement is logged');

console.log('\n6. the build says what it is');
/* The NUMBER changes every build, so this compares the page against build.txt rather than pinning a digit. */
const pageNo = (html.match(/const BUILD_NO = (\d+);/) || [])[1];
const fileNo = fs.readFileSync('build.txt', 'utf8').trim();
ok(!!pageNo && pageNo === fileNo, 'BUILD_NO agrees with build.txt (' + pageNo + ' / ' + fileNo + ')');
ok(/\.turn\.you\.prov \.said/.test(html), 'the provisional style exists');

console.log('\n' + (fail ? fail + ' FAILED' : 'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail ? 1 : 0);
