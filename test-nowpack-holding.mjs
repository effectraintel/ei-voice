/* test-nowpack-holding.mjs  ·  build 468 (backend), 4 Dec 2026
 *
 * BOSS'S OWN RUN, 4 Dec 2026 17:02, verbatim from the door's screen:
 *   YOU    "Okay. So, um, do you know that Aletta van Zyl is my mother and that we are going to New Bethesda for holiday?"
 *   ENGINE "Boss, the door can't see your family or your plans, so I can't confirm either of those things.
 *           I only hold this session and the current time."
 * Three turns running, the same denial, about words that were in front of it in the same turn.
 *
 * THE CAUSE WAS NOT THE MODEL. It was two lines in the facts pack, which told the mouth to say exactly that.
 * This test pins the fix and, just as importantly, pins what the fix must NOT break: the earlier-openings
 * limit, the location limit, the frozen-clock rule and the personal-zone ruling all still stand.
 *
 * Run: node test-nowpack-holding.mjs
 */
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/doorNowPack.ts', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, w) => { if (c) { pass++; console.log('  ok   ' + w); } else { fail++; console.log('  FAIL ' + w); } };
const has = (t) => src.indexOf(t) > -1;

console.log('\n1. the two sentences that caused it are gone');
ok(!has('That is everything you hold: this session and the clock'),
  'the pack no longer says the session holds nothing but the clock');
ok(!has('say you hold only this session and ask him to repeat what matters'),
  'it no longer tells the mouth to say it holds only this session');
/* Only what the pack actually SENDS counts. A comment may quote the old line to explain it; the mouth never
   reads a comment, so a test that judged the file as one string would fail on its own explanation. */
const pushed = (src.match(/lines\.push\((['"`])(?:\\.|(?!\1)[\s\S])*?\1\)/g) || []).join('\n');
const sees = (pushed.match(/cannot see it/g) || []).length;
ok(sees === 1, 'the phrase "cannot see it" is sent exactly once (found ' + sees + ')');
ok(/Never answer something he has just told you by saying this door cannot see it/.test(pushed),
  'and that one time it is a prohibition, never an instruction');
ok(!has('If he asks about his own life beyond these facts'),
  'the trigger for that denial is gone with it');

console.log('\n2. checking and hearing are now different things');
ok(has('a limit on what you can CHECK, not on what you can HEAR'),
  'the pack names the distinction in those words');
ok(has('you have what he told you and you may say so'),
  'it says plainly that his own words are held');
ok(has('he told you, that you have it, and that you have no way to verify it'),
  'it gives the honest answer shape: told, held, unverified');
ok(has('Never answer something he has just told you by saying this door cannot see it'),
  'it forbids the exact sentence he heard, by name');

console.log('\n3. the real limits are NOT weakened by the fix');
ok(has('Nothing from an earlier opening survives'),
  'an earlier OPENING is still out of reach');
ok(has('only this opening is in front of you'),
  'the earlier-opening answer is still to ask him to repeat');
ok(has('What he says in THIS opening is not covered by that limit'),
  'and the limit is scoped to openings, not to the conversation');
ok(has('Where Edwin is, you cannot see'),
  'the location limit still stands');
ok(has('These facts are frozen as the door opened'),
  'the frozen-clock rule still stands');
ok(has("Nothing from his notes, reminders, people, money or vault"),
  'the personal-zone ruling of 5 Nov 2026 still stands: no notes, people, money, vault');

console.log('\n4. the pack still refuses what it always refused');
ok(has("verification_tier || '') !== 'door_key_biometric'"), 'an unenrolled session still gets nothing');
ok(has('that session has expired; one fingerprint opens a new one'), 'an expired session still gets nothing');
ok(has('personal_zone: \'not carried\''), 'the pack still declares the personal zone not carried');

console.log('\n' + (fail ? fail + ' FAILED' : 'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail ? 1 : 0);
