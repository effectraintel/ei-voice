/* test-pack-origin-499.mjs · 5 Dec 2026
   Boss's run on 498: "can you tell me about myself, Edwin van Zyl and Effectra?" answered "I cannot find information
   about you and Effectra", then a song line. Root cause: the facts pack refused the door's own origin, so the mouth
   held nothing. These assertions pin both fixes against the REAL sources. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,200):''));} };

console.log('\n1. the pack now answers the door, and still refuses a stranger');
{
  const pack=fs.readFileSync('/app/conversations/6a9992aa180e3a24469c27de/functions/doorNowPack.ts','utf8');
  const list=pack.slice(pack.indexOf('const ORIGINS = ['), pack.indexOf('];', pack.indexOf('const ORIGINS = [')));
  ok(list.includes('https://door.effectra.ai'), 'the door\'s own address is on its list', 'missing');
  for (const o of ['https://effectra.ai','https://www.effectra.ai','https://door.effectraintelligence.com','https://voice.effectraintelligence.com']) {
    ok(list.includes(o), 'and so is ' + o);
  }
  ok(list.includes('https://effectraintel.github.io'), 'the old GitHub Pages door still works');
  ok(list.includes('https://knownforme.com'), 'and knownforme.com');
  ok(!/evil|example\.com/.test(list), 'nothing wildcarded in');
  ok(/if \(origin && !ORIGINS\.includes\(origin\)\)/.test(pack), 'the gate is still a real gate, not a pass-through');
}

console.log('\n2. the same list the door\'s other functions already carry');
{
  const a=fs.readFileSync('/app/conversations/6a9992aa180e3a24469c27de/functions/doorKeyAdmin.ts','utf8');
  const admin=a.slice(a.indexOf('const ORIGINS = ['), a.indexOf('];', a.indexOf('const ORIGINS = [')));
  const pack=fs.readFileSync('/app/conversations/6a9992aa180e3a24469c27de/functions/doorNowPack.ts','utf8');
  const pl=pack.slice(pack.indexOf('const ORIGINS = ['), pack.indexOf('];', pack.indexOf('const ORIGINS = [')));
  const get=(s)=>[...s.matchAll(/'https?:\/\/[^']+'/g)].map(m=>m[0].replace(/'/g,'')).sort();
  const A=get(admin), P=get(pl);
  ok(A.every((x)=>P.includes(x)), 'every origin the key admin allows is allowed here too',
     A.filter(x=>!P.includes(x)).join(','));
}

console.log('\n3. the song guard no longer hunts on a turn with no song in it');
{
  const h=fs.readFileSync('live.html','utf8');
  const code=h.replace(/\/\*[\s\S]*?\*\//g,'');
  ok(/const songInPlay = \(\(\) => \{/.test(code), 'the guard asks whether a song is in play');
  for (const sig of ['songDraft','songMaking()','songInFlight()','shareStage','madeShare','awaitSong']) {
    ok(code.includes(sig), 'it counts ' + sig + ' as a song in play');
  }
  const gate=code.indexOf('if (!songInPlay) {');
  const ask=code.indexOf("doorAsk('Nothing has been searched yet");
  ok(gate>0 && ask>gate, 'the gate stands BEFORE the song line is spoken', gate+' vs '+ask);
  const between=code.slice(gate, ask);
  ok(/claim\.notsong/.test(between), 'and the silence is recorded, not assumed');
  ok(between.indexOf('return;')>0, 'and it returns without speaking');
  ok(!/doorAsk/.test(code.slice(gate, gate+900).split('return;')[0]), 'no line is spoken on that path');
}

console.log('\n4. a real song turn is untouched');
{
  const h=fs.readFileSync('live.html','utf8');
  ok(/doorAsk\('Nothing has been searched yet, Boss\. Which song is it\?'/.test(h),
     'the song line still exists for a turn that has a song in it');
  ok(/awaitSong = Date\.now\(\);\s*\n\s*try \{ noteSongAnswer\(hisWords\); \}/.test(h) || /noteSongAnswer\(hisWords\)/.test(h),
     'and his named title still goes to the rail instead of being asked for again');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
