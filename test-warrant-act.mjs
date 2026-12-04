#!/usr/bin/env node
/* BUILD 462. MEANING ASKS WHETHER THE BELIEVING WARRANTS WHAT IS BEING DECLARED.
   Boss, 4 Dec 2026 14:13: "Fix the one gap, you spotted."

   THE GAP, STATED EXACTLY. MEANING tested the promise it already held and never tested the believing it had just
   formed. I first described that as "the believing may not warrant the act". Reading moneyAsk showed that is always
   true by construction (believing() is hardcoded GROUNDED and always carries the revision), so THAT test could
   never fire - and a guard that can never fire is the thing I criticised an hour ago.

   THE GAP IS REAL ONE LAYER OVER, AND IT FIRES ON THE COMMONEST ROUTE. moneyAsk's unmapped branch sets
   base.declaration to the refusal ("Boss, there is no action I can perform on that: ...") and NEVER sets base.act.
   live.html recorded any non-empty declaration as standingDeclaration with action: a.action || decl, so the whole
   refusal sentence became the name of a standing act. The believing for that turn says ABSENCE - "no act in the
   register answers this" - and the door then told the mouth that it had promised to perform the refusal. The door
   said it could not, and remembered that it would.

   SO MEANING NOW GATES THE RECORD, NOT THE SENTENCE. A refusal is still spoken exactly as before; it simply stops
   being remembered as a promise, because an ABSENCE believing warrants no act. What may stand is narrow: a
   believing that exists, is GROUNDED, read POINT, carries a revision, and an act that is locked.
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

const fnSrc = (src.match(/function warrantsAct\([\s\S]*?\n\}/) || [''])[0];
check('the warrant test exists as its own function', fnSrc.length > 100, fnSrc.slice(0, 150));

function warrants(believing, act) {
  if (!fnSrc) return { warranted: null };
  /* the function takes its arguments, so it is returned and then called, never called inside a scope that has no
     such names */
  const build = new Function(fnSrc + '\nreturn warrantsAct;');
  return build()(believing, act);
}

/* the shapes moneyAsk actually returns */
const POINT = (over = {}) => ({ basis: 'GROUNDED', as_at: 'x',
  reads: [{ ground: 'capability.register', target: 'position.cash.now', kind: 'POINT', version_seen: 'register v3' }], ...over });
const ABSENCE = () => ({ basis: 'GROUNDED', as_at: 'x',
  reads: [{ ground: 'capability.register', target: 'register:rows', kind: 'ABSENCE', version_seen: 'register v3' }] });
const RANGE = () => ({ basis: 'GROUNDED', as_at: 'x',
  reads: [{ ground: 'capability.register', target: 'register:rows', kind: 'RANGE', version_seen: 'register v3' }] });
const LOCKED = { action: 'read position.cash.now', locked: true, declared_in: 'register v3' };

/* ---- THE LIVE BUG: a refusal must never stand as a promise -------------------- */
const refusal = warrants(ABSENCE(), undefined);   // the unmapped payload: declaration present, act absent
check('an ABSENCE believing does not warrant an act', refusal.warranted === false, JSON.stringify(refusal));
check('and it says the register answered that no act exists',
  /no act/i.test(String(refusal.why || '')), refusal.why);

/* ---- what may stand --------------------------------------------------------- */
const good = warrants(POINT(), LOCKED);
check('a GROUNDED POINT read with a revision and a locked act warrants it', good.warranted === true, JSON.stringify(good));
check('and it names the revision it stood on', /register v3/.test(String(good.why || '')), good.why);

check('a RANGE read does not warrant one act', warrants(RANGE(), LOCKED).warranted === false);
check('no believing warrants nothing', warrants(null, LOCKED).warranted === false);
check('an act that is not locked does not stand', warrants(POINT(), { ...LOCKED, locked: false }).warranted === false);
check('a believing not read from the register does not stand',
  warrants(POINT({ basis: 'PARAMETRIC' }), LOCKED).warranted === false);
check('a believing with no revision cannot stand',
  warrants(POINT({ reads: [{ ground: 'capability.register', target: 'x', kind: 'POINT', version_seen: null }] }), LOCKED).warranted === false);

/* ---- the record is gated, the sentence is not -------------------------------- */
/* cut to its own end marker, never a fixed length: this exact brittleness broke test-meaning-doubt at build 462
   and broke this one at 463, because every build that adds a line to the declaration path shortens the window */
const siteStart = src.indexOf('const decl = String');
const siteEnd = src.indexOf('const line = decl || pointer;', siteStart);
const site = src.slice(siteStart, siteEnd > siteStart ? siteEnd : siteStart + 6000);
check('the record is only written when the believing warrants it',
  /if\s*\(\s*warrant\.warranted\s*\)/.test(site), site.slice(0, 260));
check('and the refusal still leaves by the same door, spoken',
  src.indexOf('const line = decl || pointer;') > siteStart
  && /doorNote\('Say exactly this[\s\S]{0,80}\+ line \+/.test(src));
check('an unwarranted declaration is logged rather than silently dropped',
  /act\.unwarranted/.test(site));
check('an earlier declaration is not cancelled by a refusal',
  /act\.standing\.kept/.test(site));

console.log('\n' + (fail === 0 ? 'ALL PASSED' : fail + ' FAILED') + '  (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
