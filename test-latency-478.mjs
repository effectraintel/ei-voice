/* test-latency-478.mjs · build 478, 5 Dec 2026

Boss approved the first two levers at 00:13. Both are about the same thing: nothing may sit in front of a voice
that is already free to speak, and nothing may be acted on that was read from half a sentence.

  1. THE ROUTE IS ASKED WHILE THE BREATH SETTLES, and its answer is used ONLY when the settled sentence is
     exactly the one it was asked about. A near match is not a match: the settle window exists precisely
     because a final can be joined by the rest of the same breath, so a route on half a sentence is a guess.
  2. THE SHELF WRITE HOLDS THE VOICE ONLY WHEN THE LINE IS THE SHELF CLAIM. A declaration line claims what the
     door is about to do, so it needs nothing from the write; "it is on your shelf" still waits for it.

This file EXECUTES the three helpers rather than grepping for them, because a rule that is only written down is
not a rule. The two source checks at the end are there to prove the helpers are actually wired in.
*/
import fs from 'fs';

const html = fs.readFileSync('live.html', 'utf8');
let pass = 0, fail = 0;
const ok = (c, w) => { if (c) { pass++; console.log('  ok   ' + w); } else { fail++; console.log('  FAIL ' + w); } };

/* ---- the helpers, lifted out and run for real ---- */
const start = html.indexOf('let routeWarm = null;');
const end = html.indexOf("return !String(declaration || '').trim();");
ok(start > 0 && end > start, 'the 478 helpers are present in live.html');
const src = html.slice(start, html.indexOf('}', end) + 1);

let asked = [];
const build = (lake) => new Function('lakeAsk', 'Date', src + '\nreturn { warmRoute, routeWarmFor, shelfHoldsTheVoice, _state: () => routeWarm };')(lake, Date);

console.log('\n1. the route is asked once per sentence, never twice');
{
  const h = build((t) => { asked.push(t); return Promise.resolve({ route: 'talk', ms: 500 }); });
  h.warmRoute('please read my bank balance for me');
  h.warmRoute('please read my bank balance for me');
  ok(asked.length === 1, 'the same sentence is not asked a second time (' + asked.length + ' ask)');
  h.warmRoute('a different sentence entirely');
  ok(asked.length === 2, 'a different sentence is a new ask (' + asked.length + ' asks)');
}

console.log('\n2. an early answer is used ONLY for the exact sentence');
{
  asked = [];
  const h = build((t) => { asked.push(t); return Promise.resolve({ route: 'act', ms: 900 }); });
  h.warmRoute('read my bank balance');
  ok(h.routeWarmFor('read my bank balance') !== null, 'the exact settled sentence reuses the early answer');
  ok(h.routeWarmFor('read my bank balance please') === null, 'a longer settled sentence does NOT reuse it');
  ok(h.routeWarmFor('read my bank') === null, 'a shorter one does not either');
  ok(h.routeWarmFor('read my bank balances') === null, 'one letter is enough to refuse the match');
  ok(h.routeWarmFor('') === null, 'an empty sentence never matches');
}

console.log('\n3. a stale early answer cannot be acted on');
{
  const h = build(() => Promise.resolve({ route: 'talk' }));
  h.warmRoute('what is the weather in ballito');
  const stale = Date.now() + 20000;
  ok(h.routeWarmFor('what is the weather in ballito', stale) === null, 'an answer older than 15s is refused');
}

console.log('\n4. the shelf holds the voice only when the line IS the shelf claim');
{
  const h = build(() => Promise.resolve({}));
  ok(h.shelfHoldsTheVoice('') === true, 'no declaration means the pointer is the line, so the write is awaited');
  ok(h.shelfHoldsTheVoice('   ') === true, 'whitespace is not a declaration either');
  ok(h.shelfHoldsTheVoice('Boss, I am going to perform this action now: read your cash position')
    === false, 'a declaration line does not wait for the write');
}

console.log('\n5. the helpers are actually wired in, not just defined');
{
  const settle = (html.match(/function heardSettle\(text, why\)[\s\S]{0,2000}?\n\}/) || [''])[0];
  ok(settle.includes('warmRoute(t)'), 'the route is warmed when the reader\u2019s words arrive');
  ok(settle.indexOf('warmRoute(t)') < settle.indexOf('SETTLE_MS'),
    'it is warmed before the settle window runs, which is the whole point');
  ok(html.includes('routeWarmFor(acted)'), 'the commit asks for the early answer');
  ok(html.includes("logLine('route.warm.discarded'"),
    'a changed sentence is thrown away out loud rather than acted on');
  ok(/if \(shelfHoldsTheVoice\(decl\)\) \{\s*\n\s*kept = await keepMoneyCard/.test(html),
    'the write is awaited only when the line claims the shelf');
  const gate = html.slice(html.indexOf('if (shelfHoldsTheVoice(decl))'), html.indexOf('const pointer = kept'));
  ok((gate.match(/keepMoneyCard\(acted, m\)/g) || []).length === 2,
    'the card is still written on BOTH paths, so nothing is lost by moving it behind the voice');
  ok(gate.includes("logLine('shelf.behind.failed'"), 'a write that fails behind the voice is recorded');
}

console.log('\n' + (fail ? fail + ' FAILED' : 'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail ? 1 : 0);
