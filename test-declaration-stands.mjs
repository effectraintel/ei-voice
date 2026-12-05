#!/usr/bin/env node
/* BUILD 458. A DECLARED ACT THAT NEVER RUNS MUST NOT BECOME A PROMISE THE MOUTH INVENTED.
   Boss, 3 Dec 2026 22:48: "I agree, let's fix that." He was agreeing with the one fault in the 457 run
   he had not been watching for.

   THE MEASUREMENT, build 457 run 20:43-20:45:
     20:43:27 "Can you tell me how much money I have in my bank?"
              -> act.list position.cash.now
              -> note "Say exactly this... Boss, I am going to perform th..." spoken at 681ms. NO FIGURE.
     20:43:53 "Yeah, that sounds right."
              -> talkTurn -> mouth: "Thank you Boss, I will proceed with that action now. I'll let you know
                 when I have the results."
     20:44:13 "You do that now."
              -> talkTurn -> mouth: "Understood Boss, I'm working on getting that information for you.
                 I'll present it as soon as it's ready."
     20:44:51 and 20:45:13 asked again for the position and got the declaration again.
   NOTHING WAS RUNNING. Nothing was ever going to come back.

   WHY IT HAPPENED, and it is not the mouth's fault. Build 435 declares the act and executes nothing, which
   is Boss's own ruling ("EI must not execute the act yet, only report the perceived act"). That is correct.
   But the declaration was spoken and then FORGOTTEN: the next remark was handed to the mouth as an ordinary
   remark with no knowledge that a promise had just been made on the door's behalf. A mouth told nothing
   about the promise fills the gap with progress it does not have. So the door lied by omission and the mouth
   lied in words.

   THE FIX IS THE DOOR'S, NOT A POLICE RULE ON THE MOUTH. Boss's standing instruction is to stop writing
   hardcoded regex and if statements for every change, so there is no pattern-matching guard on phrases like
   "I'll let you know". Instead the door holds the truth and hands it over: while a declaration stands, the
   remark note carries it, and the mouth can only say what is true.

   WHAT THIS TEST HOLDS: a declaration is recorded when it is spoken; a remark answered while it stands is
   told plainly that nothing is running and that no result will arrive; the note forbids the three specific
   claims the mouth made; and the tool fence and the held route are untouched.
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

/* ---- 1. THE DOOR REMEMBERS THE PROMISE IT MADE ------------------------------- */
const stateBlock = (src.match(/let standingDeclaration[^;]*;/) || [''])[0];
check('the door holds a standing declaration', stateBlock.length > 0, stateBlock);

/* BUILD 460 widened this window: the declaration branch gained the record that carries its fields, so the
   line that speaks the promise now sits further from the anchor than 1400 characters. The guard is unchanged,
   it simply has to look far enough to see the branch it is guarding. */
/* BUILD 478 moved the decl read earlier, so a fixed character window from it no longer reaches the line it
   guards. The property is not a distance, so it is asserted as one: the declaration is read, and the line that
   is spoken comes from it, in that order. */
const _declAt = src.indexOf('const decl = String((m && m.declaration)');
const _lineAt = src.indexOf('const line = decl || pointer;');
check('the declaration branch is still the one that speaks the line', _lineAt > -1 && _declAt > -1 && _declAt < _lineAt,
  'decl@' + _declAt + ' line@' + _lineAt);
const declPath = src.slice(_declAt, _lineAt + 60);
check('speaking a declaration records it as standing',
  /standingDeclaration\s*=/.test(declPath), declPath);
/* BUILD 460 turned the bare string into a record carrying action, as_at, version_seen, ground, turn and
   performed. The rule this guards is unchanged and is the reason the record exists: the act it promised is
   kept, not merely a flag that something was promised. */
check('the record keeps the act it promised, not just a flag',
  /standingDeclaration\s*=\s*\{[\s\S]{0,400}?action\s*:/.test(declPath), declPath);

/* ---- 2. THE REMARK NOTE CARRIES IT ------------------------------------------- */
/* BUILD 493 moved the remark's text out of talkTurn into remarkNoteText, because the note is now sent from two
   places: early, before the route is known, and when the route says this is a remark. The assertions below are
   about the NOTE, not about which function holds it, so they read both - and one of them checks that talkTurn
   really does use it, or the note could be perfect and never sent. */
const talkBody = ((src.match(/function remarkNoteText\(said\) \{[\s\S]*?\n\}/) || [''])[0]
  + (src.match(/function talkTurn\(heard\) \{[\s\S]*?\n\}/) || [''])[0]);
check('the talk turn exists', talkBody.length > 0, talkBody.slice(0, 120));
check('the remark note carries the standing declaration',
  /standingDeclaration/.test(talkBody), talkBody);
check('it is added only while a declaration stands, never always',
  /if\s*\(\s*standingDeclaration\s*\)/.test(talkBody), talkBody);

/* ---- 3. IT SAYS THE THREE TRUE THINGS AND FORBIDS THE THREE LIES -------------- */
/* the note is a run of concatenated literals, so join them and normalise the whitespace the joins add */
const noteText = (talkBody.match(/'((?:[^'\\]|\\.)*)'/g) || []).join('').replace(/'/g, '').replace(/\s+/g, ' ');
check('it says nothing is running', /nothing is running/i.test(noteText), noteText.slice(0, 400));
check('it says no result will arrive', /no result will arrive|nothing will come back|never arrive/i.test(noteText), noteText.slice(0, 400));
check('it forbids saying it is working on it', /never say you are working on it|not working on it/i.test(noteText), noteText.slice(0, 400));
check('it forbids promising results', /never promise|promise results/i.test(noteText), noteText.slice(0, 400));
check('it forbids saying it will report back', /report back/i.test(noteText), noteText.slice(0, 400));
check('it still asks for a reply to what he said', /Reply to what he said/i.test(noteText), noteText.slice(0, 400));

/* ---- 4. NOTHING ELSE MOVED --------------------------------------------------- */
check('the route is still held on a talk turn', /turnRoute\s*=\s*'talk'/.test(talkBody), talkBody);
/* REVERSED ON PURPOSE, 5 Dec 2026, BUILD 496. This used to assert that the note said "No tool is available to you this
   turn and you may not call one" - and that sentence was UNTRUE. googleSearch and the Known For Me declarations are
   bound at the session, so they are callable on every turn and a sentence cannot unbind them. Boss caught the
   consequence himself at 00:44 when he asked "did you search the web for that?" and the door could not answer. The
   assertion now pins the correction: the lie must stay gone, and the licence must be what the mouth is told instead. */
check('the false no-tool claim stays gone', !/No tool is available to you this turn/i.test(noteText), noteText.slice(0, 400));
check('and the licence is what the note carries instead', /licence is one subject and it is him/i.test(noteText), noteText.slice(0, 400));
check('the remark note no longer carries the routing verdict', !/NOTHING IS TO BE DONE/.test(talkBody), talkBody);
check('the declaration is not itself altered: build 435 still speaks it', /decl \|\| pointer/.test(declPath), declPath);

/* THE NOTE MUST REACH THE MOUTH, IN WHICHEVER SHAPE THIS BUILD WRITES IT. 493 moved the text into remarkNoteText and
   494 rolled that back, so an assertion pinned to one shape fails on the next refactor while the behaviour is intact.
   Both shapes are accepted and neither is guessed at. */
const sendsTheNote = /doorNote\('He said, in his own words: '/.test(src)
  || /doorNote\(remarkNoteText\(said\)/.test(src);
check('and talkTurn actually sends the note', sendsTheNote,
  'the remark note must be sent by talkTurn, whether built inline or in a helper');
console.log('\n' + (fail === 0 ? 'ALL PASSED' : fail + ' FAILED') + '  (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
