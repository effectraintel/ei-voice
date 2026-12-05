/* test-voice-493.mjs · 5 Dec 2026
   Boss: "Build", on the measured fact that the route (1120ms) and the writing (1214ms) ran one after the other for no
   reason. This executes the REAL releaseRouteHold, discardRouteHold, mouthTextFlush, remarkNoteText and talkTurn, with
   the world around them stubbed, so the guarantee proved is the guarantee shipped. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,300):''));} };
const h=fs.readFileSync('live.html','utf8');
const slice=(a,b)=>{ const i=h.indexOf(a); const j=h.indexOf(b,i+1); if(i<0||j<0) throw new Error('slice '+a); return h.slice(i,j); };

const holdSrc = slice('let routeHoldOn = false', 'function mouthTextChunk(');
const pumpSrc = slice('function mouthTextFlush(all) {', 'function handedLine(note)');
const remarkSrc = slice('function remarkNoteText(said) {', 'function talkTurn(heard) {');
const talkSrc = slice('function talkTurn(heard) {', 'function doorTurn(heard) {');

function world(){
  const calls=[];
  const w = {
    calls,
    routeHoldOn:false, routeHeldLines:[], routeHoldTimer:0, earlyRemarkSent:false, earlyRemarkText:'',
    mouthTextBuf:'', mouthHeldTries:0, mouthTextTimer:0, mouthHeldTimer:0,
    logLine:(f,t)=>calls.push({f,t}),
    engineSpokeNow:()=>calls.push({f:'engineSpokeNow'}),
    mouthMaySound:()=>true, mouthMaySpeakNow:()=>true,
    actLandedAt:0, said:{engine:''},
    standingDeclaration:null,
    turnRoute:'', turnClaim:()=>{}, doorNote:(t,s)=>calls.push({f:'doorNote', t, s}),
    doubtDeclaration:()=>null,
  };
  const src = `
    var mouthTextBuf = '', mouthHeldTries = 0, mouthTextTimer = 0, mouthHeldTimer = 0;
    var ttsChain = Promise.resolve();
    const logLine = W.logLine, engineSpokeNow = W.engineSpokeNow, sayWithVoice = (l) => W.sayWithVoice(l);
    const mouthMaySound = W.mouthMaySound, mouthMaySpeakNow = W.mouthMaySpeakNow;
    const actLandedAt = 0, said = W.said;
    const setTimeout = W.setTimeout, clearTimeout = W.clearTimeout;
    ${holdSrc}
    ${pumpSrc}
    ${remarkSrc}
    const standingDeclaration = W.standingDeclaration, doubtDeclaration = W.doubtDeclaration;
    let turnRoute = '';
    const turnClaim = W.turnClaim, doorNote = W.doorNote;
    ${talkSrc}
    return {
      get held(){return routeHeldLines.slice();}, get on(){return routeHoldOn;},
      get buf(){return mouthTextBuf;}, set buf(v){mouthTextBuf=v;},
      set on(v){routeHoldOn=v;}, set early(v){earlyRemarkSent=v;},
      get early(){return earlyRemarkSent;}, set earlyText(v){earlyRemarkText=v;},
      get chain(){return ttsChain;},
      releaseRouteHold, discardRouteHold, mouthTextFlush, remarkNoteText, talkTurn,
    };
  `;
  w.setTimeout = setTimeout; w.clearTimeout = clearTimeout;
  w.sayWithVoice = (l)=>calls.push({f:'say', l});
  w._api = new Function('W', src)(w);
  return w;
}
const flushAll = (api)=>{ api.mouthTextFlush(true); };
/* The spoken line travels through ttsChain, so a release is only observable after a microtask. Awaiting it is the
   honest way to read the test: the page has the same chain, and the sound follows it there too. */
const tick = () => new Promise((r) => setTimeout(r, 0));

console.log('\n1. a sentence written during the route is held, not spoken');
{
  const w = world(); const a = w._api;
  a.on = true;
  a.buf = 'It really is, Boss.';
  flushAll(a);
  ok(a.held.length===1, 'the finished sentence is kept whole', a.held.length);
  ok(a.held[0]==='It really is, Boss.', 'and it is his answer, unchanged', a.held[0]);
  ok(!w.calls.some(c=>c.f==='say'), 'and NOTHING has been said', JSON.stringify(w.calls.map(c=>c.f)));
  ok(!w.calls.some(c=>c.f==='engineSpokeNow'), 'and the turn machinery has not been told the engine spoke');
  ok(w.calls.some(c=>c.f==='route.hold'), 'and the trace says why it is waiting');
}

console.log('\n2. when the route says it is a remark, the written line is spoken at once');
{
  const w = world(); const a = w._api;
  a.on = true; a.buf='Those little moments can be the best.'; flushAll(a);
  a.releaseRouteHold('the routing decision found nothing to do');
  await tick();
  ok(w.calls.some(c=>c.f==='route.hold.released'), 'the release is on the record');
  const said = w.calls.filter(c=>c.f==='say').map(c=>c.l);
  ok(said.length===1 && said[0]==='Those little moments can be the best.', 'exactly the held line is spoken, once', said);
  ok(w.calls.some(c=>c.f==='engineSpokeNow'), 'and the turn machinery learns the engine spoke');
  ok(!a.on, 'and the hold is off, so the rest of the answer flows normally');
}

console.log('\n3. when the route says it is an act, the written line is dropped before it can be heard');
{
  const w = world(); const a = w._api;
  a.on = true; a.buf='I cannot see your bank accounts, Boss.'; flushAll(a);
  ok(a.held.length===1, 'a line had already been written', a.held.length);
  a.discardRouteHold('the routing decision found an act');
  ok(!w.calls.some(c=>c.f==='say'), 'and it is NEVER spoken', JSON.stringify(w.calls.map(c=>c.f)));
  ok(a.held.length===0, 'the held lines are gone');
  ok(a.buf==='', 'and the half-written sentence goes with them, so it cannot become the act answer');
  ok(w.calls.some(c=>c.f==='route.hold.discarded'), 'and the trace names the waste rather than hiding it');
}

console.log('\n4. the early note is sent once, and talkTurn never asks twice');
{
  const w = world(); const a = w._api;
  const note = a.remarkNoteText('It is, hey? It is.');
  ok(note.includes('He said, in his own words: It is, hey? It is.'), 'the note still carries his words bare');
  ok(note.includes('That is a remark he made to you, not a request'), 'and still says what it is');
  ok(!/"/.test(note), 'and still holds no quotes, so the door does not owe him his own sentence');
  a.early = true; a.earlyText = note; a.on = true;
  a.buf = 'It really is, Boss.'; flushAll(a);
  const before = w.calls.filter(c=>c.f==='doorNote').length;
  a.talkTurn('It is, hey? It is.');
  await tick();
  const after = w.calls.filter(c=>c.f==='doorNote').length;
  ok(after===before, 'the route landing as a remark sends NO second note', after+' vs '+before);
  ok(w.calls.some(c=>c.f==='say'), 'and the line already written is the one he hears');
  ok(a.early===false, 'and the early flag is cleared, so the next turn starts clean');
}
{
  const w = world(); const a = w._api;
  a.talkTurn('Something said without an early send.');
  ok(w.calls.filter(c=>c.f==='doorNote').length===1, 'with no early send, talkTurn still sends its own note');
}

console.log('\n5. the source puts the early send BEFORE the route is awaited, which is the whole build');
{
  const block = slice('lastRoute = \'\';', 'routeWarm = null;');
  const iEarly = block.indexOf("logLine('route.hold.early'");
  const iAsk = block.indexOf('await lakeAsk(acted)');
  const iWarm = block.indexOf('await warm');
  ok(iEarly>0, 'the early send is in the turn block');
  ok(iEarly < iAsk && iEarly < iWarm, 'and it comes before BOTH ways of asking the route',
     'early '+iEarly+' ask '+iAsk+' warm '+iWarm);
  ok(/routeHoldOn = true/.test(block), 'and the voice is held at that moment');
}

console.log('\n6. an act discards the hold in the same breath as the route answer');
{
  const block = slice('routeWarm = null;', 'lastRoute = String(');
  ok(/discardRouteHold\(/.test(block), 'the act branch drops the remark before anything can speak it');
  ok(/m\.outcome === 'resolved' \|\| m\.outcome === 'ask'/.test(block), 'and a lake claim counts as an act, not a remark');
}

console.log('\n7. a hold nobody claims ends in speech, never in silence');
{
  ok(/routeHoldTimer = setTimeout\(/.test(h), 'a watchdog is armed when the hold is taken');
  ok(/nothing claimed the turn in time, so the remark written during the route is spoken/.test(h),
     'and it RELEASES rather than discards, because a remark is the default answer');
  ok(/if \(routeHoldTimer\) \{ try \{ clearTimeout\(routeHoldTimer\)/.test(h), 'and both ends clear it');
}

console.log('\n8. the door line and the pump agree on which answer wins');
{
  const dn = slice('function doorNote(text, speak) {', '/* Build 233');
  ok(/if \(routeHoldOn && t !== earlyRemarkText\) discardRouteHold/.test(dn),
     'any note that is not the early remark discards it, in the one place every door line travels through');
  ok(/if \(!t\) return;\s*\n\s*\/\* BUILD 493/.test(dn) || dn.indexOf('BUILD 493') < dn.indexOf('recentNotes.push'),
     'and it does so before the note is queued or sent');
}

console.log('\n9. every other reader of the pump is untouched');
{
  const pump = pumpSrc;
  ok(/if \(!mouthMaySound\(\)\) return;/.test(pump), 'a muted mouth still says nothing');
  ok(/if \(!mouthMaySpeakNow\(\)\)/.test(pump), 'and an unlicensed mouth still holds rather than speaks');
  ok(/askedAfterAct/.test(pump), 'and 332s after-an-act guard still runs');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
