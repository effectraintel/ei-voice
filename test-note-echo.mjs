/* test-note-echo.mjs · build 475, 4 Dec 2026

THE FAULT, live at 20:54:34. The door sent the mouth: 'Say exactly this, in one line, and nothing else: "Boss,
the door holds 2 acts today: read your cash position; read your card balance and its headroom..."'. The mouth
said that line, correctly. echoedNote() then compared the sentence against the whole note, found 80% of the
note's own words inside it, called it an echo, barged, and dropped the answer from the record.

A note that QUOTES the line cannot be echoed by saying it. This file proves the fault on the real text from the
trace and proves the guard still catches a mouth that says the wrapper instead of the line.
*/
import fs from 'fs';

const html = fs.readFileSync('live.html', 'utf8');
let pass = 0, fail = 0;
const ok = (c, w) => { if (c) { pass++; console.log('  ok   ' + w); } else { fail++; console.log('  FAIL ' + w); } };

const start = html.indexOf('function noteTarget');
const end = html.indexOf('function doorNote(');
ok(start > 0 && end > start, 'the note guard is present in live.html');
const src = html.slice(start, end);
const api = new Function('recentNotes', src + '\nreturn { echoedNote, noteTarget };')([]);

/* the real note and the real sentence, copied from the 20:54 trace */
const NOTE = 'Say exactly this, in one line, and nothing else: "Boss, the door holds 2 acts today: read your cash '
  + 'position; read your card balance and its headroom. Everything else is not mine to do."';
const SAID = 'Boss, the door holds 2 acts today: read your cash position; read your card balance and its headroom. '
  + 'Everything else is not mine to do.';

console.log('\n1. the note names its own target');
ok(api.noteTarget(NOTE).startsWith('Boss, the door holds 2 acts today'),
  'noteTarget lifts the quoted line out of the note');

console.log('\n2. THE FAULT: saying the line is not echoing the note');
const rows = [{ text: NOTE, at: Date.now() }];
const echoed = new Function('recentNotes', src + '\nreturn echoedNote;')(rows)(SAID);
ok(echoed === '', 'a correct delivery of the quoted line is not called an echo (got ' + JSON.stringify(String(echoed).slice(0, 40)) + ')');

console.log('\n3. the guard still catches a mouth that says the wrapper');
const wrapper = 'Say exactly this, in one line, and nothing else: Boss, the door holds 2 acts today';
const caught = new Function('recentNotes', src + '\nreturn echoedNote;')(rows)(wrapper);
ok(caught !== '', 'a mouth repeating the instruction itself is still caught');

console.log('\n4. an unquoted note is guarded exactly as before');
const plain = 'He asked what the door can do, so tell him the register holds two acts and nothing else is offered';
const plainRows = [{ text: plain, at: Date.now() }];
ok(new Function('recentNotes', src + '\nreturn echoedNote;')(plainRows)(plain) !== '',
  'a mouth repeating an unquoted note is still an echo');
ok(new Function('recentNotes', src + '\nreturn echoedNote;')(plainRows)('The weather in Ballito is mild and the sea is calm today') === '',
  'and an ordinary answer is left alone');

console.log('\n5. nothing short is judged at all');
ok(api.noteTarget('Just say yes') === '', 'a note with no quoted line has no target');
ok(new Function('recentNotes', src + '\nreturn echoedNote;')([{ text: 'Say yes', at: Date.now() }])('Say yes') === '',
  'a short note is not judged');

console.log('\n6. an old note expires');
ok(new Function('recentNotes', src + '\nreturn echoedNote;')([{ text: NOTE, at: Date.now() - 40000 }])(SAID) === '',
  'a note older than the window cannot convict the mouth');

console.log('\n' + (fail ? fail + ' FAILED' : 'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail ? 1 : 0);
