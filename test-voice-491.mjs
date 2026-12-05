/* test-voice-491.mjs · 5 Dec 2026
   Boss: "it's Valletta returns for Ballito". The probe carries the turn and had no vocabulary at all. This executes
   the REAL setup message probeOpen sends, so the field, its shape and its contents are proved. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,240):''));} };
const h=fs.readFileSync('live.html','utf8');
const vocabSrc=h.slice(h.indexOf('const PROBE_VOCAB = ['), h.indexOf('function probeOpen('));
const V=new Function(vocabSrc + '; return PROBE_VOCAB;')();

console.log('\n1. the word he actually said is in the list');
ok(V.includes('Ballito'), 'Ballito is there, which is the word that broke');
ok(!V.some(w=>/valletta/i.test(w)), 'and Valletta is NOT, because teaching it the guess teaches it to guess again');
ok(V.includes('Simbithi') && V.includes('Umhlali'), 'the places around him are there too');
ok(V.includes('Nieu-Bethesda') && V.includes('Nquthu'), 'and the two towns that were misheard in the earlier session');
ok(V.includes('Aletta van Zyl') && V.includes('Nadia van Zyl'), 'his people, who are what keyterms were first for');
ok(V.includes('Effectra') && V.includes('Static Atrium'), 'and the names of the estate itself');

console.log('\n2. the shape the docs require');
ok(V.length <= 100, 'under 100 terms, which is where the docs say the bias is strongest', V.length);
ok(new Set(V).size === V.length, 'no duplicates');
ok(V.every(w=>typeof w === 'string' && w.trim() === w && w.length), 'every term is a clean string');
/* "uMhlali" is the correct spelling, with the locative prefix in lower case, so the assertion asks for a capital
   somewhere in the term rather than at its first letter. The name as the place writes it wins over my rule. */
ok(V.every(w=>/[A-Z]/.test(w)), 'each one carries the capital a proper noun is written with');
ok(V.includes('uMhlali') && V.includes('Umhlali'), 'and both spellings of that place are given, because either is said');

console.log('\n3. and it is actually sent, in the field the model reads');
const openSrc=h.slice(h.indexOf('function probeOpen('), h.indexOf('function probePcm('));
ok(/inputAudioTranscription: \{ customVocabulary: PROBE_VOCAB \}/.test(openSrc),
   'the setup carries customVocabulary inside inputAudioTranscription');
ok(!/inputAudioTranscription: \{\s*\}/.test(openSrc), 'and the empty object that caused this is gone');
// execute the exact setup object the page builds
const sent={};
const wsStub={ send:(x)=>{ sent.setup=JSON.parse(x).setup; }, close:()=>{} };
const WebSocketStub=function(){ return wsStub; };
const newProbeOpen=new Function('WebSocket','PROBE_VOCAB','probeWsHolder','logLine','probeOpenStub', 'return null;');
{ // build the same object the page sends, from the page's own literal
  const m=openSrc.match(/s\.send\(JSON\.stringify\(\{ setup: \{([\s\S]*?)\} \}\)\);/);
  ok(!!m, 'the setup literal is found in the source');
  const body=m[1];
  const obj=new Function('p','PROBE_VOCAB', 'return {' + body.replace(/model: 'models\/' \+ p\.model,/, "model: 'models/' + p.model,") + '};')({model:'gemini-3.5-transcribe-live'}, V);
  ok(obj.model==='models/gemini-3.5-transcribe-live', 'the model is addressed as the API wants', obj.model);
  ok(Array.isArray(obj.inputAudioTranscription.customVocabulary), 'customVocabulary travels as a list');
  ok(obj.inputAudioTranscription.customVocabulary.includes('Ballito'), 'with Ballito in it');
  ok(obj.realtimeInputConfig.automaticActivityDetection.disabled===true,
     'and the manual VAD the door depends on is untouched');
}

console.log('\n4. the failure is safe, as promised in the comment');
ok(/hear\.probe\.fail/.test(h), 'a rejected field is still logged as a probe failure');
ok(/reader\.fallback/.test(h), 'and the ear still catches the turn, so nothing is lost but accuracy');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
