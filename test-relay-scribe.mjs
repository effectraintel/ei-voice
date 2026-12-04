/* test-relay-scribe.mjs  ·  build 470, 4 Dec 2026
 *
 * Boss's "go", 22:07, on the diagnosis 469 produced: of a 2276ms scribe turn, ElevenLabs took 350ms and the
 * other 1923ms was the page pushing a 348KB WAV up his own line at about 1.4Mbps. The relay had been receiving
 * that same audio one frame at a time for the whole turn and throwing it away.
 *
 * What must hold now, and what must NOT break:
 *   1. the relay says whether it can scribe, and the page only asks when it says yes
 *   2. asking carries NO audio
 *   3. the relay starts the scribe before Google's finals, so the model's 350ms overlaps the flush
 *   4. a turn that asks is buffered even when the voiceprint is off
 *   5. a relay that cannot scribe, or fails, never leaves him with nothing and never costs a second upload
 *   6. no key on the relay is a clean "no", not a half-broken turn
 *
 * Run: node test-relay-scribe.mjs
 */
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('./live.html', import.meta.url), 'utf8');
const relay = readFileSync(new URL('./relay/app.py', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, w) => { if (c) { pass++; console.log('  ok   ' + w); } else { fail++; console.log('  FAIL ' + w); } };
const has = (t, x) => t.indexOf(x) > -1;

console.log('\n1. the relay announces what it can do');
ok(has(relay, '"scribe": bool(ELEVENLABS_KEY)'), 'the opening frame carries the scribe capability');
ok(has(relay, '"scribe": bool(ELEVENLABS_KEY),\n        "scribe_model"'), '/alive publishes it too, so a deploy is provable from outside');
ok(has(relay, 'ELEVENLABS_KEY = os.environ.get("ELEVENLABS_API_KEY", "")'), 'the key is an env switch, not a constant');
ok(has(relay, 'if not ELEVENLABS_KEY:\n        return {"ok": False, "why": "no ELEVENLABS_API_KEY on the relay"}'),
  'no key is a clean refusal, never a crash');

console.log('\n2. the page only asks when the relay said yes');
ok(has(page, "if (f.t === 'dbg' && f.step === 'open')"), 'the capability is read off the relay\u2019s own opening frame');
/* BUILD 477. A second relay reader arrived, so the arm is no longer scribe-only. The property that matters is
   unchanged: the page arms ONLY for a reader the relay can actually serve, so a reader he did not pick costs
   nothing. The live reader is armed the same way because it answers on the same frame. */
ok(has(page, "(READER !== 'scribe' && READER !== 'live') || !relayScribe"),
  'the page arms only for a relay reader AND a capable relay');
ok(has(page, "if (READER === 'live') return JSON.stringify({ t: 'end' });"),
  'a live turn does not also ask for the batch reader, so one turn never pays for two');
ok(has(page, "return JSON.stringify({ t: 'end', scribe: true });"),
  'the batch reader is still asked for on the end frame');
ok(!has(page, "{ t: 'end', scribe: true, audio"), 'and it carries no audio');

console.log('\n3. the model\u2019s time overlaps the flush instead of queueing behind it');
const startIdx = relay.indexOf('scribe_task = asyncio.create_task(scribe_turn(scribe_audio))');
const flushIdx = relay.indexOf('# forward what Google made of it, then close the turn');
/* The enrolment branch closes with its own {"t":"end"} earlier in the file, so the turn close is matched as
   the pair it actually is: the stream count, then the end. */
const turnCloseIdx = relay.indexOf('await say(counts.frame())\n        await say({"t": "end"})');
ok(startIdx > 0 && flushIdx > startIdx, 'the scribe is started before the finals are forwarded');
ok(turnCloseIdx > startIdx, 'and before the turn is closed, so the ear\u2019s clock never waits on it');

console.log('\n4. a turn that may be scribed is kept');
ok(has(relay, 'if (VP_ON or ELEVENLABS_KEY) and len(heard) < MAX_TURN_AUDIO:'),
  'the buffer fills when the voiceprint is off but the scribe is on');
ok(has(relay, 'want_scribe = False'), 'the flag is defined for every turn, so a timeout cannot raise');
ok(has(relay, 'scribe_audio = bytes(heard) if want_scribe else b""'), 'the turn is copied before the buffer is cleared');

console.log('\n5. failure never leaves him with nothing, and never costs a second upload');
ok(has(page, 'f = await Promise.race([arm.p, new Promise((r) => setTimeout(() => r(null), 6000))]);'),
  'the page waits a bounded 6s for the relay');
ok(has(page, 'so the ear carries it', ), 'and falls back to the EAR, not to a second upload');
ok(has(page, "logLine('reader.fallback', 'the relay did not return words for this turn ("),
  'the fallback names why it happened');

console.log('\n6. the old upload path survives only for a relay that cannot scribe');
ok(has(page, 'This path now runs only when the relay said it cannot scribe'),
  'the HTTP path is documented as the deploy-before-key case');
ok(has(page, "const r = await fetch(FNBASE + 'eiVoiceHear', {"), 'and is still present, so no key today still works');
ok(has(page, 'const arm = relayScribeArm;\n  if (arm) {'), 'the relay path is tried first, always');

console.log('\n7. the TLS session is paid once, not per turn');
ok(has(relay, '_SCRIBE_SESSION = None'), 'one session is held at module level');
ok(has(relay, 'def scribe_session():'), 'and reached through a single function');
ok(has(relay, 'if _SCRIBE_SESSION is None or _SCRIBE_SESSION.closed:'), 'rebuilt only when missing or closed');
/* The PROBE deliberately opens a cold session, because a warm one would measure nothing. What must not
   happen is a cold session inside a TURN, so the check is scoped to scribe_turn rather than the file. */
const turnStart = relay.indexOf('async def scribe_turn(pcm):');
const turnBody = relay.slice(turnStart, relay.indexOf('\nasync def ', turnStart + 10));
ok(!has(turnBody, 'aiohttp.ClientSession('), 'no fresh session is opened inside the turn any more');
ok(has(turnBody, 'sess = scribe_session()'), 'the turn reaches the warm session instead');

console.log('\n8. build 472: no container, and the distance measured rather than assumed');
ok(has(relay, 'form.add_field("file_format", "pcm_s16le_16")'),
  'the turn is declared as raw PCM, which their docs say is lower latency than an encoded waveform');
ok(has(relay, 'form.add_field("file", pcm, filename="turn.pcm", content_type="application/octet-stream")'),
  'and the raw frames are what is posted, not a WAV');
ok(relay.indexOf('wav_bytes(pcm)') > relay.indexOf('async def scribe_turn_wrapped'),
  'the WAV header survives only inside the fallback');
ok(has(relay, 'if 400 <= r.status < 500:'), 'a refused format falls back once instead of costing a turn');
ok(has(relay, 'async def probe_path():'), 'the relay can time its own path to ElevenLabs');
ok(has(relay, 'request.query.get("probe") == "1"'), 'reached as /alive?probe=1, unauthenticated and free');
ok(has(relay, '"headers_ms"') && has(relay, '"total_ms"'), 'it reports headers and the whole round trip');
/* The NUMBER changes every build, so the test pins the mechanism, never the digit. */
ok(/^BUILD = "\d+"$/m.test(relay) && has(relay, '"build": BUILD'),
  'and the revision names itself, so a deploy is provable');

console.log('\n9. what the ear still owns, untouched');
ok(has(relay, 'await say({"t": "end"})'), 'the relay still closes every turn exactly as before');
ok(has(page, "if (f.t === 'end') { earFinish('the ear finished the turn'); return; }"),
  'the ear still decides when a turn is over');
ok(has(relay, 'vp_score = {"secs": sig["secs"], "voiced": sig["voiced"]}'), 'the voiceprint is still measured');
ok(!has(relay, 'SCRIBE_MODEL = "scribe_v3"'), 'the model is still scribe_v2, the one that scored on his names');

console.log('\n' + (fail ? fail + ' FAILED' : 'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail ? 1 : 0);
