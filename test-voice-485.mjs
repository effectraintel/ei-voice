/* test-voice-485.mjs · 5 Dec 2026
   The three joins Boss heard at 01:36: the screen doubled every word, the voice ran words together, and a sentence
   that waited was never tried again. The chunk pump is executed for real, not asserted by pattern. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d?'  -> '+String(d).slice(0,200):''));} };
const h=fs.readFileSync('live.html','utf8');

// --- run the real mouthTextChunk against the real chunk shapes
const start=h.indexOf('function mouthTextChunk(');
const end=h.indexOf('function mouthTextFlush(');
let body=h.slice(start,end);
body=body.replace('function mouthTextChunk(','function CHUNK(');
const run=new Function('state','setTimeout','clearTimeout', `
  let mouthTextBuf = state.mouthTextBuf, mouthTextTimer = 0, mouthHeldTries = 0, mouthHeldTimer = 0;
  const said = state.said;
  ${body}
  return { CHUNK, buf: () => mouthTextBuf, reset: () => { mouthTextBuf = ''; mouthHeldTries = 0; } };
`);
const state={mouthTextBuf:'',said:{engine:''}};
const P=run(state, ()=>({id:1}), ()=>{});
const CHUNK=P.CHUNK;
const feed=(...chunks)=>{ P.reset(); for(const c of chunks) CHUNK(c); return P.buf(); };

console.log('\n1. the voice gets single words with their spaces back');
ok(feed('Hello Boss.',' I sound',' like',' I\'m',' bored,',' but',' I\'m',' really') ===
   "Hello Boss. I sound like I'm bored, but I'm really",
   'chunks that carry a leading space keep it', feed('Hello Boss.',' I sound',' like'));
ok(feed('I sound','like') === 'I sound like',
   'and a chunk that carries none gets one, which is the "soundlike" fault', feed('I sound','like'));
ok(feed('bored,','but') === 'bored, but', 'the "bored,but" fault is closed');
ok(feed('Hello Boss','.') === 'Hello Boss.', 'no space is forced before a full stop');
ok(feed('really','excited','to help') === 'really excited to help', 'three bare chunks read as three words');
ok(feed('Boss','\u2019s') === 'Boss\u2019s', 'a possessive is not split from its word');

console.log('\n2. the screen is written once, not twice');
ok(!/said\.engine\s*=\s*String\(said\.engine/.test(body), 'the pump no longer writes the reply record itself');
ok(/appendLive\('engine', outText\)/.test(h), 'appendLive is still the one writer of the on-screen line');
const trans=h.slice(h.indexOf("if (sc.outputTranscription && sc.outputTranscription.text)"), h.indexOf('// Barge-in: the model stopped mid-reply'));
ok(/appendLive\('engine', outText\)[\s\S]{0,400}mouthTextChunk\(outText\)/.test(trans),
   'and the pump is fed after it, from the same chunk, exactly once');
ok(state.said.engine === '', 'feeding the pump leaves said.engine untouched', state.said.engine);

console.log('\n3. a sentence that waits is tried again');
const flush=h.slice(h.indexOf('function mouthTextFlush('), h.indexOf('function handedLine('));
ok(/mouthHeldTries < 20/.test(flush), 'the retry is bounded, so a note that never comes cannot leave a timer running');
ok(/mouthHeldTimer = setTimeout\(\(\) => \{ mouthHeldTimer = 0; try \{ mouthTextFlush\(false\)/.test(flush),
   'and it re-runs the pump rather than waiting for a turn end that may never come');
ok(/mouthHeldTries = 0/.test(body), 'a fresh buffer starts a fresh budget');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
