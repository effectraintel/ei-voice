/* Build 509: the ear must come back by itself after the phone sleeps.
   Every check runs the REAL functions lifted out of live.html, not a copy of them. */
const fs = require('fs');
const src = fs.readFileSync('live.html', 'utf8');

const start = src.indexOf('let wakeRebuild = false;');
const endMark = "  startChannel('wake');\n  return v;\n}";
const end = src.indexOf(endMark);
if (start < 0 || end < 0) { console.error('could not lift the wake block'); process.exit(1); }
const block = src.slice(start, end + endMark.length);

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  <' + detail + '>' : '')); }
}

function run(S) {
  const fn = new Function('S', `
    let ws = S.ws, sessionUp = S.sessionUp, listening = S.listening, busy = S.busy, connecting = S.connecting;
    let doorGen = 0, autoStarted = false, greeting = S.greeting || false, greetWatch = null;
    let micWatchTries = 0, micStream = S.micStream, playCtx = S.playCtx, micCtx = S.micCtx;
    const typedMode = !!S.typed;
    function typed() { return typedMode; }
    const lines = [];
    function logLine(kind, text, o) { lines.push({ kind, text, o: o || {} }); }
    const calls = { startChannel: [], rebuildMic: 0, shutDoor: 0, openListening: 0, setState: [], hint: [] };
    function startChannel(where) { calls.startChannel.push(where); }
    function rebuildMic() { calls.rebuildMic++; }
    function shutDoor() { calls.shutDoor++; }
    function openListening() { calls.openListening++; }
    function setState(s) { calls.setState.push(s); }
    function hint(h) { calls.hint.push(h); }
    function primeAudioSession() {}
    ${block}
    const verdict = earVerdict();
    let acted = null;
    if (S.act) acted = wakeTheEar('visible');
    return { verdict, acted, calls, lines,
      state: { ws, sessionUp, listening, wakeRebuild, wakeWasListening, wakeStartedAt } };
  `);
  return fn(S);
}

const OPEN = 1, CLOSED = 3;
const ctx = (state) => ({ state, resume() {} });
const mic = (readyState) => ({ getAudioTracks: () => [{ readyState }] });

console.log('the verdict names the link that broke, in chain order');
ok('no session at all is shut', run({ sessionUp: false, connecting: false }).verdict === 'shut');
ok('an open in flight is opening, not a fault', run({ sessionUp: false, connecting: true }).verdict === 'opening');
ok('a claimed session with no socket is a dead channel',
  run({ sessionUp: true, ws: null }).verdict === 'channel');
ok('a socket the phone closed is a dead channel',
  run({ sessionUp: true, ws: { readyState: CLOSED } }).verdict === 'channel');
ok('a live socket with no microphone is a dead microphone',
  run({ sessionUp: true, ws: { readyState: OPEN }, micStream: null }).verdict === 'mic');
ok('a microphone whose tracks ended is a dead microphone',
  run({ sessionUp: true, ws: { readyState: OPEN }, micStream: mic('ended') }).verdict === 'mic');
ok('a whole chain reads ok',
  run({ sessionUp: true, ws: { readyState: OPEN }, micStream: mic('live'),
        playCtx: ctx('running'), micCtx: ctx('running') }).verdict === 'ok');
ok('a parked audio context is audio, not a fault',
  run({ sessionUp: true, ws: { readyState: OPEN }, micStream: mic('live'),
        playCtx: ctx('suspended'), micCtx: ctx('running') }).verdict === 'audio');
ok("iOS's interrupted context counts as parked too",
  run({ sessionUp: true, ws: { readyState: OPEN }, micStream: mic('live'),
        playCtx: ctx('running'), micCtx: ctx('interrupted') }).verdict === 'audio');
ok('a typed door owes no microphone',
  run({ sessionUp: true, ws: { readyState: OPEN }, micStream: null, typed: true }).verdict === 'ok');

console.log('the repair is pointed at the organ that actually failed');
const ch = run({ sessionUp: true, listening: true, ws: { readyState: CLOSED }, act: true });
ok('a dead channel opens a fresh channel', ch.calls.startChannel.length === 1 && ch.calls.startChannel[0] === 'wake');
ok('a dead channel does not rebuild the microphone', ch.calls.rebuildMic === 0);
ok('a dead channel is NOT shutDoor, so the sitting is not parked', ch.calls.shutDoor === 0);
ok('a dead channel remembers he was listening', ch.state.wakeWasListening === true);
ok('a dead channel marks the rebuild as a wake', ch.state.wakeRebuild === true);
ok('a dead channel leaves no session claimed', ch.state.sessionUp === false && ch.state.listening === false);
ok('a dead channel stamps the clock for the come-alive measure', ch.state.wakeStartedAt > 0);
ok('a dead channel says which link died', ch.lines.some(l => l.kind === 'ear.wake' && /channel died/.test(l.text)));

const mi = run({ sessionUp: true, listening: true, ws: { readyState: OPEN }, micStream: mic('ended'), act: true });
ok('a dead microphone rebuilds only the microphone', mi.calls.rebuildMic === 1);
ok('a dead microphone does not reopen the channel', mi.calls.startChannel.length === 0);
ok('a dead microphone says so', mi.lines.some(l => l.kind === 'ear.wake' && /microphone did not/.test(l.text)));

const gd = run({ sessionUp: true, listening: true, ws: { readyState: OPEN }, micStream: mic('live'),
                 playCtx: ctx('running'), micCtx: ctx('running'), act: true });
ok('a whole chain is left alone', gd.calls.rebuildMic === 0 && gd.calls.startChannel.length === 0);
ok('a whole chain still wakes the audio', gd.acted === 'ok');

const sh = run({ sessionUp: false, act: true });
ok('a shut door is not reopened by a glance', sh.calls.startChannel.length === 0);

console.log('a wake is not an opening');
const setupAt = src.indexOf('} else if (wakeRebuild) {');
const greetAt = src.indexOf('setTimeout(() => { if (sessionUp && greeting) sayGreeting(); }, 280);');
ok('the wake branch sits in setupComplete', setupAt > 0);
ok('the wake branch is decided before the greeting', setupAt > 0 && greetAt > setupAt);
const wakeBranch = setupAt > 0 ? src.slice(setupAt, greetAt) : '';
ok('the wake branch opens the ear', /openListening\(\)/.test(wakeBranch));
ok('the wake branch never greets', !/sayGreeting/.test(wakeBranch));
ok('the wake branch clears the flag so it fires once', /wakeRebuild = false/.test(wakeBranch));
ok('the wake branch respects a silenced or typed door',
  /wakeWasListening && !typed\(\)/.test(wakeBranch));

console.log('the come-alive is measured, not quoted');
ok('openListening logs the time the ear took to come back', /ear\.alive/.test(src) && /wakeStartedAt/.test(src));

console.log('');
console.log(pass + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
