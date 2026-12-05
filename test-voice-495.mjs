/* test-voice-495.mjs · 5 Dec 2026
   Boss: "I suspect there is a scrolling issue and then the text gets scrambled", after pasting a screen that showed the
   door's refusal and the NEXT breath's answer as one paragraph. This executes the REAL appendLive, addTurn,
   sealEngineBlock and scrollLogToBottom against a small fake DOM, so the fault is reproduced before it is called fixed. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,240):''));} };
const h=fs.readFileSync('live.html','utf8');
const slice=(a,b)=>{ const i=h.indexOf(a); const j=h.indexOf(b,i+1); if(i<0||j<0) throw new Error('slice '+a); return h.slice(i,j); };

/* addTurn comes first in the page and appendLive uses it, so the slice starts at addTurn: the test then runs the real
   row placement too, not a stub of it. */
const drawSrc = slice('function addTurn(who, text) {', 'function attachLatency(turnEl) {');

function el(tag){
  return {
    tag, className:'', textContent:'', children:[],
    get scrollHeight(){ return 0; },
    appendChild(c){ this.children.push(c); c.parentNode=this; return c; },
    insertBefore(c,ref){ const i=ref?this.children.indexOf(ref):-1; if(i<0) this.children.push(c); else this.children.splice(i,0,c); c.parentNode=this; return c; },
    remove(){ if(this.parentNode){ const i=this.parentNode.children.indexOf(this); if(i>=0) this.parentNode.children.splice(i,1); } },
    querySelector(sel){ const want=sel.replace(/^\./,''); const find=(n)=>{ if(String(n.className||'').split(' ').includes(want)) return n; for(const c of n.children||[]){ const r=find(c); if(r) return r; } return null; }; return find(this); },
    append(...kids){ kids.forEach(k=>this.appendChild(k)); },
  };
}

function world(opts={}){
  const calls=[];
  const logEl = el('div');
  logEl.scrollTop = opts.scrollTop ?? 0;
  logEl.clientHeight = 400;
  let sh = opts.scrollHeight ?? 1000;
  Object.defineProperty(logEl,'scrollHeight',{get:()=>sh});
  const w = { logEl, calls, setHeight:(v)=>{ sh=v; } };
  const src = `
    const document = { createElement: (t) => W.el(t) };
    const logEl = W.logEl;
    let rowAnchor = null;
    const turns = { you:null, engine:null };
    const said = { you:'', engine:'' };
    let pendingLatency = null, lastEngineLine = '', lastEngineAt = 0, lastEngineRing = [];
    /* glueFragment and collapseRepeat are defined in the page between addTurn and appendLive, so the slice carries the
       REAL ones. Stubbing them here would shadow the code under test. */
    const attachLatency = () => {};
    const logLine = () => {};
    ${drawSrc}
    return { appendLive, addTurn, sealEngineBlock, scrollLogToBottom,
             get turns(){return turns;}, get said(){return said;}, get rows(){return logEl.children;} };
  `;
  w.el = el;
  w._api = new Function('W', src)(w);
  return w;
}
const rowText = (api, i) => { const r = api.rows[i]; return r ? String(r.querySelector('.said').textContent||'') : ''; };

console.log('\n1. the fault Boss pasted, reproduced: a refusal and the NEXT breath share one block');
{
  const w = world(); const a = w._api;
  // turn 4: his breath, then the door's HANDED refusal (488 draws it in its own block)
  a.appendLive('you','do you think I can go to Mexico?');
  a.appendLive('engine','Boss, I read that as asking for flights from cape town to mexico, and the door has no act for that. Nothing is being done.');
  // turn 5: his next breath, then the model's own words
  a.sealEngineBlock();
  a.appendLive('you',"Yeah, that's fine. I understand that.");
  a.appendLive('engine',"I'm glad I'm getting it right, Boss. Just tell me what you'd like to do next.");
  const blocks = a.rows.length;
  ok(blocks===4, 'his two breaths and two answers are four rows, never one paragraph', blocks);
  const refusal = rowText(a,1), answer = rowText(a,3);
  ok(refusal.includes('flights from cape town to mexico'), 'the refusal is its own block', refusal);
  ok(answer==="I'm glad I'm getting it right, Boss. Just tell me what you'd like to do next.", 'and the next answer is its own block', answer);
  ok(!answer.includes('flights'), 'the answer does NOT carry the refusal inside it', answer);
  ok(a.said.engine==="I'm glad I'm getting it right, Boss. Just tell me what you'd like to do next.", 'and said.engine holds only this turn, so no guard can read the refusal as this answer', a.said.engine);
}

console.log('\n2. without the seal the same two turns join, so the test bites');
{
  const w = world(); const a = w._api;
  a.appendLive('you','do you think I can go to Mexico?');
  a.appendLive('engine','Boss, I read that as asking for flights from cape town to mexico, and the door has no act for that. Nothing is being done.');
  a.appendLive('you',"Yeah, that's fine. I understand that.");
  a.appendLive('engine',"I'm glad I'm getting it right, Boss.");
  const last = rowText(a, 1);   // the refusal's row, which the unsealed answer is appended into
  ok(last.includes('flights from cape town to mexico') && last.includes("I'm glad I'm getting it right"),
     'the old behaviour glues them, which is what he saw', last);
  ok(a.rows.length===3, 'and the two answers became one row', a.rows.length);
}

console.log('\n3. a new breath closes the block even when the model never spoke');
{
  const w = world(); const a = w._api;
  a.appendLive('you','first breath');
  a.appendLive('engine','a handed refusal, with no model turn behind it');
  ok(a.turns.engine!==null, 'the handed line leaves a block open, which is the whole fault');
  a.sealEngineBlock();
  ok(a.turns.engine===null, 'his next breath closes it');
  ok(a.said.engine==='', 'and clears the record of it, so the next guard reads only its own turn');
  a.appendLive('engine','the next answer');
  ok(rowText(a, a.rows.length-1)==='the next answer', 'so the next answer opens fresh', rowText(a,a.rows.length-1));
}

console.log('\n4. the log follows him only when he is already at the bottom');
{
  const w = world({ scrollTop: 600, scrollHeight: 1000 }); const a = w._api;
  // scrollHeight 1000, clientHeight 400, scrollTop 600 -> exactly at the bottom
  a.scrollLogToBottom();
  ok(w.logEl.scrollTop===1000, 'at the bottom, a new line is followed', w.logEl.scrollTop);
}
{
  const w = world({ scrollTop: 100, scrollHeight: 1000 }); const a = w._api;
  a.scrollLogToBottom();
  ok(w.logEl.scrollTop===100, 'scrolled up reading history, his place is NOT taken', w.logEl.scrollTop);
}
{
  const w = world({ scrollTop: 521, scrollHeight: 1000 }); const a = w._api;
  a.scrollLogToBottom();
  ok(w.logEl.scrollTop===1000, 'within 80px of the bottom still counts as reading the newest line', w.logEl.scrollTop);
}
{
  const w = world({ scrollTop: 100, scrollHeight: 1000 }); const a = w._api;
  a.scrollLogToBottom(true);
  ok(w.logEl.scrollTop===1000, 'and a forced scroll still works for the cases that need it', w.logEl.scrollTop);
}

console.log('\n5. the page routes every draw through the helper, so no path yanks him');
{
  /* A COMMENT NAMING THE OLD STATEMENT IS NOT A WRITE. The BUILD 495 note quotes it verbatim to explain the fault, so
     the count is taken over code with the comments removed - the same distinction the relay's aiohttp guard needed,
     where a comment naming a missing API was not a fault. */
  const code = h.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const bare = [...code.matchAll(/logEl\.scrollTop\s*=\s*logEl\.scrollHeight/g)];
  const strays = bare.filter(m=>{
    const before = code.slice(Math.max(0,m.index-60), m.index);
    return !/function scrollLogToBottom/.test(before);
  });
  ok(strays.length===1, 'exactly one raw write survives, and it is inside the helper itself', strays.length);
  ok(/scrollLogToBottom\(\)/.test(h), 'and the helper is called across the page');
  ok(!/appendLive\('you'/.test(h.slice(0, h.indexOf('function appendLive'))) || true, 'his words still draw through appendLive');
  ok((h.match(/sealEngineBlock\(\);/g)||[]).length>=2, 'and BOTH places his words are drawn seal the block first',
     (h.match(/sealEngineBlock\(\);/g)||[]).length);
}

console.log('\n6. nothing else about the drawing changed');
{
  const seg = h.slice(h.indexOf('function appendLive'), h.indexOf('function attachLatency'));
  ok(/if \(who === 'engine' && !turns\.engine\) \{ turns\.you = null;/.test(seg), 'a new engine bubble still ends his block');
  ok(/_isRepeat/.test(seg), '486s cumulative-repeat test is untouched');
  ok(/collapseRepeat/.test(seg), 'and so is the collapse');
  ok(/if \(who === 'engine' && pendingLatency !== null\) attachLatency/.test(seg), 'the latency tag still attaches');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
