/* test-voice-486.mjs · 5 Dec 2026
   The scramble: a cumulative chunk whose whitespace moved was treated as a fragment and glued onto itself. The
   instrument: every chunk timed against the note's own clock. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d?'  -> '+String(d).slice(0,200):''));} };
const h=fs.readFileSync('live.html','utf8');

console.log('\n1. a repeat replaces, it never glues');
const start=h.indexOf("  /* BUILD 486. A CUMULATIVE REPEAT IS RECOGNISED");
const end=h.indexOf("if (who === 'engine') said[who] = collapseRepeat", start);
const src=h.slice(start,end);
const glue=h.slice(h.indexOf('function glueFragment('), h.indexOf('/* BUILD 318.'));
const mode={};
const run=new Function('glueFragment','streamMode', `
  const said = {}; const who = 'engine';
  return (a, b) => { said[who] = a; const add = b;
  ${src}
  return said[who]; };
`);
const G=new Function('streamMode', glue + '; return glueFragment;')(mode);
const step=run(G,mode);

console.log('\n2. the real shapes');
// the exact fault: the model resends the whole turn with one extra space
ok(step('Hello Boss. I sound like', 'Hello Boss.  I sound like') === 'Hello Boss.  I sound like',
   'a cumulative resend with a doubled space REPLACES rather than doubling the line');
ok(step('I sound like', 'I sound like I am bored') === 'I sound like I am bored',
   'a plain cumulative resend replaces');
ok(step('I sound like', ' I am bored') === 'I sound like I am bored',
   'a genuine delta still appends, with its space');
ok(step('I sound like', 'bored') === 'I sound like bored', 'a bare delta word still gets a space');
ok(step('Boss', '.') === 'Boss.', 'and a full stop still attaches');
ok(step('', 'Hello Boss.') === 'Hello Boss.', 'the first fragment is not judged against anything');

console.log('\n3. the note carries its own clock');
ok(/let lastNoteAt = 0, mouthChunks = 0, mouthFirstChunkAt = 0;/.test(h), 'the note clock exists');
ok((h.match(/lastNoteAt = Date\.now\(\); mouthChunks = 0; mouthFirstChunkAt = 0;/g)||[]).length === 2,
   "and it is reset on BOTH note paths, so a turn cannot inherit the last turn's clock");
ok(/mouth\.first\.chunk'/.test(h), 'the first chunk is timed against the note');
ok(/looksCumulative \? 'CUMULATIVE/.test(h), 'and every chunk declares its own shape, so the scramble is never guessed at again');
ok(/mouthChunks < 12/.test(h), 'bounded per turn, so one long reply cannot flood the trace');

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
