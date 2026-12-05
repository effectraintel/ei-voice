/* Build 511: the screen shows what the voice said, when it says it.
   The pieces are lifted out of live.html and run, not copied. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
};

console.log('the draw happens at the buffer\u2019s real start time');
const b0 = src.indexOf('  if (typeof onAir === \'function\') {');
const b1 = src.indexOf('  playAt += buf.duration;', b0);
ok('playPcm takes an onAir callback', /function playPcm\(b64, mime, onAir\) \{/.test(src));
ok('the callback is scheduled after the buffer is started', b0 > 0 && b0 > src.indexOf('src.start(playAt);', b0 - 900));
ok('the callback is scheduled before playAt is advanced', b0 > 0 && b1 > b0);

// run the scheduling block for real, with a clock and a captured timer
const block = src.slice(b0, b1);
const scheduled = [];
const runAir = (playAt, now) => {
  const ctx = { currentTime: now };
  const fn = new Function('playAt', 'ctx', 'setTimeout', 'onAir', block + '\n return playAt;');
  let fired = 0;
  fn(playAt, ctx, (cb, ms) => { scheduled.push(ms); }, () => { fired++; });
  return fired;
};
runAir(12.5, 12.0);
ok('a buffer starting half a second out waits half a second', scheduled[0] === 500, String(scheduled[0]));
scheduled.length = 0;
runAir(12.0, 12.0);
ok('a buffer starting now waits nothing', scheduled[0] === 0, String(scheduled[0]));
scheduled.length = 0;
runAir(11.0, 12.0);
ok('a start in the past is clamped to zero, never negative', scheduled[0] === 0, String(scheduled[0]));

console.log('the voice is the only thing that draws a model sentence');
ok('the transcript no longer draws', src.indexOf('engineSpokeNow(); appendLive(\'engine\', outText);') < 0);
ok('the transcript still reaches the pump', /try \{ mouthTextChunk\(outText\); \}/.test(src));
ok('the transcript still clears the silence watch', /engineSpokeNow\(\);\s*\n\s*\/\* BUILD 511/.test(src));
ok('the pump asks for the draw', /sayWithVoice\(out, \{ draw: true \}\)/.test(src));
ok('sayWithVoice draws only when asked', /\(opts && opts\.draw\) \? \(\) => drawSpoken\(line\) : null/.test(src));

console.log('nothing is ever lost in silence');
ok('a typed or muted turn draws at once', /if \(!mouthMaySound\(\)\) \{ drawSpoken\(out\); return; \}/.test(src));
ok('a failed voice draws at once', /catch\(\(e\) => \{\s*\n\s*\/\* The voice could not say it/.test(src));
ok('a sentence given up after its retries is drawn', /drawSpoken\(out\);\s*\n\s*\}\s*\n\s*try \{\s*\n\s*logLine\('mouth\.held'/.test(src));
ok('handed lines still draw themselves', /try \{ appendLive\('engine', line\); \}/.test(src));

console.log('drawSpoken is one door to the screen, and it says nothing when there is nothing');
const d0 = src.indexOf('function drawSpoken(text) {');
const d1 = src.indexOf('async function sayWithVoice(', d0);
ok('drawSpoken was found', d0 > 0 && d1 > d0);
const seen = [];
const drawSpoken = new Function('appendLive', src.slice(d0, d1) + '; return drawSpoken;')((w, t) => seen.push([w, t]));
drawSpoken('  No worries at all, Boss.  ');
drawSpoken('');
drawSpoken(null);
drawSpoken('   ');
ok('it draws one trimmed engine line', seen.length === 1 && seen[0][0] === 'engine' && seen[0][1] === 'No worries at all, Boss.', JSON.stringify(seen));
ok('an empty sentence draws nothing', seen.length === 1);

console.log('a throwing screen cannot stop the voice');
const seen2 = [];
const drawSpoken2 = new Function('appendLive', src.slice(d0, d1) + '; return drawSpoken;')(() => { throw new Error('dom gone'); });
let threw = false;
try { drawSpoken2('Hello Boss.'); } catch (e) { threw = true; }
ok('a broken DOM is swallowed', threw === false);

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
