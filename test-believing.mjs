/* BUILD 459. THE FIRST BELIEVING.
   The doctrine settled the shape: a believing is a claim about the world, held at a moment, carrying the read set
   it was built from, so that a later stage can ask the ground whether it still holds. This suite asserts the shape
   exists in the reader and reaches the trace, and that no expiry, no TTL and no confidence score can appear in it,
   because those are the three things all four models ruled out.

   Read from the source, not from a running system: the reader is a deployed backend function and the door is a
   published page, so the source is the contract both of them are built from. */

import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const READER = path.join(HERE, '..', 'functions', 'moneyAsk.ts');
const DOOR = path.join(HERE, 'live.html');

const reader = fs.readFileSync(READER, 'utf8');
const door = fs.readFileSync(DOOR, 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '\n         ' + String(detail).slice(0, 260) : '')); }
}

/* ---- the helper itself ---------------------------------------------------- */
const helperAt = reader.indexOf('function believing(');
check('the reader has a believing builder', helperAt >= 0);

let helper = '';
if (helperAt >= 0) {
  let depth = 0, started = false;
  for (let i = helperAt; i < reader.length; i++) {
    const c = reader[i];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) { helper = reader.slice(helperAt, i + 1); break; } }
  }
}

check('a believing carries a claim', /claim/.test(helper), helper);
check('a believing carries a read set', /reads/.test(helper), helper);
check('a believing carries the moment it was held', /as_at/.test(helper), helper);
check('a believing carries where it came from', /basis/.test(helper), helper);

/* The read record, in Claude's shape: which ground, what was read, and the version seen. */
check('a read names its ground', /ground/.test(helper), helper);
check('a read says what kind of read it was', /kind/.test(helper), helper);
check('a read names the version it saw', /version_seen/.test(helper), helper);

/* THE REVISION IS NEVER A LITERAL. It comes from the register, so a build that adds a row changes it and a
   hardcoded string can never drift from the thing it describes. */
check('the revision comes from the register, never a literal',
  /version_seen:\s*[^,\n]*REG\.version/.test(helper) || /"register v"\s*\+\s*REG\.version/.test(helper), helper);

/* THE THREE THINGS RULED OUT BY ALL FOUR MODELS. */
check('a believing carries no expiry', !/expires|expiry|expire_at|ttl|maxAge/i.test(helper), helper);
check('a believing carries no confidence score', !/confidence|score/i.test(helper), helper);

/* ---- the three places a believing is formed ------------------------------- */

/* 1. A CAPABILITY ANSWER is a read of the whole register, so its read is a range, not a point. */
const capAt = reader.indexOf('reading.intent === "capability.list"');
const capBlock = capAt >= 0 ? reader.slice(capAt, capAt + 2000) : '';
check('a capability answer forms a believing', /believing\(/.test(capBlock), capBlock.slice(0, 200));
check('and its read covers the register as a range', /RANGE/.test(capBlock), capBlock.slice(0, 200));

/* 2. A REFUSAL IS A CLAIM ABOUT ABSENCE, and this is the phantom. "The door cannot do X" depends on X not being in
   the register, so the read must be recorded as an ABSENCE over the register, never as a point read on a row that
   does not exist and can never match. */
/* The absence believing sits inside the unmapped branch, which is the only place the door speaks a claim. So the
   window runs to that branch rather than a fixed length, because a long comment must not break the check. */
const noneAt = reader.indexOf('reading.outcome === "none"');
const noneEnd = reader.indexOf('if (reading.outcome === "ask")', noneAt);
const noneBlock = (noneAt >= 0 && noneEnd > noneAt) ? reader.slice(noneAt, noneEnd) : '';
check('a refusal forms a believing', /believing\(/.test(noneBlock), noneBlock.slice(0, 200));
check('and its read is recorded as an absence, not a point', /ABSENCE/.test(noneBlock), noneBlock.slice(0, 200));

/* 3. A RESOLVED ACT is a read of one row, so its read is a point. */
/* The resolved act's believing belongs where the row is READ, which is after declareAct in answer(), not in
   perceive(). perceive reads the register to work out what he asked, and that is a claim about the utterance. */
const resolvedAt = reader.indexOf('declareAct(row, base);');
const resolvedBlock = resolvedAt >= 0 ? reader.slice(resolvedAt, resolvedAt + 900) : '';
check('a resolved act forms a believing', /believing\(/.test(resolvedBlock), resolvedBlock.slice(0, 200));

/* ---- the believing reaches the trace ------------------------------------- */
check('the door logs the believing', /know\.believing/.test(door));

const logAt = door.indexOf("logLine('know.believing'");
const logBlock = logAt >= 0 ? door.slice(logAt, logAt + 700) : '';
check('the log names the claim', /claim/.test(logBlock), logBlock.slice(0, 220));
check('the log names the ground', /ground/.test(logBlock), logBlock.slice(0, 220));
check('the log names the revision', /version_seen|revision/.test(logBlock), logBlock.slice(0, 220));
check('the log names the moment', /as_at/.test(logBlock), logBlock.slice(0, 220));
check('the log carries no expiry', !/expires|expiry|ttl/i.test(logBlock), logBlock.slice(0, 220));

/* ---- and the door does not invent its own believing ---------------------- */
/* The ground is read inside the reader, so the read set is recorded there. A door that built its own believing
   from a claim it made up would be the hidden-premise fault in a new coat. */
check('the door reads the believing, it does not construct one',
  !/function believing\(/.test(door));

console.log('\n' + (fail === 0 ? 'ALL PASSED' : fail + ' FAILED') + '  (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
