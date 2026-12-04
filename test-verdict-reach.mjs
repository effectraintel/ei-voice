#!/usr/bin/env node
/* BUILD 461. CONFIRMING WHICH VERDICTS CAN ACTUALLY FIRE.
   Boss, 4 Dec 2026 13:50: "Seems solid you can confirm." He means confirm it from the code, not assert it.

   So this runs doubtDeclaration() FOR REAL, as the page runs it, with the three things it reads stubbed, and asks
   of each verdict: does the code produce it, and does anything in the running door ever supply the input it needs?

   THE CORRECTION THIS FILE EXISTS TO RECORD. I first told him doubted could not fire because a redeploy wipes the
   declaration. That was wrong in its premise: the register is not in the page. REG and its version live in the
   moneyAsk backend function, and live.html contains no register at all. So redeploying moneyAsk moves the revision
   WITHOUT changing BUILD, the page does not reload, the declaration survives, and doubted DOES fire. It is rare,
   not impossible. performed is the one that truly cannot fire: nothing ever writes it true.
*/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(HERE, 'live.html'), 'utf8');
const fnSrc = (src.match(/function doubtDeclaration\(\)\s*\{[\s\S]*?\n\}/) || [''])[0];

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '\n         ' + String(detail).replace(/\s+/g, ' ').slice(0, 300) : '')); }
}

/* run the real function with the real free variables supplied */
function run(decl, lastRead, turnId) {
  const f = new Function('standingDeclaration', 'lastGroundRead', 'TURN',
    fnSrc + '\nreturn doubtDeclaration();');
  return f(decl, lastRead, { id: turnId });
}

const NOW = 5000;
const decl = (over) => ({ action: 'position.cash.now', as_at: NOW, at: NOW, version_seen: 'register v3',
  ground: 'capability.register', turn: 't1', performed: false, ...over });

check('the verdict function was found', fnSrc.length > 200, fnSrc.slice(0, 120));

/* ---- each verdict is real code, proved by execution --------------------------- */
check('no declaration gives nothing to say', run(null, null, 't1') === null);
check('a performed declaration reports performed',
  (run(decl({ performed: true }), null, 't1') || {}).verdict === 'performed');
check('declared this turn, from this turn\'s read, stands',
  (run(decl(), null, 't1') || {}).verdict === 'stands');
check('an earlier turn with nothing asked since is unknown',
  (run(decl(), null, 't2') || {}).verdict === 'unknown');
check('read again, same revision, stands',
  (run(decl(), { version: 'register v3', at: NOW + 10 }, 't2') || {}).verdict === 'stands');
check('read again, revision moved, is doubted',
  (run(decl(), { version: 'register v4', at: NOW + 10 }, 't2') || {}).verdict === 'doubted');

/* ---- the guard: a read before the declaration cannot doubt it ----------------- */
check('a read from BEFORE the declaration cannot doubt it',
  (run(decl(), { version: 'register v4', at: NOW - 10 }, 't2') || {}).verdict === 'unknown');

/* ---- who can supply a differing revision? ------------------------------------ */
/* both sides of the comparison come from the same field of the same backend response */
const writes = [...src.matchAll(/lastGroundRead\s*=\s*\{[^}]*\}/g)].map(m => m[0]);
check('one place writes what the ground last reported', writes.length === 1, JSON.stringify(writes));
check('and it takes the revision from the read\'s own version_seen',
  writes.length === 1 && /version:\s*seenRev/.test(writes[0]) && /seenRev\s*=\s*rd\.version_seen/.test(src),
  writes[0]);
check('the declaration records the same field', /version_seen:\s*declRead\.version_seen/.test(src));

/* the page does not hold the register, so its revision cannot move with a page build */
check('the page contains no register of its own', !/"version":\s*3/.test(src));

/* ---- and the rung that truly cannot fire ------------------------------------- */
const perfWrites = [...src.matchAll(/performed\s*[:=]\s*(true|false)/g)].map(m => m[1]);
check('performed is only ever written false, so performed cannot fire',
  perfWrites.length > 0 && perfWrites.every(v => v === 'false'), JSON.stringify(perfWrites));

console.log('\n' + (fail === 0 ? 'ALL PASSED' : fail + ' FAILED') + '  (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
