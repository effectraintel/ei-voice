/* test-voice-492.mjs · 5 Dec 2026
   Boss: "didn't we fix this by switching to ElevenLabs when we tested Bloemfontein and Aletta and the other words?"
   Yes, and 490 undid it. This runs the REAL boot block and the REAL readerCarry for the live reader. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,240):''));} };
const h=fs.readFileSync('live.html','utf8');
const bootSrc=h.slice(h.indexOf("let READER = 'live';"), h.indexOf('let scribeChunks'));
const carrySrc=h.slice(h.indexOf('function readerCarry('), h.indexOf('function readerName('));

function boot(store){
  const logs=[];
  const localStorage={ getItem:(k)=>(k in store?store[k]:null), setItem:(k,v)=>{ store[k]=String(v); } };
  const logLine=(f,t)=>logs.push({f,t});
  const r=new Function('localStorage','logLine', bootSrc + '; return { READER, moved: readerMovedFrom };')(localStorage, logLine);
  return {...r, store, logs};
}

console.log('\n1. ElevenLabs carries the turn again');
{
  const a=boot({});
  ok(a.READER==='live', 'a fresh browser carries with the ElevenLabs realtime reader', a.READER);
  ok(a.store['ei.reader.492']==='1', 'and the one-time move is marked done');
  ok(a.logs.length===0, 'nothing to announce when nothing was moved');
}
{
  const a=boot({'ei.reader':'probe'});
  ok(a.READER==='live', 'the probe left behind by 490 is moved back to ElevenLabs', a.READER);
  ok(a.moved==='probe', 'and the trace knows what it moved from', a.moved);
  ok(a.store['ei.reader']==='live', 'the stored choice is rewritten, so a reload does not undo it');
  ok(a.logs.some(l=>l.f==='reader.moved' && /ElevenLabs/.test(l.t)), 'and it says so in words');
}
{
  const a=boot({'ei.reader':'ear'});
  ok(a.READER==='live' && a.moved==='ear', 'a saved ear is moved too', a.READER);
}
{
  const a=boot({'ei.reader':'scribe'});
  ok(a.READER==='live', 'and so is the batch scribe, because live is the same reader with streaming', a.READER);
}

console.log('\n2. but only once, and his chip wins after that');
{
  const a=boot({'ei.reader':'probe','ei.reader.492':'1'});
  ok(a.READER==='probe', 'a deliberate move back to the probe is honoured, not overruled', a.READER);
  ok(a.moved==='', 'and nothing is moved again');
}
{
  const a=boot({'ei.reader':'ear','ei.reader.492':'1'});
  ok(a.READER==='ear', 'the same for the ear', a.READER);
}
{
  const a=boot({'ei.reader':'live','ei.reader.492':'1'});
  ok(a.READER==='live', 'and staying on live is a no-op', a.READER);
}

console.log('\n3. the live reader is actually wired, not just named');
ok(/if \(READER !== 'live'\) return;/.test(h), 'a turn is declared to the relay only when live is chosen');
ok(/\{ t: 'reader', reader: 'live' \}/.test(h), 'and the declaration is the one the relay expects');
ok(/if \(voiced && !earSpeech\) readerBegin\(\);/.test(h), 'fired on the first voiced frame, while he is still speaking');
ok(/if \(\(READER !== 'scribe' && READER !== 'live'\) \|\| !relayScribe\) return false;/.test(h),
   'and the relay arm accepts the live reader');

console.log('\n4. the fallback that keeps him from ever being left with nothing');
function carry(reader){
  const calls=[];
  const src=`
    const READER=ENV.READER;
    const logLine=(f,t)=>CALLS.push({f,t});
    const scribeDone=()=>CALLS.push({f:'scribeDone'});
    const heardSettle=(t,why)=>{ CALLS.push({f:'heardSettle', t}); return 'settled'; };
    const scribeTurn=(t,why)=>{ CALLS.push({f:'scribeTurn', t}); return 'scribed'; };
    ${carrySrc}
    return readerCarry;
  `;
  new Function('ENV','CALLS', src)({READER:reader}, calls)('EAR WORDS', 'he stopped speaking');
  return calls;
}
{
  const c=carry('live');
  ok(c.some(x=>x.f==='scribeTurn' && x.t==='EAR WORDS'), 'live goes through the relay turn path');
}
{
  const c=carry('probe');
  ok(!c.some(x=>x.f==='scribeTurn'), 'and the probe still has its own path, so the chip still works');
}
ok(/reader\.fallback/.test(h), 'a relay that returns nothing still hands the turn to the ear');
ok(/a reader that returns nothing never leaves him with nothing/.test(h) || /never leaves him with nothing/.test(h),
   'which is the rule the code states in its own words');

console.log('\n5. the 491 vocabulary is not thrown away');
ok(/customVocabulary: PROBE_VOCAB/.test(h), 'the probe keeps its 45 words as the second opinion');
ok(/PROBE_VOCAB/.test(h) && h.includes('Ballito'), 'including Ballito');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
