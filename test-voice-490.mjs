/* test-voice-490.mjs · 5 Dec 2026
   Boss's correction: the ear wrote "patient" where he said "a spaceship", and the probe had it right. This executes
   the REAL boot block and the REAL readerCarry, so the switch and its one-time move are proved rather than assumed. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,240):''));} };
const h=fs.readFileSync('live.html','utf8');
const bootSrc=h.slice(h.indexOf("let READER = 'probe';"), h.indexOf('let scribeChunks'));
const carrySrc=h.slice(h.indexOf('function readerCarry('), h.indexOf('function readerName('));

function boot(store){
  const logs=[];
  const localStorage={ getItem:(k)=> (k in store ? store[k] : null), setItem:(k,v)=>{ store[k]=String(v); } };
  const logLine=(f,t)=>logs.push({f,t});
  const r=new Function('localStorage','logLine', bootSrc + '; return { READER, moved: readerMovedFrom };')(localStorage, logLine);
  return {...r, store, logs};
}

console.log('\n1. the probe carries, whatever he had saved before');
{
  const a=boot({});
  ok(a.READER==='probe', 'a fresh browser carries the turn with the probe', a.READER);
  ok(a.store['ei.reader.490']==='1', 'and the one-time move is marked done');
  ok(a.logs.length===0, 'nothing to announce, because nothing was moved');
}
{
  const a=boot({'ei.reader':'ear'});
  ok(a.READER==='probe', 'a saved "ear" is moved to the probe', a.READER);
  ok(a.moved==='ear', 'and the move knows what it moved from', a.moved);
  ok(a.store['ei.reader']==='probe', 'the stored choice is rewritten, so a reload does not undo it');
  ok(a.logs.some(l=>l.f==='reader.moved'), 'and the trace says so in words');
}
{
  const a=boot({'ei.reader':'scribe'});
  ok(a.READER==='probe' && a.moved==='scribe', 'a saved "scribe" is moved the same way', a.READER);
}
{
  const a=boot({'ei.reader':'live'});
  ok(a.READER==='live', 'a saved "live" is left alone: it already streams, and it is not the reader at fault', a.READER);
  ok(a.moved==='', 'so nothing is announced');
}

console.log('\n2. but the move happens ONCE, and his chip wins after it');
{
  const a=boot({'ei.reader':'ear','ei.reader.490':'1'});
  ok(a.READER==='ear', 'a deliberate move back to the ear is honoured, not overruled', a.READER);
  ok(a.moved==='', 'and nothing is moved again');
}
{
  const a=boot({'ei.reader':'scribe','ei.reader.490':'1'});
  ok(a.READER==='scribe', 'the same for the scribe', a.READER);
}

console.log('\n3. the ear still owns the clock, and still catches a probe that has nothing');
function carry({reader, probe, ageMs}){
  const calls=[];
  const env={ READER: reader, probeText: probe, probeAt: probe? 1000 : 0, NOW: 1000 + (ageMs||0) };
  const src=`
    const Date={now:()=>ENV.NOW};
    const READER=ENV.READER, probeText=ENV.probeText, probeAt=ENV.probeAt;
    const logLine=(f,t)=>CALLS.push({f,t});
    const scribeDone=()=>CALLS.push({f:'scribeDone'});
    const heardSettle=(t,why)=>{ CALLS.push({f:'heardSettle', t}); return 'settled'; };
    const scribeTurn=(t,why)=>{ CALLS.push({f:'scribeTurn', t}); return 'scribed'; };
    ${carrySrc}
    return readerCarry;
  `;
  const rc=new Function('ENV','CALLS', src)(env, calls);
  const out=rc('EAR WORDS', 'he stopped speaking');
  return {out, calls};
}
{
  const r=carry({reader:'probe', probe:'Yeah, you\'re quite right. Because it\'s impossible to build a spaceship in a couple of days.'});
  const s=r.calls.find(c=>c.f==='heardSettle');
  ok(s && /spaceship/.test(s.t), 'the probe\'s words are the ones that reach the turn', s && s.t);
  ok(!/EAR WORDS/.test(s.t), 'and the ear\'s mishearing does not');
  ok(r.calls.some(c=>c.f==='reader.carry'), 'the trace names which reader carried it');
}
{
  const r=carry({reader:'probe', probe:'something', ageMs:9000});
  const s=r.calls.find(c=>c.f==='heardSettle');
  ok(s && s.t==='EAR WORDS', 'a stale probe reading does not carry the turn', s && s.t);
  ok(r.calls.some(c=>c.f==='reader.fallback'), 'and the fallback is said out loud, not silent');
}
{
  const r=carry({reader:'probe', probe:''});
  const s=r.calls.find(c=>c.f==='heardSettle');
  ok(s && s.t==='EAR WORDS', 'a probe with no reading falls back to the ear, so he is never left with nothing');
}
{
  const r=carry({reader:'ear', probe:'the probe said this'});
  const s=r.calls.find(c=>c.f==='heardSettle');
  ok(s && s.t==='EAR WORDS', 'and on the ear the ear carries it, unchanged');
}

console.log('\n4. what the build must not have broken');
ok(/function readerCycle\(/.test(h), 'the chip still cycles, so he can put it back himself');
ok(/localStorage\.setItem\('ei\.reader'/.test(h), 'a chip choice is still saved');
ok(/if \(READER === 'probe'\)/.test(h), 'the probe branch of the handover is the one that runs');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
