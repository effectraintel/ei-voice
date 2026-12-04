#!/usr/bin/env node
/* BUILD 463. EVERY ASK THE DOOR CANNOT ACT ON LEAVES A RECORD A ROADMAP CAN BE BUILT FROM.
   Boss, 4 Dec 2026 14:19: "As long as every promise that we cannot act on are traceable, as this will become the
   roadmap of EI once we have real users..."

   WHAT WAS WRONG WITH THE TRACE ALONE. An unmet ask left three lines: turn.begin with his words, know.believing
   with the absence and the revision, act.unwarranted with the reason. All three were real, none was joined. Reading
   them in sequence was a human job, nothing counted a repeat, and nothing could close the record the day the act
   was built. That is a trace, not a roadmap.

   TWO KINDS OF UNMET ASK, AND THEY MUST NOT SHARE A BUCKET. no_act: the register has no row for it, which is a
   capability gap and says what to build. unlocked: the row exists but a required input was not carried in his
   words, which is a READING gap and says the reader missed a parameter. Merged, the roadmap would tell him to
   build acts he already has.

   CLOSURE IS DERIVED, NEVER STORED. There is no "closed" field, because a stored currency verdict is the second
   stale register the doctrine already refused. The day the act exists, the same log grouped by intent and joined
   against the register's rows shows it closed by itself.
*/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(HERE, 'live.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '\n         ' + String(detail).replace(/\s+/g, ' ').slice(0, 320) : '')); }
}

const fnSrc = (src.match(/function unmetRecord\([\s\S]*?\n\}/) || [''])[0];
check('the record is built by its own function', fnSrc.length > 100, fnSrc.slice(0, 150));

function unmet(m, act, warrant, heard, turnId, over) {
  if (!fnSrc) return { kind: null };
  const build = new Function(fnSrc + '\nreturn unmetRecord;');
  return build()(m, act, warrant, heard, turnId, over);
}

/* ---- no_act: the register has nothing, so the roadmap says what to build ----- */
const absence = {
  believing: { basis: 'GROUNDED', reads: [{ ground: 'capability.register', target: 'register:rows',
    kind: 'ABSENCE', version_seen: 'register v3' }],
    claim: 'no act in the register answers this: nothing in the register matches a weather forecast' },
  intent: null,
};
const noAct = unmet(absence, {}, { warranted: false, why: 'the register answered that no act exists' },
  'what is the weather in Ballito tomorrow', 't9');
check('an ask with no act is recorded as no_act', noAct.kind === 'no_act', JSON.stringify(noAct));
check('it keeps the words he actually used', noAct.ask === 'what is the weather in Ballito tomorrow', noAct.ask);
check('it keeps the register\'s own reason, not a rewritten one',
  noAct.why === 'nothing in the register matches a weather forecast', noAct.why);
check('it carries the revision it was refused at', noAct.revision === 'register v3', noAct.revision);
check('it carries the turn, so it joins the rest of that turn', noAct.turn === 't9', noAct.turn);

/* ---- unlocked: the act exists, the words did not carry an input -------------- */
const point = {
  believing: { basis: 'GROUNDED', reads: [{ ground: 'capability.register', target: 'position.cash.now',
    kind: 'POINT', version_seen: 'register v3' }], claim: 'the door can do position.cash.now' },
  intent: 'position.cash.now',
};
const unlocked = unmet(point, { action: '', inputs: { window_days: null }, locked: false,
  why_not: 'the act needs window_days and the words did not carry it' }, { warranted: false }, 'how is cash', 't10');
check('an act missing an input is recorded as unlocked, not as no_act', unlocked.kind === 'unlocked', JSON.stringify(unlocked));
check('and it names the input the words did not carry', /window_days/.test(unlocked.why), unlocked.why);
check('and it keeps the intent, which no_act cannot have', unlocked.intent === 'position.cash.now', unlocked.intent);

/* ---- closure is derived, so no verdict is ever written ---------------------- */
check('the record stores no closed flag', !('closed' in noAct) && !('closed' in unlocked), JSON.stringify(Object.keys(noAct)));
check('and no currency verdict either', !('stands' in noAct) && !('doubted' in noAct));

/* ---- it is written only where the door actually said it could not ----------- */
const site = src.slice(src.indexOf('const warrant = warrantsAct'), src.indexOf('const line = decl || pointer;'));
check('the record sits inside the branch where nothing stands', /act\.unwarranted/.test(site));
check('the record is logged as ask.unmet', /logLine\('ask\.unmet'/.test(site));
check('it is logged with its fields, so the log can be grouped without parsing prose',
  /kind:\s*unmet\.kind/.test(site) && /ask:\s*unmet\.ask/.test(site) && /revision:\s*unmet\.revision/.test(site), site.slice(0, 300));
check('a warranted act writes no unmet record', (site.match(/ask\.unmet/g) || []).length === 1);


/* ---- BUILD 464: the recital is where a real unmet ask actually leaves -------------- */
/* The two asks Boss actually made on 4 Dec 2026, in his own words, against the believing the reader formed. */
const spaceshipBelief = {
  believing: { basis: 'GROUNDED', reads: [{ ground: 'capability.register', target: 'register:rows',
    kind: 'ABSENCE', version_seen: 'register v3' }],
    claim: 'no act in the register answers this: The user is asking for a physical object (a spaceship)' },
  intent: null,
};
const spaceship = unmet(spaceshipBelief, null, { warranted: false, why: '' },
  'Can you build me a spaceship to fly to the moon and I need to be there by next week, Friday', 't4',
  { kind: 'no_act', intent: 'building a spaceship to fly to the moon' });
check('the recital records the spaceship ask as no_act', spaceship.kind === 'no_act', JSON.stringify(spaceship));
check('and names what the reader took it to be, not just that it failed',
  spaceship.intent === 'building a spaceship to fly to the moon', spaceship.intent);
check('and keeps the reader\'s own reason', /physical object/i.test(spaceship.why), spaceship.why);
check('and his whole sentence, so the roadmap reads like demand and not like labels',
  /spaceship to fly to the moon/.test(spaceship.ask), spaceship.ask);

const weather = unmet({ believing: { basis: 'GROUNDED', reads: [{ ground: 'capability.register',
    target: 'register:rows', kind: 'ABSENCE', version_seen: 'register v3' }],
    claim: 'no act in the register answers this: The user is asking for weather information' } },
  null, { warranted: false, why: '' }, 'Um, can you tell me what the local weather is here in ballito?', 't2',
  { kind: 'no_act', intent: 'the weather in ballito' });
check('the weather ask is recorded the same way', weather.kind === 'no_act' && weather.intent === 'the weather in ballito',
  JSON.stringify(weather));
check('and neither override leaks into a call that gave none', noAct.intent === null && noAct.kind === 'no_act');

/* ---- only unmapped acts, or the roadmap fills with capabilities we hold ------------ */
const reciteStart = src.indexOf("const said = reciteActs(realActs);");
const recite = src.slice(reciteStart, reciteStart + 2600);
check('the recital writes the roadmap row', /ask\.unmet/.test(recite));
check('it records only unmapped acts', /!== 'unmapped'\) continue/.test(recite), recite.slice(0, 260));
check('it writes one row per unmapped act in the breath', /for \(const x of realActs\)/.test(recite));
check('and it names the kind as no_act', /kind: 'no_act'/.test(recite));

console.log('\n' + (fail === 0 ? 'ALL PASSED' : fail + ' FAILED') + '  (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
