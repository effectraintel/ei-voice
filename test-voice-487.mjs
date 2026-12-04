/* test-voice-487.mjs · 5 Dec 2026
   The delay Boss named twice: a finished sentence waited for the model to pause. This runs the REAL pump with the
   REAL chunk timings from his 486 run and asserts when the voice is asked. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d?'  -> '+String(d).slice(0,200):''));} };
const h=fs.readFileSync('live.html','utf8');

const chunkSrc=h.slice(h.indexOf('function mouthTextChunk('), h.indexOf('function mouthTextFlush('));
const flushEnd=h.indexOf('function handedLine(');
const flushSrc=h.slice(h.indexOf('function mouthTextFlush('), flushEnd);

// one instance of the real pump, with a clock we control
function pump(){
  const spoken=[], logs=[], timers=[];
  const now={t:0};
  const src=`
    let mouthTextBuf='', mouthTextTimer=0, mouthHeldTimer=0, mouthHeldTries=0;
    let lastNoteAt=0, mouthChunks=0, mouthFirstChunkAt=0;
    /* a synchronous thenable, so "when was the voice asked" is readable at the instant it happens */
    const mkChain=()=>({ then:(fn)=>{ try{fn();}catch(e){} return mkChain(); }, catch:()=>mkChain() });
    let ttsChain=mkChain(); const actLandedAt=0; const said={engine:''};
    const Date={now:()=>CLOCK.t};
    const setTimeout=(fn,ms)=>{ TIMERS.push({fn,at:CLOCK.t+ms}); return TIMERS.length; };
    const clearTimeout=(id)=>{};
    const logLine=(f,t)=>LOGS.push(f+' · '+t);
    const mouthMaySound=()=>true;
    const mouthMaySpeakNow=()=>true;
    const engineSpokeNow=()=>{};
    const sayWithVoice=(w)=>{ SPOKEN.push({word:w,at:CLOCK.t}); return Promise.resolve(); };
    ${chunkSrc}
    ${flushSrc}
    return { clock:CLOCK, chunk:(t)=>mouthTextChunk(t), note:(at)=>{lastNoteAt=at;}, buf:()=>mouthTextBuf,
             spoken:SPOKEN, logs:LOGS, timers:TIMERS, flushAll:()=>mouthTextFlush(true) };
  `;
  const f=new Function('CLOCK','TIMERS','LOGS','SPOKEN', src);
  return f(now,timers,logs,spoken);
}

console.log('\n1. the exact 486 turn: the voice is asked the instant the sentence ends');
{
  const p=pump(); p.note(16177);
  // real arrival times from Boss's 23:47:16 turn, in ms after the note
  const chunks=[[694,'I understand,'],[1100,' Boss,'],[1268," I'll"],[1368,' just'],[1436,' keep'],
                [1548,' my natural'],[1660,' tone'],[1774,' then.'],[1900," I'm glad"],[2012,' we can'],[2139,' chat.']];
  let firstSpokenAt=null;
  for (const [at,txt] of chunks){ p.clock.t=16177+at; p.chunk(txt); if(p.spoken.length&&firstSpokenAt===null) firstSpokenAt=p.clock.t-16177; }
  ok(firstSpokenAt !== null, 'the first sentence was handed to the voice');
  ok(firstSpokenAt <= 1774, 'and it went at the moment the full stop arrived, not at the model\'s pause',
     'asked at ' + firstSpokenAt + 'ms');
  ok(p.spoken[0].word === "I understand, Boss, I'll just keep my natural tone then.",
     'with the whole first sentence intact', p.spoken[0].word);
  ok(p.spoken.length === 2, 'and the second sentence followed as its own line', p.spoken.length);
}

console.log('\n2. an unfinished sentence still waits, so a full stop can arrive attached');
{
  const p=pump(); p.note(0);
  p.clock.t=100; p.chunk('Boss, I read');
  ok(p.spoken.length === 0, 'no full stop, so nothing is spoken yet');
  ok(p.timers.length === 1, 'and one timer is waiting for the rest of the sentence');
  p.clock.t=250; p.chunk(' that as one line.');
  ok(p.spoken.length === 1, 'the full stop speaks it at once');
  ok(p.spoken[0].word === 'Boss, I read that as one line.', 'joined correctly', p.spoken[0].word);
}

console.log('\n3. the old fault is named in the trace, so a regression is visible');
ok(/mouth\.flush'/.test(h), 'a finished sentence logs the moment it goes to the voice');
ok(/Date\.now\(\) - lastNoteAt/.test(h), 'timed against the note, so the gain is measured not believed');
{
  const body=h.slice(h.indexOf('function mouthTextChunk('), h.indexOf('function mouthTextFlush('));
  const iFinished=body.indexOf('if (finished) {');
  const iTimer=body.indexOf('mouthTextTimer = setTimeout(');
  ok(iFinished > -1 && iFinished < iTimer,
     'the finished-sentence path comes BEFORE the debounce, so the debounce is not the only way out');
  ok(/if \(finished\) \{[\s\S]{0,700}return;\s*\n\s*\}\s*\n\s*mouthTextTimer = setTimeout/.test(body),
     'and it returns rather than falling through to the timer');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
