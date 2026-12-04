/* test-voice-488.mjs · 5 Dec 2026
   The wall Boss pasted: his breath joined with a raw space, and the door's own lines never drawn. Both are executed
   here against his real fragments from 23:54:55 and the real handed-line path. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d?'  -> '+String(d).slice(0,240):''));} };
const h=fs.readFileSync('live.html','utf8');

console.log('\n1. his breath, joined as sentences');
const jh=new Function(h.slice(h.indexOf('function joinHeard('), h.indexOf('function heardFragment(')) + '; return joinHeard;')();
// the exact fragments the ear returned on his 23:54:55 breath
ok(jh(jh('I hear what you\'re saying. Yeah, I did ask.', 'That you need to ask Elon Musk.'),
     'but, you know, I can I can sort of hear that you don\'t really know that is')
   === "I hear what you're saying. Yeah, I did ask. That you need to ask Elon Musk. But, you know, I can I can sort of hear that you don't really know that is",
   'the wall he pasted now reads as sentences: "Musk. But," not "Musk. but,"',
   jh(jh("I hear what you're saying. Yeah, I did ask.", 'That you need to ask Elon Musk.'),
      'but, you know, I can I can sort of hear that you don\'t really know that is'));
ok(jh("Yeah, you're quite right.", "because it's impossible to build a spaceship in a couple of days, you can ask Elon Musk")
   === "Yeah, you're quite right. Because it's impossible to build a spaceship in a couple of days, you can ask Elon Musk",
   'and the other one: "quite right. Because"');

console.log('\n2. and nothing of his is changed');
ok(jh('Boss', 'is here') === 'Boss is here', 'a plain join still has its space');
ok(jh('I can I can', 'sort of') === 'I can I can sort of', 'a stutter stays a stutter, never tidied away');
ok(jh('the spaceship', 'patient') === 'the spaceship patient', 'a misheard word is never corrected');
ok(jh('Wait', ', no') === 'Wait, no', 'a fragment opening on a comma is closed up, not spaced');
ok(jh('one', '') === 'one', 'an empty fragment adds nothing');
ok(jh('', 'first words') === 'first words', 'the first fragment is taken as it comes');
ok(jh('Hello there.', 'Hello there. and more') === 'Hello there. and more', 'a cumulative frame still replaces');
ok(jh('Hello there.', 'hello there. and more') === 'Hello there. Hello there. and more',
   'and a frame that only LOOKS cumulative because its casing moved is joined, not swallowed (unchanged from before)');
ok(jh('lower case', 'still lower') === 'lower case still lower', 'no capital is invented mid-sentence');
ok(jh('Does it?', 'yes') === 'Does it? Yes', 'a question mark also starts a new sentence');

console.log('\n3. the door\'s own line is drawn');
const src=h.slice(h.indexOf('async function mouthSpeakTts('), h.indexOf('function doorNote('));
ok(/appendLive\('engine', line\)/.test(src), 'a handed line reaches the screen');
ok(/engineSpokeNow\(\)/.test(src), 'and the silence watch is cleared, because a sound is coming back');
ok(/turns\.engine = null; said\.engine = ''/.test(src),
   'and it opens its OWN block, so the next breath cannot be glued onto it');
const before=h.indexOf("await sayWithVoice(line);");
const after=h.indexOf("appendLive('engine', line)");
ok(before > -1 && after > before, 'drawn only once the voice has actually spoken, so a fallback cannot draw it twice');
ok(!/appendLive\('engine', line\)/.test(h.slice(h.indexOf('} catch (e) {', after), h.indexOf('function doorNote('))),
   'the failure path draws nothing, because the model will draw its own words there');

console.log('\n4. the one writer rule survives');
const code = h.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok((code.match(/appendLive\('engine'/g)||[]).length === 2,
   'exactly two places DRAW an engine line: the model transcript and a handed line',
   (code.match(/appendLive\('engine'/g)||[]).length);

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
