/* test-voice-484.mjs · 5 Dec 2026
   Three faults the 01:28 trace named: no CORS (Chris never spoke), a double greeting (doubled words), and silence
   when the relay is down (because 483 discards the model's sound). */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d?'  -> '+String(d).slice(0,180):''));} };
const h=fs.readFileSync('live.html','utf8');
const relay=fs.readFileSync('relay/app.py','utf8');

console.log('\n1. the relay lets the door read its answer');
ok(/Access-Control-Allow-Origin/.test(relay), 'the relay sets Access-Control-Allow-Origin');
ok(/@web\.middleware[\s\S]{0,400}request\.method == "OPTIONS"/.test(relay), 'and answers the preflight instead of 405');
ok(/middlewares=\[cors\]/.test(relay), 'the middleware is installed on the app');
ok(/origin\.endswith\("\.effectra\.ai"\)/.test(relay), 'any estate host is allowed, so a pinned build works too');
ok(!/"\*"/.test(relay.slice(relay.indexOf('ALLOWED_ORIGINS'), relay.indexOf('async def cors'))),
   'and it is not a wildcard, so nobody else can spend the voice');
ok(/Access-Control-Allow-Headers[\s\S]{0,40}content-type/.test(relay), 'content-type is an allowed request header');

console.log('\n2. the door says hello once');
ok(/let greetClaimed = false;/.test(h), 'the greeting has a claim');
ok(/function sayGreeting\(\) \{[\s\S]{0,600}if \(greetClaimed\)/.test(h), 'a second greeting is refused before it is sent');
ok(/greetClaimed = true;\s*\n\s*try \{ logLine\('greet\.sent'/.test(h), 'the claim is taken at the moment it is sent');
ok((h.match(/greetClaimed = false;/g)||[]).length >= 3, 'and a new pass clears it, so the next session greets again');

console.log('\n3. the wrong voice beats silence');
const audio = h.slice(h.indexOf('const data = p.inlineData'), h.indexOf('// Barge-in: the model stopped mid-reply'));
ok(/if \(TTS_DOWN\) \{[\s\S]{0,200}playPcm\(data/.test(audio),
   'when the chosen voice is down the model is heard rather than nothing');
ok(/mouth\.voice\.fallback/.test(audio), 'and the fallback is recorded, so a dead relay is visible');
ok(/Date\.now\(\) - modelAudioDroppedAt > 5000/.test(audio), 'the note is written once per few seconds, not per frame');
ok(!/modelAudioDropped = 0/.test(h), 'and the old per-chunk counter that re-armed the log is gone');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
