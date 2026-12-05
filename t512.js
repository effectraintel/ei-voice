/* Build 512: the words go on screen on the same clock that plays the sound.
   The polling block is lifted out of live.html and run against a virtual clock. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
};

const s0 = src.indexOf('      const at = playAt;');
const s1 = src.indexOf('    } catch (e) {}\n  }\n  playAt += buf.duration;', s0);
ok('the polling block was found', s0 > 0 && s1 > s0);
const block = src.slice(s0, s1);

/* a virtual clock: timers run in order, and the context clock moves only if we let it */
function run(opts) {
  const o = opts || {};
  const logs = [];
  let now = 1000;                       // wall clock, ms
  let audio = o.audioStart === undefined ? 12.0 : o.audioStart;
  const ctx = { state: o.state || 'running', get currentTime() { return audio; } };
  const timers = [];
  let air = 0, airAt = null;
  const setTimeoutFake = (fn, ms) => { timers.push({ at: now + (ms || 0), fn }); };
  const fakeDate = { now: () => now };
  const logLine = (f, t) => logs.push([f, t]);
  const onAir = () => { air++; airAt = now - 1000; };
  const fn = new Function('playAt', 'ctx', 'logLine', 'onAir', 'setTimeout', 'Date', block);
  fn(o.playAt === undefined ? 12.5 : o.playAt, ctx, logLine, onAir, setTimeoutFake, fakeDate);
  // drive the virtual clock up to `o.until` ms of wall time
  const until = o.until === undefined ? 2000 : o.until;
  let guard = 0;
  while (timers.length && guard++ < 5000) {
    timers.sort((a, b) => a.at - b.at);
    const t = timers[0];
    if (t.at - 1000 > until) break;
    timers.shift();
    now = t.at;
    if (o.advance !== false) audio = Math.min(o.playAt === undefined ? 12.5 : o.playAt, audio + 0.04);
    t.fn();
  }
  return { air, airAt, logs };
}

console.log('a running context: the word waits for its own sound');
const a = run({ playAt: 12.5, audioStart: 12.0, until: 2000 });
ok('the draw fired exactly once', a.air === 1, String(a.air));
ok('it did not fire at once', a.airAt > 0, String(a.airAt));
ok('it fired at about half a second, when the clock reached the buffer', a.airAt >= 400 && a.airAt <= 560, String(a.airAt));
ok('it logged what it waited and the context state',
  a.logs.length === 1 && /waited 500ms/.test(a.logs[0][1]) && /context running/.test(a.logs[0][1]),
  JSON.stringify(a.logs[0]));

console.log('a frozen context (iOS interrupted): the word does NOT run ahead of the sound');
const b = run({ playAt: 12.5, audioStart: 12.0, advance: false, state: 'suspended', until: 20000 });
ok('the draw still fired, so the words are never lost', b.air === 1, String(b.air));
ok('but not before the clock moved', b.airAt > 7000, String(b.airAt));
ok('it says plainly that the clock never reached it',
  b.logs.length === 1 && /never reached it/.test(b.logs[0][1]), JSON.stringify(b.logs[0]));
ok('it names the suspended context', /context suspended/.test(b.logs[0][1]));

console.log('a buffer already in the air draws at once');
const c = run({ playAt: 12.0, audioStart: 12.0, until: 100 });
ok('one draw', c.air === 1, String(c.air));
ok('immediately', c.airAt === 0, String(c.airAt));
ok('and says so', /already in the air/.test(c.logs[0][1]), JSON.stringify(c.logs[0]));

console.log('a queued second sentence waits its turn');
const d = run({ playAt: 15.5, audioStart: 12.0, until: 5000 });
ok('it did not draw with the first sentence', d.airAt >= 3000, String(d.airAt));
ok('the wait it reports is the queue depth', /waited 3500ms/.test(d.logs[0][1]), JSON.stringify(d.logs[0]));

console.log('the wall clock is no longer what decides');
ok('no setTimeout is given the lead directly', !/setTimeout\(\(\) => \{ try \{ onAir\(\); \} catch \(e\) \{\} \}, lead\)/.test(src));
ok('the draw polls the audio clock', /ctx\.currentTime >= at - 0\.005/.test(src));
ok('the bound is 8 seconds', /Date\.now\(\) - startedAt > 8000/.test(src));

console.log('the draw is recorded');
ok('draw.sentence is logged', /logLine\('draw\.sentence'/.test(src));
ok('draw.air is logged', /logLine\('draw\.air'/.test(src));

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
