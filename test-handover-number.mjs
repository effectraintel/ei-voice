#!/usr/bin/env node
/* BUILD 461. THE HAND-OVER MUST NAME A BUILD NUMBER, NOT A TIMESTAMP.
   Boss, 4 Dec 2026 13:35: "running it now.. cannot open the door..."

   THE FAULT, and it was mine. Two conventions for ?v= met and disagreed. selfBust hands a stale page over by
   redirecting to "?v=" + the BUILD STAMP, and BUILD is a timestamp ("2026-12-04T13:31"). But versionGate and
   the update check read ?v= as a BUILD NUMBER with /[?&]v=(\d+)/. A timestamp begins with the year, so the
   regex read "2026", found no build 2026 in versions.json, and showVersionNotice replaced the door with "that
   build is not there". THE DOOR WAS FINE; THE ADDRESS WAS WRONG.

   WHY IT LAY DORMANT AND WHY IT FIRED TODAY. selfBust only acts when the running page's BUILD differs from the
   served one. BUILD sat stale at 2026-12-03T23:00 across 458 and 459, so the stamps matched and the hand-over
   never ran. Publishing 460 was the first time it changed in a day, so it ran, and the timestamp went into a
   number slot.

   THE FIX, TWO NARROW PARTS.
     1. selfBust reads BUILD_NO out of the same fetched text it already parses and hands over with the NUMBER.
     2. Every ?v= reader only accepts a pure number, so a timestamp-shaped ?v= is IGNORED rather than
        half-read. Belt and braces: either part alone stops this, and neither should be the only one.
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

/* ---- 1. THE HAND-OVER NAMES A NUMBER ----------------------------------------- */
const bust = (src.match(/\(function selfBust\(\) \{[\s\S]*?\n\}\)\(\);/) || [''])[0];
check('selfBust still exists', bust.length > 0, bust.slice(0, 120));
check('it reads the build number out of the page it fetched',
  /BUILD_NO\s*=\s*\(\\d\+\)/.test(bust) || /const\s+\w+\s*=\s*\(?t\.match\(\/const BUILD_NO/.test(bust), bust);
check('the redirect carries a number, not the stamp',
  /\?v='\s*\+\s*(nb|num|buildNo|n)\b/.test(bust), bust);

/* ---- 2. A TIMESTAMP IN ?v= IS IGNORED, NOT HALF-READ ------------------------- */
const fnSrc = (src.match(/function askedBuild\(\)\s*\{[\s\S]*?\n\}/) || [''])[0];
check('one home decides what ?v= means', fnSrc.length > 0, fnSrc.slice(0, 200));
function asked(search) {
  if (!fnSrc) return -1;
  const f = new Function('location', fnSrc + '\nreturn askedBuild();');
  return f({ search });
}
check('the stamp that shut the door is not read as a build', asked('?v=2026-12-04T13%3A31') === 0,
  'read as ' + asked('?v=2026-12-04T13%3A31'));
check('a plain ?v=460 is still read as 460', asked('?v=460') === 460, 'read as ' + asked('?v=460'));
check('a number with more after it still reads', asked('?v=461&x=1') === 461, 'read as ' + asked('?v=461&x=1'));
check('no ?v= at all reads as nothing asked', asked('') === 0, 'read as ' + asked(''));
check('both readers call the one home', (src.match(/askedBuild\(\)/g) || []).length >= 3,
  'calls: ' + (src.match(/askedBuild\(\)/g) || []).length);

/* ---- 3. THE DOOR IS NOT REPLACED BY A NOTICE FOR A BUILD NOBODY ASKED FOR ---- */
const vg = (src.match(/async function versionGate\(\) \{[\s\S]*?\n\}/) || [''])[0];
check('versionGate still returns early when nothing was asked', /if \(!want\) return false;/.test(vg), vg.slice(0, 200));
check('a page asked for by number is not gated', /want === BUILD_NO\) return false/.test(vg), vg);

console.log('\n' + (fail === 0 ? 'ALL PASSED' : fail + ' FAILED') + '  (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
