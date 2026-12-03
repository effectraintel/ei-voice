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
const settleBody = (src.match(/function heardSettle\(text, why[\s\S]*?\n\}/) || [''])[0];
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
check('the settle window marks the source it is told, defaulting to the ear',
  /heardMarkSource\(from \|\| 'ear'\)/.test(settleBody), settleBody.slice(0, 160));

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
check('the probe asks for input transcription', /inputAudioTranscription: \{\}/.test(probeBody));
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

/* ==========================================================================================
   BUILD 455. THE EAR KEEPS THE CLOCK AND THE PROBE SUPPLIES THE WORDS.
   Boss, 3 Dec 2026 21:58, choosing between the two shapes: "the ear keeps the clock and the probe
   supplies the words...Let's give it"

   WHAT THIS SECTION ASSERTS, and why it is run rather than pattern-matched: the choice of which
   transcriber's words a turn carries is ONE decision, so it lives in one named function and the test
   executes it. A rule that only exists inline in earFinish can be read but never run, which is how
   "from: ear" stayed true for eight turns while everyone believed the probe was being compared.

   THE CONTRACT, in three lines:
     1. the probe's words are used when the probe produced a reading FOR THIS TURN
     2. the ear's words are used when it did not, and the ear always decides WHEN the turn ended
     3. a probe reading from a previous turn is never carried into this one
   ========================================================================================== */
console.log('\nTHE EAR KEEPS THE CLOCK, THE PROBE SUPPLIES THE WORDS\n');

const pickBody = (src.match(/function hearPickWords\([\s\S]*?\n\}/) || [''])[0];
let pick = null;
try { pick = pickBody ? new Function(pickBody + '; return hearPickWords;')() : null; } catch (e) { pick = null; }
check('the choice of transcriber is one named function that can be run', !!pick,
  pickBody ? 'could not evaluate' : 'hearPickWords is not in live.html');

if (pick) {
  const T = 1000 * 1000;
  /* 1. THE PROBE READ THIS TURN, so its words are the turn's words. */
  let r = pick('a letter from sale', 'Aletta van Zyl', T + 500, T - 4000, T + 600);
  check('a probe reading for this turn wins the turn', r.text === 'Aletta van Zyl', JSON.stringify(r));
  check('and the record names the probe as the source', r.from === 'probe', JSON.stringify(r));

  /* 2. THE PROBE SAID NOTHING THIS TURN, so the ear's words stand. */
  r = pick('a letter from sale', '', 0, T - 4000, T + 600);
  check('with no probe reading the ear\'s words stand', r.text === 'a letter from sale', JSON.stringify(r));
  check('and the record says so plainly', r.from === 'ear', JSON.stringify(r));

  /* 3. THE PROBE IS ONE TURN BEHIND. Its reading landed BEFORE the last turn closed, so it belongs to
        the previous utterance and carrying it here would attribute old words to new speech. */
  r = pick('the second thing', 'Aletta van Zyl', T - 5000, T - 4000, T + 600);
  check('a probe reading from a previous turn is refused', r.text === 'the second thing', JSON.stringify(r));
  check('and the source falls back to the ear rather than lying', r.from === 'ear', JSON.stringify(r));

  /* 4. THE PROBE WENT QUIET LONG AGO. Newer than the last turn, but far too old to be these words. */
  r = pick('what he actually said', 'something from minutes ago', T - 120000, T - 4000, T + 600);
  check('a probe reading far older than this turn is refused', r.text === 'what he actually said', JSON.stringify(r));

  /* 5. NEITHER PRODUCED WORDS. The seam must hand on nothing rather than a guess. */
  r = pick('', '', 0, 0, T);
  check('neither transcriber producing words hands on nothing', r.text === '', JSON.stringify(r));

  /* 6. THE PROBE RETURNED ONLY WHITESPACE, which is not a reading. */
  r = pick('the ear heard this', '   ', T + 500, T - 4000, T + 600);
  check('whitespace from the probe is not a reading', r.text === 'the ear heard this', JSON.stringify(r));
}

/* 7. THE SEAM USES IT. The decision is worthless if earFinish still hands over its own words. */
const finishBody = (src.match(/function earFinish\(why\) \{[\s\S]*?\n\}/) || [''])[0];
check('earFinish asks the decision rather than assuming the ear', /hearPickWords\(/.test(finishBody),
  finishBody.slice(0, 100));
check('and hands the chosen words to the turn, not the ear\'s own',
  /heardSettle\(\s*chosen|heardSettle\(\s*picked/.test(finishBody) || /const chosen/.test(finishBody),
  finishBody.slice(-260));

/* 8. THE EAR STILL KEEPS THE CLOCK. Boss chose this shape precisely so endpointing is not re-tested. */
check('earFinish hands the ear\'s own words over for comparison',
  /heardSettle\(chosen, why, pick\.from, text\)/.test(finishBody), finishBody.slice(-200));
check('the ear still decides when the turn ended (EAR_END_MS untouched)',
  /EAR_END_MS\s*=\s*1800/.test(src), (src.match(/EAR_END_MS\s*=\s*\d+/) || [''])[0]);
check('the probe still never decides a turn (activity detection stays off)',
  /automaticActivityDetection[\s\S]{0,200}?disabled\s*:\s*true/.test(src),
  'the probe must not be able to close a turn');

console.log('');
if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
console.log('ALL PASSED');
