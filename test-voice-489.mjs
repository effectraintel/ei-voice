/* test-voice-489.mjs · 5 Dec 2026
   The 870ms on a handed line, with no model and no pump in it. This asserts the instrument that names it. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d?'  -> '+String(d).slice(0,200):''));} };
const h=fs.readFileSync('live.html','utf8');
const src=h.slice(h.indexOf('async function sayWithVoice('), h.indexOf('async function mouthSpeakTts('));

console.log('\n1. the transport is separated from the relay\'s own work');
ok(/const t0 = Date\.now\(\);/.test(src), 'the page clocks the call before it leaves');
ok(/const pageMs = Date\.now\(\) - t0;/.test(src), 'and clocks it again when the answer is in');
ok(/const net = pageMs - \(Number\(d\.total_ms\) \|\| 0\);/.test(src),
   'transport is the page\'s elapsed time MINUS the relay\'s own total, which is the only honest split');
ok(/net_ms: String\(net\)/.test(src) && /page_ms: String\(pageMs\)/.test(src),
   'both are written as fields, so the trace can be read without parsing prose');
ok(/transport ' \+ net \+ 'ms'/.test(src), 'and said in the line Boss reads');

console.log('\n2. it is executed, not just present');
const run=new Function('CLOCK','DATA','LOGGED', `
  const TTS_ENDPOINT='/tts', TTS_VOICE='v', TTS_MODEL='m';
  const Date={now:()=>CLOCK.t};
  const fetchT=async()=>{ CLOCK.t += 950; return { json: async()=>DATA }; };
  const playPcm=()=>{}; const setTimeout=()=>{}; const logLine=(f,t,o)=>LOGGED.push({f,t,o});
  let mouthGreetingDue=true, replyAudible=false, heardAt=0, speaking=false, speakingAt=0;
  ${src}
  return sayWithVoice;
`);
{ // a cold connection: the page waited 950ms, the relay only did 150ms of it
  const clock={t:1000}, logged=[];
  const say=run(clock,{ok:true,pcm_b64:'x',rate:24000,bytes:48000,ttfb_ms:120,total_ms:150,chars:20,format:'pcm_24000',voice:'Chris',model:'flash'},logged);
  await say('Hello Boss.');
  const o=logged.find(l=>l.f==='mouth.tts');
  ok(o && o.o.net_ms==='800', 'a cold connection reads as 800ms of transport on a 950ms call', o && o.o.net_ms);
  ok(o && /transport 800ms/.test(o.t), 'and the line says so plainly');
}
{ // a warm connection
  const clock={t:1000}, logged=[];
  const say=run(clock,{ok:true,pcm_b64:'x',rate:24000,bytes:48000,ttfb_ms:110,total_ms:140,chars:20,format:'pcm_24000',voice:'Chris',model:'flash'},logged);
  await say('Hello Boss.');
  const o=logged.find(l=>l.f==='mouth.tts');
  ok(o && Number(o.o.net_ms) < 900 && Number(o.o.net_ms) > 0, 'a warm one reads small', o && o.o.net_ms);
}

console.log('\n3. nothing else changed');
ok(/mouthGreetingDue = false; replyAudible = true;/.test(src), 'the greeting is still marked said');
ok(/playPcm\(d\.pcm_b64/.test(src), 'the audio path is untouched');
ok(/throw new Error\(\(d && d\.why\)/.test(src), 'and a refusal still throws, so the fallback still works');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
