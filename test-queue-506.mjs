import fs from 'fs';
const src = fs.readFileSync('live.html', 'utf8');
// pull the REAL function out of the page, and the real queue condition
const fn = src.match(/function noteMustWait\(\) \{[\s\S]*?\n\}/)[0];
const queueLine = src.match(/if \(noteMustWait\(\) && !hiddenHold\) \{/);
let A = 0, fail = 0;
const ok = (name, cond) => { A++; if (!cond) { fail++; console.log('FAIL', name); } else console.log('ok  ', name); };

function build(state) {
  // the real body, run against the state a turn would have
  let speaking = state.speaking, turnInFlight = state.turnInFlight,
      awaitingFirstAudio = state.awaitingFirstAudio, sentenceInFlight = state.sentenceInFlight,
      notesSentThisTurn = state.notesSentThisTurn;
  return new Function('speaking','turnInFlight','awaitingFirstAudio','sentenceInFlight','notesSentThisTurn',
    fn + '; return noteMustWait();')(speaking, turnInFlight, awaitingFirstAudio, sentenceInFlight, notesSentThisTurn);
}

// THE EXACT STATE AT 12:24:37.813 — the money answer was held here
ok('the 12:24:37 deadlock no longer holds the note',
  build({ speaking:false, turnInFlight:true, awaitingFirstAudio:true, sentenceInFlight:false, notesSentThisTurn:0 }) === false);
// the mirror: 12:12:07 on 504, same state, held
ok('a turn that has had no note is never busy on its own account',
  build({ speaking:false, turnInFlight:true, awaitingFirstAudio:false, sentenceInFlight:false, notesSentThisTurn:0 }) === false);
// sound in the air still blocks, absolutely
ok('sound in the air still blocks a note',
  build({ speaking:true, turnInFlight:false, awaitingFirstAudio:false, sentenceInFlight:false, notesSentThisTurn:0 }) === true);
ok('sound in the air blocks even mid-turn',
  build({ speaking:true, turnInFlight:true, awaitingFirstAudio:true, sentenceInFlight:true, notesSentThisTurn:3 }) === true);
// once the turn has its note, the old rules apply again (the 493 guard)
ok('a turn that has had its note still waits',
  build({ speaking:false, turnInFlight:true, awaitingFirstAudio:false, sentenceInFlight:false, notesSentThisTurn:1 }) === true);
ok('a sentence in flight after the note still waits',
  build({ speaking:false, turnInFlight:false, awaitingFirstAudio:false, sentenceInFlight:true, notesSentThisTurn:1 }) === true);
// nothing busy at all
ok('an idle door is not busy',
  build({ speaking:false, turnInFlight:false, awaitingFirstAudio:false, sentenceInFlight:false, notesSentThisTurn:0 }) === false);
// the queue must actually ASK the rule
ok('doorNote queues on the shared rule, not a private copy', !!queueLine);
ok('no second inline copy of the old predicate survives in the queue',
  !/if \(\(turnInFlight \|\| speaking \|\| awaitingFirstAudio \|\| sentenceInFlight\) && !hiddenHold\)/.test(src));
ok('the 8s backstop is still there as a backstop',
  /if \(\(turnInFlight \|\| awaitingFirstAudio \|\| sentenceInFlight\) && held > 8000\)/.test(src));
console.log(`\n${A - fail}/${A} green`);
process.exit(fail ? 1 : 0);
