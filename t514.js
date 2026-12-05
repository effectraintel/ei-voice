/* Build 514: one breath, not a campaign speech.
   The line is composed by the REAL block lifted out of live.html, and the screen map is the real one. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
};

/* the eleven acts the route really returns for "what can you do?" */
const NAMES = [
  'read your cash position',
  'read your card balance and its headroom',
  "read yesterday's payments",
  "read today's payments",
  'read the payments on a named day',
  'read the payments of the last few days',
  'read what he has spent this month',
  'read what has come in',
  'read what the credit card has spent this month',
  'read the transfers between his own accounts',
  'read what is going on in his accounts'
];

const c0 = src.indexOf('        const line = (names.length');
const c1 = src.indexOf("        logLine('route.capability'", c0);
ok('the capability line block was found', c0 > 0 && c1 > c0);

const compose = (names, rest) => {
  let captured = null;
  const withScreen = (line, extra) => { captured = extra; return line; };
  const body = src.slice(c0, c1);
  const line = new Function('names', 'rest', 'withScreen', body + '\nreturn line;')(names, rest, withScreen);
  return { line, screen: captured };
};

console.log('the eulogy is gone');
const full = compose(NAMES, 0);
ok('the spoken line is a breath, not a list', full.line.length < 200, full.line.length + ' chars');
ok('it names the count', /Boss, 11 things today/.test(full.line), full.line);
ok('it names the first three only', full.line.indexOf('read your cash position') > 0
  && full.line.indexOf('read your card balance and its headroom') > 0
  && full.line.indexOf("read yesterday's payments") > 0);
ok('it does not read the fourth aloud', full.line.indexOf("read today's payments") < 0);
ok('it says the rest are on the screen', /and 8 more, all of them on your screen/.test(full.line), full.line);
ok('the old closing sermon is gone', full.line.indexOf('Everything else is unmapped') < 0);
ok('the old 539-character line is gone', full.line.indexOf('; ') < 0, full.line);

console.log('nothing is lost: the screen carries all eleven');
ok('a screen line was registered', typeof full.screen === 'string' && full.screen.length > 200, String(full.screen && full.screen.length));
ok('it carries the count', /All 11 acts the door holds today/.test(full.screen || ''));
NAMES.forEach((n) => ok('screen carries "' + n + '"', (full.screen || '').indexOf(n) >= 0));

console.log('short lists are spoken whole, with nothing to hide');
const three = compose(NAMES.slice(0, 3), 0);
ok('three acts are all said', three.line.indexOf('read your cash position') > 0
  && three.line.indexOf("read yesterday's payments") > 0);
ok('no screen extra is registered for three', three.screen === null);
ok('the sentence closes properly', /on your screen\.|\.$/.test(three.line) && three.line.slice(-1) === '.', three.line);
const one = compose(['read your cash position'], 0);
ok('one act reads as a thing, not things', /Boss, 1 thing today: read your cash position\./.test(one.line), one.line);
const none = compose([], 0);
ok('an empty register says so plainly', /nothing is being done/.test(none.line), none.line);
const withRest = compose(NAMES, 1);
ok('another act in the breath is still named as not acted on', /The other act in that breath is not being acted on\./.test(withRest.line), withRest.line);
ok('and that stays short too', withRest.line.length < 300, withRest.line.length + ' chars');

console.log('the screen map is one door, used once');
const m0 = src.indexOf('const lineScreens = new Map();');
const m1 = src.indexOf('function drawSpoken(text) {', m0);
ok('the map was found', m0 > 0 && m1 > m0);
const drawn = [];
const map = new Function('appendLive', src.slice(m0, m1)
  + '; return { withScreen, drawScreenFor, lineScreens };')((w, t) => drawn.push([w, t]));
map.withScreen('short line.', 'All 11 acts.');
map.drawScreenFor('short line.');
map.drawScreenFor('short line.');
ok('the extra is drawn once, in the engine block', drawn.length === 1 && drawn[0][0] === 'engine' && drawn[0][1] === 'All 11 acts.', JSON.stringify(drawn));
ok('the entry is used up', map.lineScreens.size === 0);
map.drawScreenFor('a line nobody registered');
ok('an unregistered line draws nothing', drawn.length === 1);
for (let i = 0; i < 30; i++) map.withScreen('line ' + i, 'extra ' + i);
ok('the map cannot grow without bound', map.lineScreens.size <= 21, String(map.lineScreens.size));

console.log('drawn at the instant the voice starts, never before');
ok('drawScreenFor is called in mouthSpeakTts after the line is drawn',
  /try \{ appendLive\('engine', line\); \} catch \(e\) \{\}\s*\n\s*\/\* BUILD 514[^]*?drawScreenFor\(line\)/.test(src));
ok('nothing draws a screen extra on the transcript path', (src.match(/drawScreenFor\(/g) || []).length === 2,
  String((src.match(/drawScreenFor\(/g) || []).length));

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
