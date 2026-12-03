/* test-money-shelf.mjs  ·  the failing test, written before the fix, 3 Dec 2026
 *
 * BOSS'S RULING, 3 Dec 2026 07:55, verbatim: "shelf is the whole answer and the voice simply states it
 * is on your shelf". Three problems it closes, in his words: the length (a 60-word sentence took 24 to 29
 * seconds against an 8-second patience), the claim (a mouth claiming a write that never happened), and
 * privacy (anyone overhearing hears his balance).
 *
 * WHAT THIS ASSERTS. None of it is a matter of taste:
 *   1. a claimed lake answer writes a fact card BEFORE the mouth is told to speak
 *   2. the spoken line carries NO figure, so nothing about his money is said aloud
 *   3. the spoken line points at the shelf
 *   4. the card carries the whole answer, so the shelf really is the whole answer
 *   5. a write that fails is never spoken as a success
 *
 * Run: node test-money-shelf.mjs
 */
import { readFileSync } from 'node:fs';

const src = readFileSync('live.html', 'utf8');
let fails = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ok   ' + name);
  else { fails++; console.log('  FAIL ' + name + (detail ? '   ' + detail : '')); }
};

console.log('THE SHELF IS THE ANSWER · what the door is allowed to say\n');

check('a money card builder exists', /function moneyCard\(/.test(src));
check('a card writer that waits exists', /async function keepMoneyCard\(/.test(src));

// the claim branch, as it is written today
const claimAt = src.indexOf('const claims = !!(m && (lakeAsks || lakeResolved));');
check('the claim branch is found', claimAt > 0);
const branch = claimAt > 0 ? src.slice(claimAt, claimAt + 2200) : '';

check('the claim branch writes a card', /keepMoneyCard\(/.test(branch));
check('the write is awaited, so the claim is true by construction', /await\s+keepMoneyCard\(/.test(branch));
check('the card is written before the mouth is told to speak',
  /keepMoneyCard\(/.test(branch) && branch.indexOf('keepMoneyCard(') < branch.indexOf('doorNote('),
  'card write must come first');
check('the full lake sentence no longer goes to the mouth', !/doorNote\('Say exactly this[^']*' \+ line/.test(branch));

// the spoken pointer
const pointer = (branch.match(/It is on your shelf[^'"`]*/) || [])[0] || '';
check('the spoken line points at the shelf', /on your shelf/i.test(pointer), pointer || 'no pointer found');
check('the spoken line carries no figure', !/R\s?\d/.test(pointer), pointer);
check('a failed write is not spoken as a success', /could not put it on your shelf/i.test(branch));

// the card itself
const cardAt = src.indexOf('function moneyCard(');
// the window is the whole function, not a fixed number of characters: build 433 added the breakdown
// comment and pushed ask:, facts and as_of past a 1400-char slice, which is a test that had quietly
// become a test of how long the comments are.
const cardEnd = cardAt > 0 ? src.indexOf('\n}\n', src.indexOf('return {', cardAt)) : -1;
const card = cardAt > 0 ? src.slice(cardAt, cardEnd > 0 ? cardEnd + 2 : cardAt + 3200) : '';
check('the card carries his question', /ask:/.test(card));
check('the card carries the answer', /facts/.test(card));
check('the card carries the cut', /as_of:/.test(card));
check('the card is kept by its question, so asking again updates one card', /factCode\(/.test(card));

/* THE BEHAVIOURAL HALF, because a source assertion cannot see a figure cut in half.
   The first version of this build split the sentence on [.!?] and turned "R217,766.25" into two facts,
   so the card's face read "You have R217,766". That is a wrong number on his shelf, which is worse than
   a slow sentence. So the builder is run for real, against the sentence the lake actually returned. */
const fnAt = src.indexOf('function moneyCard(');
const fnSrc = fnAt > 0 ? src.slice(fnAt, src.indexOf('\n}', src.indexOf('return {', fnAt)) + 2) : '';
let moneyCard = null;
try {
  const clockNow = () => '07:56';
  const factCode = (a) => 'fct-test';
  moneyCard = new Function('clockNow', 'factCode', fnSrc + '\nreturn moneyCard;')(clockNow, factCode);
} catch (e) { console.log('  FAIL the builder could not be run   ' + e.message); fails++; }

const said = 'You have R217,766.25 you can reach, across 8 of your 12 accounts. That is the cut of '
  + '02 Dec 2026 16:20 UTC. A further R6,110,000.00 is in fixed deposits and not spendable, and '
  + 'R7,566.60 is owing on the card.';
if (moneyCard) {
  const c = moneyCard('how much do I have now', { said, intent: 'position.cash.now', tap: 'tap_have_now',
    verdict: 'answerable', figure: { spendable_cash: '217766.25', fixed_deposits: '6110000', credit_owing: '7566.6', spendable_accounts: '8', accounts_seen: '12', currencies: 'ZAR', currency_count: '1', as_at: '1796228400' } });
  check('the builder returns a fact card', !!c && c.kind === 'fact');
  check('the face is the whole first sentence, with the figure intact',
    !!c && c.title === 'You have R217,766.25 you can reach, across 8 of your 12 accounts', c && c.title);
  check('no fact starts in the middle of a number',
    !!c && !(c.detail.facts || []).some((f) => /^\d/.test(String(f))), c && JSON.stringify(c.detail.facts).slice(0, 80));
  check('the card carries the whole answer', !!c && (c.detail.facts || []).join(' ').includes('R7,566.60'));
  check('the card names the tap that produced it', !!c && /tap_have_now/.test(c.detail.engine));

  /* BUILD 433. Boss, 3 Dec 2026, 08:28: "when is open the shelf item it opens similar like the songs ons the
     shelf in a new ciew with the complete data breakdown." The sentence is the answer; the breakdown is the
     record behind it, so it must carry the lake's own columns and the currency the record holds. */
  const bd = (c && c.detail && c.detail.breakdown) || [];
  check('the card carries a breakdown', Array.isArray(bd) && bd.length > 0, String(bd.length));
  const keys = bd.map((x) => String(x.k));
  check('the breakdown keeps the lake own column names', keys.includes('spendable_cash'), keys.join(','));
  check('the breakdown carries the currency the record holds', keys.includes('currencies'), keys.join(','));
  check('the breakdown carries the cut', keys.includes('as_at'), keys.join(','));
  check('every breakdown row has a value', bd.every((x) => x.v !== undefined && x.v !== null && String(x.v) !== ''));
}

/* the view must actually draw the breakdown, not merely receive it */
check('the card view renders a breakdown', /d\.breakdown/.test(src) && /the breakdown/i.test(src));
check('the cut is rendered as a date, not an epoch number', /whenCut\(/.test(src) && /one\.k === 'as_at'/.test(src));

console.log('\n' + (fails ? fails + ' FAILED' : 'ALL PASSED'));
process.exit(fails ? 1 : 0);
