#!/usr/bin/env node
/* BUILD 460. MEANING'S FIRST TEST: A DECLARATION THAT NEVER RUNS MUST NOT STAND SILENTLY FOR EVER.
   Boss, 4 Dec 2026 13:02, ordering it in his own words: "So next: give that declaration its fields, and let
   MEANING's first test land there. Behind the register means doubted. From an earlier turn means unknown,
   rather than standing silently."

   WHY THIS IS STEP 2 AND NOT A GENERIC HOLD. The doctrine's plan said "give MEANING something to test by
   holding a believing". But the door RE-DERIVES everything every turn - moneyAsk is called per sentence and
   capability.list is rebuilt from the register per ask - so a believing that is re-read every time cannot go
   stale. A hold with nothing held would be storage with no consumer. ONE THING IS GENUINELY HELD:
   standingDeclaration, which survives until another declaration replaces it. It is EI's first real believing
   across turns, and until this build it carried NO as_at, NO register version, NO ground and NO verdict. So
   it stood silently for the rest of the session, which is the declare-and-never-perform fault Boss has now
   heard three times (10:35:17 declared "read your cash position"; 10:41:40 declared the same act again with
   no acknowledgement that the first was never kept).

   THE LADDER, and every rung is derived AT USE, never stored (ChatGPT's recursion trap: a stored currency
   verdict is "a second stale register, the register of whether your knowings are stale"):
     performed  nothing stands any more
     doubted    the register has been read since, and its revision has MOVED
     stands     the register has been read since, and its revision is the SAME (an ETag match)
     unknown    it was declared on an earlier turn and nothing has asked the register since

   THE HONEST LIMIT THIS TEST ALSO HOLDS: no TTL, no guessed lifetime, and nothing is stored as a verdict.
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

/* ---- 1. THE DECLARATION NOW CARRIES ITS FIELDS ------------------------------- */
const stateBlock = (src.match(/let standingDeclaration[^;]*;/) || [''])[0];
check('the standing declaration still exists', stateBlock.length > 0, stateBlock);
check('it is no longer a bare string', !/standingDeclaration\s*=\s*''/.test(src), stateBlock);

/* the block is cut to its own end marker, not to a fixed length: build 462 put a comment inside this path and a
   fixed 1800-character slice silently cut the fields it was meant to inspect */
const declStart = src.indexOf('const decl = String((m && m.declaration)');
const declEnd = src.indexOf('const line = decl || pointer;', declStart);
const declPath = src.slice(declStart, declEnd > declStart ? declEnd : declStart + 4000);
check('a declaration is still recorded when it is spoken', /standingDeclaration\s*=/.test(declPath), declPath.slice(0, 200));
check('it records the act it promised', /action\s*:/.test(declPath), declPath);
check('it records the moment it was held', /as_at\s*:/.test(declPath), declPath);
check('it records the revision the ground was at', /version_seen\s*:/.test(declPath), declPath);
check('it records the ground it read', /ground\s*:/.test(declPath), declPath);
check('it records whether it was performed', /performed\s*:/.test(declPath), declPath);
check('it records the turn it was declared in', /turn\s*:\s*TURN\.id/.test(declPath), declPath);

/* ---- 2. THE GROUND READ IS REMEMBERED, SO A CHECK CAN BE DATED ---------------- */
check('the last ground read is held', /let lastGroundRead/.test(src));
const belBlock = src.slice(src.indexOf('const bel = (m && m.believing)'), src.indexOf('const bel = (m && m.believing)') + 1400);
check('a believing updates the last ground read', /lastGroundRead\s*=/.test(belBlock), belBlock.slice(0, 300));
check('it keeps the revision the ground reported', /version\s*:/.test(belBlock), belBlock);
check('it keeps the moment it was read', /at\s*:\s*Date\.now\(\)/.test(belBlock), belBlock);

/* ---- 3. MEANING'S FIRST TEST EXISTS AND IS DERIVED AT USE -------------------- */
const fnSrc = (src.match(/function doubtDeclaration\(\)\s*\{[\s\S]*?\n\}/) || [''])[0];
check('MEANING has a first test', fnSrc.length > 0, fnSrc.slice(0, 200));
check('the verdict is never stored on the declaration (the recursion trap)',
  !/standingDeclaration\.(verdict|currency|status)\s*=/.test(src));

/* ---- 4. THE LADDER BEHAVES, RUN FOR REAL ------------------------------------- */
function run(decl, groundRead, turnId) {
  if (!fnSrc) return { verdict: 'NO TEST' };
  const TURN = { id: turnId };
  const standingDeclaration = decl;
  const lastGroundRead = groundRead;
  const f = new Function('TURN', 'standingDeclaration', 'lastGroundRead',
    fnSrc + '\nreturn doubtDeclaration();');
  return f(TURN, standingDeclaration, lastGroundRead);
}
const base = { action: 'read your cash position', as_at: '2026-12-04T10:41:40Z', version_seen: 'v3', ground: 'capability.register', turn: 1, performed: false, at: 1000 };

check('no declaration means nothing to test', run(null, null, 5) === null);

const doubted = run(base, { version: 'v4', at: 2000 }, 2);
check('a moved register DOUBTS the declaration', doubted && doubted.verdict === 'doubted', JSON.stringify(doubted));
check('the doubt names what it was and what it is now',
  doubted && String(doubted.was) === 'v3' && String(doubted.now) === 'v4', JSON.stringify(doubted));

const stands = run(base, { version: 'v3', at: 2000 }, 2);
check('an unchanged register, read since, lets it STAND', stands && stands.verdict === 'stands', JSON.stringify(stands));
/* BUILD 465. A STAND MUST NAME THE REVISION IT MATCHED. Found 4 Dec 2026 in the live trace: the money declaration
   recorded register v3 and MEANING correctly stood it, but the know.meaning line printed "was \u2014 now \u2014"
   because only the doubted branch filled was/now. So the one line Boss reads to judge the ladder looked like a
   comparison that never happened, while a real revision had in fact been matched. */
check('a stand names the revision it matched, so the trace cannot read as no comparison at all',
  stands && String(stands.was) === 'v3' && String(stands.now) === 'v3', JSON.stringify(stands));

const unknown = run(base, null, 2);
check('an earlier turn with nothing asked since is UNKNOWN, not silently standing',
  unknown && unknown.verdict === 'unknown', JSON.stringify(unknown));

const staleRead = run(base, { version: 'v4', at: 500 }, 2);
check('a read that happened BEFORE the declaration cannot doubt it',
  staleRead && staleRead.verdict === 'unknown', JSON.stringify(staleRead));

const sameTurn = run(base, null, 1);
check('declared this turn and not re-read, it stands on its own read',
  sameTurn && sameTurn.verdict === 'stands', JSON.stringify(sameTurn));
check('a stand from this turn\'s own read names that read as both sides',
  sameTurn && String(sameTurn.was) === 'v3' && String(sameTurn.now) === 'v3', JSON.stringify(sameTurn));

const performed = run({ ...base, performed: true }, { version: 'v9', at: 3000 }, 3);
check('a performed declaration stands for nothing', performed && performed.verdict === 'performed', JSON.stringify(performed));

/* ---- 5. THE REMARK NOTE TELLS THE TRUTH FOR EACH VERDICT --------------------- */
/* BUILD 493 moved the remark's text out of talkTurn into remarkNoteText, because the note is now sent from two
   places: early, before the route is known, and when the route says this is a remark. The assertions below are
   about the NOTE, not about which function holds it, so they read both - and one of them checks that talkTurn
   really does use it, or the note could be perfect and never sent. */
const talkBody = ((src.match(/function remarkNoteText\(said\) \{[\s\S]*?\n\}/) || [''])[0]
  + (src.match(/function talkTurn\(heard\) \{[\s\S]*?\n\}/) || [''])[0]);
check('the talk turn still carries the standing declaration', /standingDeclaration/.test(talkBody), talkBody.slice(0, 120));
const noteText = (talkBody.match(/'((?:[^'\\]|\\.)*)'/g) || []).join('').replace(/'/g, '').replace(/\s+/g, ' ');
check('it still says nothing is running', /nothing is running/i.test(noteText), noteText.slice(0, 400));
check('it still forbids promising results', /never promise|promise results/i.test(noteText), noteText.slice(0, 400));
check('it speaks the doubt when the register has moved', /ground has changed|register has moved|may no longer be possible/i.test(noteText), noteText.slice(0, 400));
check('it speaks the unknown when nothing has been rechecked', /not been rechecked|whether it still holds is not known|not known whether/i.test(noteText), noteText.slice(0, 400));

/* ---- 6. THE VERDICT IS PRINTED, SO IT CAN BE READ IN THE TRACE --------------- */
check('the verdict is logged', /logLine\('know\.meaning'/.test(src));

/* THE NOTE MUST REACH THE MOUTH, IN WHICHEVER SHAPE THIS BUILD WRITES IT. 493 moved the text into remarkNoteText and
   494 rolled that back, so an assertion pinned to one shape fails on the next refactor while the behaviour is intact.
   Both shapes are accepted and neither is guessed at. */
const sendsTheNote = /doorNote\('He said, in his own words: '/.test(src)
  || /doorNote\(remarkNoteText\(said\)/.test(src);
check('and talkTurn actually sends the note', sendsTheNote,
  'the remark note must be sent by talkTurn, whether built inline or in a helper');
console.log('\n' + (fail === 0 ? 'ALL PASSED' : fail + ' FAILED') + '  (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
