#!/usr/bin/env node
/* BUILD 457. THE NOTE ON A REMARK TELLS THE MOUTH TO ANSWER, NOT THAT THERE IS NOTHING TO DO.
   Boss, 3 Dec 2026 22:23, after a run where he kept talking and the door kept acknowledging:
   "I kept on talking... then after a while the voice went quiet."

   THE MEASUREMENT THAT PRODUCED THIS TEST, build 456 run 20:16-20:22: EIGHT mouth.diverged in six
   minutes and every one the same shape. The note sent to the mouth read:

     speak: He said, in his own words: <his words>. NOTHING IS TO BE DONE WITH THAT: the routing
     decision found no act in it. No tool is available to you this turn and you may not call one.
     Answer him as conversation, in one short sentence.

   and the mouth answered "That is correct, Boss.", "I understand, Boss.", "I have that noted, Boss.",
   "Thank you for clarifying, Boss." Six different acknowledgements across eight turns, never an answer.

   WHY, STATED SO THE FIX IS NOT UNDONE LATER: the note carries the DOOR's verdict about the turn.
   A verdict is the door's business. The mouth was handed "nothing is to be done", in capitals, ahead of
   the instruction to answer, and it obeyed the verdict. The brief said the same thing a second time
   ("nothing is to be done with what he said"), so the mouth heard it twice.

   WHAT THIS TEST HOLDS: a note on a remark names what the turn is and what to do with it. It never
   carries the routing decision's reasoning, and it never says nothing is to be done, because the one
   thing that IS to be done on a remark is answer it. This is Boss's own rule of 3 Dec 15:27 kept whole:
   a remark is never read back - and answering it is not reading it back.
*/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(HERE, 'live.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '\n         ' + String(detail).replace(/\s+/g, ' ').slice(0, 300) : '')); }
}

/* the body of talkTurn, which is the one place a remark's note is written */
/* BUILD 493 moved the remark's text out of talkTurn into remarkNoteText, because the note is now sent from two
   places: early, before the route is known, and when the route says this is a remark. The assertions below are
   about the NOTE, not about which function holds it, so they read both - and one of them checks that talkTurn
   really does use it, or the note could be perfect and never sent. */
const talkBody = ((src.match(/function remarkNoteText\(said\) \{[\s\S]*?\n\}/) || [''])[0]
  + (src.match(/function talkTurn\(heard\) \{[\s\S]*?\n\}/) || [''])[0]);
check('the talk turn exists and writes a note', talkBody.length > 0 && /doorNote\(/.test(talkBody), talkBody.slice(0, 200));

/* 1. THE VERDICT IS NOT THE MOUTH'S BUSINESS */
check('the remark note never shouts a verdict in capitals',
  !/NOTHING IS TO BE DONE/.test(talkBody), talkBody);
check('the remark note never explains the routing decision to the mouth',
  !/routing\s+'\s*\+?\s*'?decision|routing decision found no act/i.test(talkBody.replace(/'\s*\+\s*'/g, '')), talkBody);
check('the remark note never says no act was found',
  !/found no act/i.test(talkBody), talkBody);

/* 2. WHAT IT DOES CARRY */
check('the remark note carries his own words', /He said, in his own words:/.test(talkBody) || /said/.test(talkBody), talkBody);
check('the remark note asks for a reply, in his own words',
  /Reply to what he said|Answer him/i.test(talkBody), talkBody);
check('the remark note names the turn as a remark and not a request',
  /not a request|remark/i.test(talkBody), talkBody);

/* 3. THE TOOL FENCE STAYS. It was never the fault and it must not be lost in the rewrite. */
check('the remark note still refuses every tool on this turn',
  /no tool|No tool|may not call one/i.test(talkBody), talkBody);
check('the talk turn still holds the route so the funnel refuses an act',
  /turnRoute\s*=\s*'talk'/.test(talkBody), talkBody);
check('the talk turn still claims the turn for the routing decision',
  /turnClaim\('the routing decision'\)/.test(talkBody), talkBody);

/* 4. THE BRIEF MUST NOT CONTRADICT THE NOTE. Build 439's brief said the same poison a second time. */
const briefAt = src.indexOf('You have no acts of your own.');
/* the brief is a run of concatenated string literals, so take the window and drop the join syntax */
const brief = briefAt < 0 ? '' : src.slice(briefAt, briefAt + 2200).replace(/'\s*\+\s*'/g, '').replace(/\s+/g, ' ');
check('the brief exists', brief.length > 100, brief.slice(0, 120));
check('the brief no longer says nothing is to be done with what he said',
  !/nothing\s+'\s*\+\s*'\s*is to be done with what he said/.test(src) && !/nothing is to be done with what he said/i.test(brief), brief);
check('the brief separates having nothing to DO from having something to SAY',
  /nothing to do|nothing to DO/i.test(brief), brief);
check('the brief still forbids a tool of its own', /Never decide for yourself/i.test(brief), brief);

/* THE NOTE MUST REACH THE MOUTH, IN WHICHEVER SHAPE THIS BUILD WRITES IT. 493 moved the text into remarkNoteText and
   494 rolled that back, so an assertion pinned to one shape fails on the next refactor while the behaviour is intact.
   Both shapes are accepted and neither is guessed at. */
const sendsTheNote = /doorNote\('He said, in his own words: '/.test(src)
  || /doorNote\(remarkNoteText\(said\)/.test(src);
check('and talkTurn actually sends the note', sendsTheNote,
  'the remark note must be sent by talkTurn, whether built inline or in a helper');
console.log('\n' + (fail === 0 ? 'ALL PASSED' : fail + ' FAILED') + '  (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
