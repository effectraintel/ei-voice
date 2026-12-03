/* test-transcriber-source.mjs  ·  the failing test, written before the instrument, 3 Dec 2026
 *
 * BOSS'S RULING, 3 Dec 2026 17:29, verbatim: "The transcriber should be what we feed the Perception.
 * So whichever is the most accurate..." And then, 17:31: "yes let's run a field test first before we
 * make the final decision..."
 *
 * SO THIS IS AN INSTRUMENT, NOT A FIX. It changes nothing about what the door hears or does. It makes
 * the comparison visible in the trace, because today it is invisible and that is why the question cannot
 * be answered.
 *
 * WHAT THE CODE ACTUALLY DOES TODAY, established by reading it rather than assuming:
 *   - the ear's reading arrives at earFinish() and reaches the turn through heardSettle() at line 16534
 *   - Gemini's reading arrives at sc.inputTranscription and reaches the turn through heardFragment()
 *   - BOTH write heardBuf, which heardFlush() reads, so whichever arrives first can win the utterance
 *   - nothing in the record says which one supplied the words that were acted on
 *
 * WHAT THIS ASSERTS:
 *   1. every flush names the source(s) that supplied the words
 *   2. the flush carries BOTH readings of the same utterance, so they can be compared word for word
 *   3. the ear's reading is captured before it is cleared, or the comparison is impossible
 *   4. Gemini's reading is captured as it arrives
 *   5. the instrument does not change the turn: heardFlush still takes its words from heardBuf alone
 *   6. the markers are cleared after a flush, so one utterance is never attributed to the next
 *
 * Run: node test-transcriber-source.mjs
 */
import { readFileSync } from 'node:fs';

const src = readFileSync('live.html', 'utf8');
let fails = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ok   ' + name);
  else { fails++; console.log('  FAIL ' + name + (detail ? '   ' + detail : '')); }
};

const flushBody = (src.match(/async function heardFlush\(why\) \{[\s\S]*?\n\}/) || [''])[0];
const settleBody = (src.match(/function heardSettle\(text, why\) \{[\s\S]*?\n\}/) || [''])[0];
const fragBody = (src.match(/function heardFragment\(text\) \{[\s\S]*?\n\}/) || [''])[0];

console.log('WHICH TRANSCRIBER FED THE TURN · the field test\n');

check('the flush exists', flushBody.length > 0);
check('the settle window exists', settleBody.length > 0);
check('the transcript fragment path exists', fragBody.length > 0);

/* 1. the flush names its source */
check('the flush logs hear.source', /logLine\('hear\.source'/.test(flushBody));
check('hear.source names the source', /from:/.test(flushBody));

/* 2. both readings travel together, so they can be compared */
check('hear.source carries the ear reading', /\bear:/.test(flushBody));
check('hear.source carries the transcript reading', /\bgemini:/.test(flushBody));

/* 3. the ear's words are kept before earFinish clears them */
check('the settle window keeps the ear reading', /earSettled\s*=/.test(settleBody));
check('the settle window marks the ear as the source', /heardMarkSource\('ear'\)/.test(settleBody));

/* 4. the transcript is captured as it arrives */
check('the fragment path marks the transcript as the source', /heardMarkSource\('gemini'\)/.test(fragBody));

/* 5. the instrument does not change the turn */
check('the flush still reads heardBuf', /String\(heardBuf \|\| ''\)\.trim\(\)/.test(flushBody));
check('the flush reads no other buffer for the turn',
  !/const heard = [^;]*(earSettled|gemText)/.test(flushBody));

/* 6. one utterance is never attributed to the next */
check('the markers are cleared after a flush',
  /heardFrom = ''/.test(flushBody) && /earSettled = ''/.test(flushBody) && /gemText = ''/.test(flushBody));

/* the source marker must be a closed set of words, not free text */
check('the source marker is one of ear, gemini or both', /'both'/.test(src) && /'gemini'/.test(src) && /'ear'/.test(src));

console.log('');
if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
console.log('ALL PASSED');
