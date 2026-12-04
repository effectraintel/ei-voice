/* test-latency-479.mjs · build 479, 5 Dec 2026
   Boss: "Let's go for the second of silence... I'm still browsing voices"
   The route must be asked while he is still talking, and a guess must still never reach a money question.
   These assertions EXECUTE the helpers lifted out of live.html rather than grep for them. */
import fs from 'fs';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? '  -> ' + String(d).slice(0, 160) : '')); } };

const html = fs.readFileSync('live.html', 'utf8');
const start = html.indexOf('let routeWarm = null;');
const end = html.indexOf('function shelfHoldsTheVoice');
ok(start > 0 && end > start, 'the helpers are where the test expects them');
const code = html.slice(start, end);

const asked = [];
const logs = [];
const factory = new Function('lakeAsk', 'logLine', code + `
  return { routeNorm, warmRoute, routeWarmFor, routeWarmFromPartial,
           ROUTE_STABLE_MS, ROUTE_SPEC_MAX,
           peek: () => ({ part: routePart, calls: routeSpecCalls, warm: routeWarm }) };`);
const H = factory((t) => { asked.push(t); return Promise.resolve({ route: 'talk', intent: 'x' }); },
                  (f, m) => logs.push(f + ' · ' + m));

const realNow = Date.now;
let clock = 1000000;
Date.now = () => clock;

console.log('\n1. the words, not the punctuation');
ok(H.routeNorm("Yeah, maybe, you know, while you're waiting, you can sing a song.")
   === H.routeNorm('Yeah. Maybe, you know while you\u2019re waiting you can sing a song.'),
   'the probe reading and the ear reading are the same sentence');
ok(H.routeNorm('Please read my bank balance.') === H.routeNorm('please read my bank balance'),
   'case and the full stop do not matter');
ok(H.routeNorm('Please read my bank balance.') !== H.routeNorm('Please read my bank balance now'),
   'one added word is a different sentence');
ok(H.routeNorm('Nadia van Zyl') !== H.routeNorm('Nadia van Zy'),
   'one missing letter is a different sentence');
ok(H.routeNorm('') === '' && H.routeNorm(null) === '', 'nothing normalises to nothing');

console.log('\n2. a reading must hold still before it is worth asking');
const line = 'Please read my bank balance for me';
ok(H.routeWarmFromPartial('Please read my bank') === null && asked.length === 0,
   'four words in and nothing is asked yet, the reading may still be growing');
clock += 100;
ok(H.routeWarmFromPartial(line) === null, 'a changed reading starts its own clock');
clock += 200;
ok(H.routeWarmFromPartial(line) === null && asked.length === 0,
   'still inside the stability window, so still nothing is asked');
clock += H.ROUTE_STABLE_MS;
const p = H.routeWarmFromPartial(line);
ok(p !== null && asked.length === 1, 'a reading unchanged for the window is asked, once', asked.length);
ok(String(asked[0]) === line, 'and it is asked about HIS words, not a rewrite', asked[0]);
ok(H.routeWarmFromPartial(line) === null && asked.length === 1, 'the same reading is never asked twice');

console.log('\n3. too little said is not a question');
clock += 5000;
ok(H.routeWarmFromPartial('yeah okay') === null, 'two words is not a sentence');

console.log('\n4. the settled sentence must be the same words');
/* a FRESH instance, and the clock only ever moves forward: a rewound clock made the stability window
   unopenable in the first draft of this test, which failed the code for the test's own mistake. */
asked.length = 0;
const H4 = factory((t) => { asked.push(t); return Promise.resolve({ route: 'talk', intent: 'x' }); }, () => {});
clock += 10000;
H4.routeWarmFromPartial(line); clock += 100;
H4.routeWarmFromPartial(line); clock += H4.ROUTE_STABLE_MS;
const fired = H4.routeWarmFromPartial(line);
ok(fired !== null, 'a route is in flight');
ok(H4.routeWarmFor(line) === fired, 'the settled sentence uses it when the words match');
ok(H4.routeWarmFor('Please read my bank balance for me now') === null,
   'a settled sentence with one more word REFUSES it, so a guess cannot act');
ok(H4.routeWarmFor('Please read my bank balance') === null, 'a shorter one refuses it too');
clock += 16000;
ok(H4.routeWarmFor(line) === null, 'and an old one is refused however well it matches');

console.log('\n5. the engine\'s ideas are bounded');
asked.length = 0;
const H5 = factory((t) => { asked.push(t); return Promise.resolve({ route: 'talk', intent: 'x' }); }, () => {});
let firedCount = 0;
for (let i = 0; i < 8; i++) {
  const t = 'please read my bank balance for me number ' + i;
  H5.routeWarmFromPartial(t); clock += 100;
  H5.routeWarmFromPartial(t); clock += H5.ROUTE_STABLE_MS;
  if (H5.routeWarmFromPartial(t)) firedCount++;
}
ok(firedCount <= H5.ROUTE_SPEC_MAX, 'at most ' + H.ROUTE_SPEC_MAX + ' speculative asks a turn, found ' + firedCount);
ok(asked.length <= H5.ROUTE_SPEC_MAX, 'and no more calls than that were made', asked.length);

console.log('\n6. it is wired to the only place his words exist before he stops');
ok(html.includes('try { routeWarmFromPartial(t); } catch (e) {}'), 'the probe partial asks the route');
const probeIdx = html.indexOf('probeText = t; probeAt = Date.now();');
ok(probeIdx > 0 && html.indexOf('routeWarmFromPartial(t)', probeIdx) - probeIdx < 400,
   'asked at the moment the probe reading arrives, not later');
ok(html.includes('routePart = null; routeSpecCalls = 0;'), 'a new turn starts clean');

Date.now = realNow;
console.log('\n' + (fail ? fail + ' FAILED' : 'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail ? 1 : 0);
