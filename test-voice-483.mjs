/* test-voice-483.mjs · 5 Dec 2026
   The model keeps AUDIO because it must, its sound is discarded, and Chris says its own words. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d?'  -> '+String(d).slice(0,180):''));} };
const h=fs.readFileSync('live.html','utf8');

console.log('\n1. the model is allowed to speak, and never heard');
ok(/responseModalities: \['AUDIO'\]/.test(h), 'AUDIO is back, because the model refuses anything else');
ok(!/responseModalities: \['TEXT'\]/.test(h), 'and the combination that shut the door is gone');
const branch = h.slice(h.indexOf('const data = p.inlineData'), h.indexOf('// Barge-in: the model stopped mid-reply'));
/* BUILD 484 AMENDED THIS RULE DELIBERATELY: the model's sound is never played while the chosen voice works, and
   IS played when it cannot speak, because a wrong voice beats silence. The assertion now tests the rule, not the
   absence. */
ok(/if \(TTS_DOWN\) \{[\s\S]{0,200}playPcm\(data/.test(branch),
   'the model\'s own sound is played only when the chosen voice is down');
ok((branch.match(/playPcm\(data/g)||[]).length === 1, 'and that is the only path that plays it');
ok(branch.includes('engineSpokeNow()'), 'a frame is still an answer for the turn machinery');
ok(branch.includes('mouthMaySpeakNow()') && branch.includes('doorSearching || thinkHold'),
   'and it is still subject to the guards it was subject to before');

console.log('\n2. Chris says the model\'s words');
const trans = h.slice(h.indexOf("if (sc.outputTranscription && sc.outputTranscription.text)"), h.indexOf('// Barge-in: the model stopped mid-reply'));
ok(/appendLive\('engine', outText\)[\s\S]{0,400}mouthTextChunk\(outText\)/.test(trans),
   'the transcription is handed to the pump, after it is rendered, in the same branch');
ok(!/mouthTextChunk\(p\.text\)/.test(h), 'the old text-part branch is gone, because no text parts arrive');

console.log('\n3. build 332 survives losing the audio path');
const pump = h.slice(h.indexOf('function mouthTextFlush('), h.indexOf('function handedLine('));
ok(/askedAfterAct/.test(pump), 'the invented-question-after-an-act guard runs on the words');
ok(/actLandedAt[\s\S]{0,80}15000/.test(pump), 'inside the same 15s landing window');
ok(/mouthTextBuf = out \+ ' ' \+ mouthTextBuf/.test(pump),
   'and a sentence nobody has asked for yet is kept, not dropped in silence');
ok(pump.includes('mouthMaySound()') && pump.includes('mouthMaySpeakNow()'), 'both older guards still decide');

console.log('\n4. one voice, and no second path');
ok(/async function sayWithVoice\(/.test(h), 'the voice core exists');
ok(/async function mouthSpeakTts\([\s\S]{0,200}await sayWithVoice\(line\)/.test(h), 'handed lines use it');
ok(/ttsChain = ttsChain\.then\(/.test(pump), 'spoken sentences cannot overlap');
ok(!/\bd\.pcm_b64\b/.test(h.slice(h.indexOf('async function mouthSpeakTts('), h.indexOf('function doorNote('))),
   'and the wrapper holds no dead body');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
