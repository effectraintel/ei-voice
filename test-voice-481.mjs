/* test-voice-481.mjs · 5 Dec 2026
   The mouth thinks in words and Chris says them, so the model no longer synthesises the voice at all. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d?'  -> '+String(d).slice(0,180):''));} };
const h=fs.readFileSync('live.html','utf8');

console.log('\n1. the model stops making sound');
ok(/responseModalities: \['TEXT'\]/.test(h), 'the live session asks for TEXT, not AUDIO');
ok(!/responseModalities: \['AUDIO'\]/.test(h), 'and AUDIO is gone, so there is one path and not two');
ok(h.indexOf('if (p.text) {') < h.indexOf('const data = p.inlineData && p.inlineData.data;'),
   'text is read BEFORE the audio branch, or the reply would still be looked for as sound');

console.log('\n2. the sentence pump says it a sentence at a time');
ok(/function mouthTextChunk\(/.test(h) && /function mouthTextFlush\(/.test(h), 'the pump exists');
ok(h.includes('mouthTextBuf.match(') && h.includes('.slice(m[0].length)'), 'it waits for a sentence to end, then keeps the rest');
const re = /^([\s\S]*?[.!?])(\s|$)/;
ok('Hello there. And then'.match(re)[1] === 'Hello there.', 'a full stop ends a sentence');
ok('Are you sure? Yes'.match(re)[1] === 'Are you sure?', 'a question mark does');
ok('Wow! Okay'.match(re)[1] === 'Wow!', 'an exclamation does');
ok('No ending yet'.match(re) === null, 'a fragment with no ending waits for more');

console.log('\n3. the guards still decide, and the order is kept');
const pump = h.slice(h.indexOf('function mouthTextFlush('), h.indexOf('function handedLine('));
ok(pump.includes('mouthMaySound()'), 'a muted session still never speaks');
ok(pump.includes('mouthMaySpeakNow()'), 'and nothing is said before the door asks for it');
ok(pump.includes('engineSpokeNow()'), 'the turn machinery still learns the engine spoke');
ok(/ttsChain = ttsChain\.then\(/.test(pump), 'speaks are chained, so two sentences cannot overlap');
ok(/if \(sc\.turnComplete\)[\s\S]{0,220}mouthTextFlush\(true\)/.test(h), 'a reply with no full stop is still said at turn end');

console.log('\n4. one voice path, and no dead body left in the wrapper');
const wrap = h.slice(h.indexOf('async function mouthSpeakTts('), h.indexOf('function doorNote('));
ok(wrap.includes('await sayWithVoice(line);'), 'the handed path uses the same voice core');
ok(!/\bd\.(rate|ttfb_ms|pcm_b64|bytes)\b/.test(wrap), 'the wrapper holds no leftover body that would throw on every line');
ok(wrap.includes('try { noteToModel(note, true); }'), 'and it still falls back to the model');
ok(h.includes('async function sayWithVoice('), 'the core is named, so both callers share it');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
