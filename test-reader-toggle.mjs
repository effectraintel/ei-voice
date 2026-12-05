/* test-reader-toggle.mjs  ·  build 466, 4 Dec 2026
 *
 * BOSS'S ASK, 4 Dec 2026 16:47, verbatim: "Put it live next to the other pair of ears as i said with the
 * option to toggle the ears as I need"
 *
 * SO THE DOOR NOW HAS THREE READERS AND ONE CHIP. This test asserts the properties that make that safe
 * rather than merely present, and it reads the real files rather than a description of them.
 *
 * WHAT IT ASSERTS:
 *   1. there are three readers, and the chip cycles them in one fixed order
 *   2. the default is the SCRIBE as of build 468, because on Boss's own voice it was the only reader that got
 *      every name right ("Scribe it is clearly the winner on my Afrikaans accent", 4 Dec 2026 17:43). The ear
 *      is still the clock in every mode and still the fallback, so the default never leaves him with nothing.
 *   3. the choice survives a reload
 *   4. the EAR STILL ENDS THE TURN IN EVERY MODE: the handover sits after the ear's own verdict, and no
 *      reader function opens, closes or reopens the ear
 *   5. a reader that returns nothing falls back to the ear, so he is never left with nothing
 *   6. the scribe is called ONLY when it is the chosen reader, so no model is spent unasked
 *   7. the scribe model is v2, because v3 scored zero on South African proper nouns where v2 scored three
 *   8. the backend runs a named reader ALONE, so a reader never answers as a different reader
 *   9. the buffer is cleared after every turn, so one turn's audio never leaks into the next
 *
 * Run: node test-reader-toggle.mjs
 */
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./live.html', import.meta.url), 'utf8');
const fn = readFileSync(new URL('../functions/eiVoiceHear.ts', import.meta.url), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what); } };
const has = (s, t) => s.indexOf(t) > -1;

console.log('\n1. three readers, one chip, one fixed order');
/* THE DEFAULT READER HAS MOVED TWICE IN ONE HOUR, AND BOTH MOVES ARE RECORDED HERE ON PURPOSE.
   468: the scribe (ElevenLabs batch) became the default because on Boss's own voice it returned Aletta van Zyl,
        Bloemfontein, Kimberley, Nadia van Zyl and Jacques Oosthuizen all correct in one run, where the probe wrote
        "Jock Zonfrillo" and the ear wrote "jog, with Tyson". Boss's verdict: "Scribe it is clearly the winner on my
        Afrikaans accent."
   490: I moved the default to the probe on the strength of ONE word - he said "a spaceship" and the ear had written
        "patient" - and migrated his stored choice away from the scribe. That was wrong: one correct word is not
        evidence against five names, and it undid a verdict he had already given.
   492: Boss caught it - "didn't we fix this by switching to ElevenLabs when we tested Bloemfontein and Aletta and the
        other words?" - and ElevenLabs carries the turn again, now as 'live' (the realtime streaming reader) because it
        holds the same keyterms that fixed the names and commits in 262ms instead of the batch scribe's 1.2-2.2s. */
ok(has(html, "let READER = 'live';"), 'the reader state exists and defaults to ElevenLabs realtime (492)');
ok(has(html, "localStorage.getItem('ei.reader.492')"), 'and a reader saved before 492 is moved exactly once');
/* BUILD 477. A fourth reader arrived, so this asserts the ORDER rather than one old string: the chip must still
   walk a single fixed ring and come back to the ear, so no reader can ever be unreachable and none is hidden. */
const _cycle = (html.match(/function readerCycle\(\)[\s\S]{0,500}?\n\}/) || [''])[0];
ok(_cycle.includes("READER === 'ear' ? 'probe'")
  && _cycle.includes("READER === 'probe' ? 'scribe'")
  && _cycle.includes("READER === 'scribe' ? 'live'")
  && /:\s*'ear'/.test(_cycle),
  'the chip cycles ear -> probe -> scribe -> live -> ear, one order and no fifth');
ok(has(html, 'id="readerchip"') && has(html, 'id="readername"'),
  'there is a chip showing which reader carries the turn');

console.log('\n2. the ear still owns the clock, whatever carries the words');
ok(has(html, "const saved = localStorage.getItem('ei.reader')"), 'a saved choice is honoured');
ok(/saved === 'probe' \|\| saved === 'scribe' \|\| saved === 'ear'/.test(html),
  'only the three known readers are accepted back from storage');
ok(has(html, 'localStorage.setItem(\'ei.reader\', READER)'), 'the choice survives a reload');

console.log('\n3. the ear still ends the turn in every mode');
const carryAt = html.indexOf('function readerCarry(');
const carryBody = html.slice(carryAt, carryAt + 2000);
ok(carryAt > 0, 'the handover function exists');
ok(!/earOpen\(|earWs\s*=\s*new|earClosed\s*=/.test(carryBody),
  'no reader opens, closes or reopens the ear: the clock is not theirs to move');
/* BUILD 474 put drawProvisional on this same line, so the assertion is on the call site rather than on the
   exact string: what matters is that the handover is ONE place and that it comes after the ear's verdict. */
const handoverAt = html.indexOf('readerCarry(text, why)');
const verdictAt = html.indexOf('earVerdictNow(text)');
ok(handoverAt > 0, 'the handover is a single named place');
ok(verdictAt > 0 && verdictAt < handoverAt,
  'the handover sits AFTER the ear has already decided what kind of turn this is');

console.log('\n4. he is never left with nothing');
const fallbacks = (html.match(/the ear carries (this turn|it)/g) || []).length;
ok(fallbacks >= 3, 'every way a chosen reader can fail falls back to the ear (found ' + fallbacks + ')');
ok(has(carryBody, 'return heardSettle(earText, why);'), 'the ear\'s own words are the fallback text');

console.log('\n5. no model is spent unasked');
const scribeCallAt = html.indexOf("FNBASE + 'eiVoiceHear'");
ok(scribeCallAt > 0, 'the scribe is reached through the existing hear function, not a new one');
const scribeFnAt = html.indexOf('async function scribeTurn(');
ok(scribeFnAt > 0 && html.indexOf('return scribeTurn(earText, why);') > 0,
  'the scribe runs only from the handover, so only when it is the chosen reader');
ok(!/scribeTurn\(/.test(html.slice(0, scribeFnAt)), 'nothing calls the scribe before it is defined');

console.log('\n6. the scribe model is the one that measured best');
ok(has(fn, "const SCRIBE_MODEL = 'scribe_v2';"), 'the backend defaults to scribe_v2');
ok(!/SCRIBE_MODEL = 'scribe_v3'/.test(fn), 'it is not silently the newest model');

console.log('\n7. a named reader runs alone');
ok(has(fn, "const only = (name: string) => want === 'auto' || want === name;"),
  'one predicate decides whether a provider may run');
ok(has(fn, "if (ekey && only('scribe'))") && has(fn, "if (okey && only('openai'))"),
  'every provider is gated by it, so asking for the scribe cannot return OpenAI');
ok(has(fn, "asked: want"), 'a failure says which reader was actually asked for');

console.log('\n8. one turn\'s audio never leaks into the next');
ok(has(html, 'function scribeDone() { scribeOn = false; scribeChunks = []; scribeBytes = 0; }'),
  'the buffer is cleared in one place');
const doneCalls = (html.match(/scribeDone\(\)/g) || []).length;
ok(doneCalls >= 5, 'it is cleared on every exit from a turn, not only the happy one (found ' + doneCalls + ')');
ok(has(html, 'if (voiced && !scribeOn) { scribeOn = true; scribeChunks = []; scribeBytes = 0; }'),
  'a new voiced turn starts a fresh buffer');

console.log('\n9. the build says so in the trace');
ok(has(html, "logLine('reader.set'"), 'switching reader is written down');
ok(has(html, "logLine('reader.carry'"), 'which reader carried a turn is written down');
ok(has(html, "logLine('hear.scribe'"), 'the scribe\'s reading is written down with its latency');

console.log('\n10. the buffer is real audio, not floats truncated to silence (build 467)');
const pcmAt = html.indexOf('function scribePcm(');
const pcmBody = html.slice(pcmAt, pcmAt + 1600);
ok(pcmAt > 0, 'scribePcm exists');
ok(!/new Int16Array\(\w+\.length\);\s*\n\s*copy\.set\(/.test(pcmBody),
  'it does not copy a float buffer straight into an Int16Array, which is the 466 fault');
ok(/v < 0 \? v \* 0x8000 : v \* 0x7fff/.test(pcmBody),
  'it scales floats to 16-bit samples the same way earPcm does');
ok(/Math\.max\(-1, Math\.min\(1, f32\[i\]\)\)/.test(pcmBody), 'it clamps before scaling');
ok(has(html, "logLine('hear.scribe.silent'"), 'a near-silent buffer is named as a capture fault, not a deaf reader');
ok(has(html, 'peak: peak') && has(html, 'secs: Math.round'), 'every scribe line carries bytes, seconds and peak');

console.log('\n9. build 477: the live reader is declared before its audio');
ok(has(html, "function readerBegin()"), 'the page can declare a live turn');
ok(has(html, "if (READER !== 'live') return;"), 'only a live turn is declared, so no other reader pays for it');
ok(has(html, "{ t: 'reader', reader: 'live' }"), 'the declaration names the reader to the relay');
ok(has(html, 'if (voiced && !earSpeech) readerBegin();'),
  'it is sent at the START of a turn, because audio that was not streamed cannot be streamed later');
const _feed = (html.match(/function earFeed\(data, rms, ours\)[\s\S]{0,3000}?\n\}/) || [''])[0];
ok(_feed.indexOf('readerBegin()') > -1 && _feed.indexOf('readerBegin()') < _feed.indexOf('earPcm('),
  'the declaration leaves before the first frame of the turn');
ok(has(html, "if (READER === 'scribe' || READER === 'live') return scribeTurn(earText, why);"),
  'the live reader hands over through the same path as the batch reader');
ok(has(html, "const isLive = f.reader === 'live';"), 'a live turn is not logged as a scribe turn');

console.log('\n' + (fail ? fail + ' FAILED' : 'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail ? 1 : 0);
