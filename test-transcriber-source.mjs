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


/* BUILD 451 · THE THIRD ROUTE. A transcription-only session beside the ear, which is an instrument and must
   never become a second decider. Boss: "I'm leaning towards the 3rd" then "Ok let's do it". */
const probeBody = (src.match(/function probeOpen\(d\) \{[\s\S]*?\n\}/) || [''])[0];
const probePcmBody = (src.match(/function probePcm\([^)]*\) \{[\s\S]*?\n\}/) || [''])[0];
const earFeedBody = (src.match(/function earFeed\(data, rms, ours\) \{[\s\S]*?\n\}/) || [''])[0];

console.log('\nTHE THIRD ROUTE · a transcriber that may never answer\n');
check('the probe opener exists', probeBody.length > 0);
check('the probe opens its own socket', /new WebSocket\(p\.ws/.test(probeBody));
/* 491: this used to assert the empty object, which WAS the fault. An empty inputAudioTranscription means the reader
   that carries every turn has no bias at all, and on Boss's 00:05:32 turn it wrote "Valletta" for "Ballito". The
   assertion now requires the field AND the vocabulary inside it. */
check('the probe asks for input transcription', /inputAudioTranscription:\s*\{/.test(probeBody));
check('and it is no longer empty', !/inputAudioTranscription:\s*\{\s*\}/.test(probeBody));
check('it carries the words the estate actually says', /customVocabulary:\s*PROBE_VOCAB/.test(probeBody));
check('the probe cannot decide a turn: activity detection disabled',
  /automaticActivityDetection: \{ disabled: true \}/.test(probeBody));
check('the probe is given a start boundary', /activityStart/.test(probePcmBody));
check('the probe is given an end boundary', /activityEnd/.test(probePcmBody));
check('THE PROBE NEVER FEEDS THE TURN', !/heardFragment\(|heardSettle\(|heardBuf/.test(probeBody + probePcmBody));
check('the ear feeds the probe beside it', /probePcm\(pcm16, voiced\)/.test(earFeedBody));
check('the ear still feeds itself', /earPcm\(pcm16\)/.test(earFeedBody));
check('THE PROBE CONVERTS THE SAMPLES, because downsample returns float32', /new Int16Array/.test(probePcmBody) && /0x7fff/.test(probePcmBody));
check('hear.source carries the probe reading', /probe: \(probeAt/.test(flushBody));
check('a probe that cannot open only says so', /hear\.probe\.off/.test(src));
check('the probe model is named, not guessed', /gemini-3\.5-transcribe-live/.test(src) || /p\.model/.test(probeBody));


/* STEP ONE, Boss's route 3 Dec 2026 20:37: "ask for the alternatives. max_alternatives = 5, log the strings.
   One line on the relay, one trace facility, no audio kept, no new model. It settles something we cannot
   currently know: whether all five hypotheses share 'a letter' because the prior is that strong, or whether
   'Aletta van Zyl' sits at rank three."

   WHAT THIS ASSERTS: the door reads the field the relay now sends, logs it as its own facility, and NEVER
   lets it touch the turn. The turn still comes from the ear's rank one, because the repair rule (doctrine v7)
   says the words are never silently rewritten. The alternatives are evidence, not a correction. */
const altsBlock = (src.match(/\/\* BUILD 453[\s\S]*?logLine\('ear\.alts'[\s\S]*?\n\s*\}/) || [''])[0];
check('STEP ONE: the door reads the alternatives the relay now sends', /f\.alts/.test(src));
check('STEP ONE: it logs them as its own facility', /logLine\('ear\.alts'/.test(src));
check('STEP ONE: only when there is more than one reading, so an old relay stays silent',
  /length > 1/.test(altsBlock), altsBlock.slice(0, 80));
check('STEP ONE: the alternatives never feed the turn',
  !/heardFragment\(|heardSettle\(|heardBuf|earTakesFinal\(/.test(altsBlock), altsBlock.slice(0, 120));
check('STEP ONE: the log names how many readings came back', /length/.test(altsBlock) && /alts/i.test(altsBlock));
check('STEP ONE: the log says rank one is what the turn actually got',
  /rank 1|rank one/i.test(altsBlock), altsBlock.slice(0, 160));

console.log('');
if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
console.log('ALL PASSED');
