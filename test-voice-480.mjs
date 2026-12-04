/* test-voice-480.mjs · build 480, 5 Dec 2026
   Boss settled the voice on Chris ("That is the one") and is the only listener, so a line the door wrote is spoken
   by the voice rather than composed by the model. This EXECUTES the reader that decides which notes those are. */
import fs from 'fs';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? '  -> ' + String(d).slice(0, 200) : '')); } };
const html = fs.readFileSync('live.html', 'utf8');

const a = html.indexOf('function noteTarget(');
const b = html.indexOf('async function mouthSpeakTts');
ok(a > 0 && b > a, 'the helpers are where the test expects them');
const H = new Function(html.slice(a, b) + '; return { handedLine, noteTarget };')();

console.log('\n1. which notes are the door\u2019s own line');
const handed = 'Say exactly this, in one line, and nothing else: "Boss, I am going to perform this action now: read your cash position."';
ok(H.handedLine(handed).startsWith('Boss, I am going to perform'), 'a handed line is read out of the note', H.handedLine(handed));
ok(H.handedLine('say exactly this, in one line, and nothing else: "Nothing is being done, Boss."') === 'Nothing is being done, Boss.',
   'the instruction is matched regardless of case');
ok(H.handedLine('He said, in his own words: what is the weather like') === '',
   'a note asking for the mouth\u2019s own words is NOT a handed line, so it still needs the model');
ok(H.handedLine('') === '' && H.handedLine(null) === '', 'an empty note is not a handed line');
ok(H.handedLine('Say exactly this: ""') === '', 'an empty quotation is not a line');
ok(H.handedLine('Say exactly this: "hi"') === '', 'a fragment too short to be a line is refused', H.handedLine('Say exactly this: "hi"'));
ok(H.handedLine('The rail answered with three cards.') === '', 'a plain note is not a handed line');

console.log('\n2. the voice path is wired, and the model is still the fallback');
const send = html.slice(html.indexOf('function sendNoteNow(text, speak)'), html.indexOf('function flushSpeaks('));
ok(send.includes('handedLine(text)'), 'sendNoteNow asks whether the note is a handed line');
ok(send.indexOf('handedLine(text)') < send.indexOf('noteToModel(text, speak)'),
   'and it decides BEFORE the model is asked, or nothing would change');
ok(send.includes('mouthSpeakTts(handed, text)'), 'a handed line goes to the voice');
ok(send.includes('noteToModel(text, speak);'), 'everything else still goes to the model');
ok(html.includes('function noteToModel(text, speak)'), 'the original send is kept as a named fallback');
ok(/try \{ noteToModel\(note, true\); \} catch/.test(html),
   'a voice that cannot answer falls back to the model, so the failure costs time and never silence');
ok(html.includes("playPcm(d.pcm_b64, 'audio/pcm;rate=' + rate)"),
   'and it plays through the ONE place a word is heard, so the echo guard and first-word log still apply');

console.log('\n3. the voice and where it is reached');
ok(/const TTS_VOICE = 'iP95p4xoKVk53GoZ742B'/.test(html), 'the voice is Chris, the one Boss chose');
ok(/const TTS_ENDPOINT = 'https:\/\/ei-stt-relay-347691905240\.africa-south1\.run\.app\/tts'/.test(html),
   'and it is reached through the relay, never from this page with a key');
ok(/const TTS_MOUTH = true/.test(html), 'the switch exists so both voices can be heard on the same line');
ok(/let TTS_DOWN = false/.test(html) && /speak && TTS_MOUTH && !TTS_DOWN/.test(html),
   'and it stands itself down after one refusal, so a page before its relay costs one call, not one per line');
ok(/TTS_DOWN = true;/.test(html.slice(html.indexOf('async function mouthSpeakTts'))),
   'the stand-down is set where the failure is known');
ok(!/xi-api-key/.test(html), 'THE PAGE HOLDS NO ELEVENLABS KEY');

console.log('\n' + (fail ? fail + ' FAILED' : 'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail ? 1 : 0);
