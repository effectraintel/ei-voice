import fs from 'fs';
const src = fs.readFileSync('live.html', 'utf8');
const start = src.indexOf('const SPOKEN_UNITS');
const end = src.indexOf('async function sayWithVoice');
const block = src.slice(start, end);
const M = new Function(block + '; return { spokenForm, inWords, yearWords, ordinalWord };')();
const { spokenForm } = M;
let A = 0, fail = 0;
const is = (name, got, want) => {
  A++;
  if (got === want) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name + '\n   got: ' + JSON.stringify(got) + '\n  want: ' + JSON.stringify(want)); }
};
const has = (name, hay, needle) => { A++; if (hay.includes(needle)) console.log('ok   ' + name); else { fail++; console.log('FAIL ' + name + ' :: ' + JSON.stringify(hay)); } };
const match = (hay, needle) => needle instanceof RegExp ? needle.test(hay) : hay.includes(needle);
const hasNot = (name, hay, needle) => { A++; if (!match(hay, needle)) console.log('ok   ' + name); else { fail++; console.log('FAIL ' + name + ' :: ' + JSON.stringify(hay)); } };

// --- the exact line Boss heard on 5 Dec ---
const CASH = "You have R73,163.25 you can reach, across 5 of your 12 accounts. That is the cut of 05 Dec 2026 at 10:24, and it leaves R11,616.09 owing on the card.";
const c = spokenForm(CASH);
has('the cash figure becomes rand and cents', c, 'seventy-three thousand one hundred and sixty-three rand and twenty-five cents');
has('the card figure too', c, 'eleven thousand six hundred and sixteen rand and nine cents');
has('the date becomes a date', c, 'the fifth of December twenty twenty-six');
has('the clock becomes a time', c, 'ten twenty-four');
has('the counts become words', c, 'across five of your twelve accounts');
hasNot('no digits are left to rush', c, /[0-9]/);
console.log('\n   ' + c + '\n');

// --- the other shapes that actually occur ---
const MONTH = "This month so far (1 Dec 2026 to 5 Dec 2026). Out: R25,996.49 across 42 payments. The biggest single payment was R6,198.00 on 1 Dec 2026 (Discovery). 7 of these are still pending at the bank.";
const m = spokenForm(MONTH);
has('month line: the first of the month', m, 'the first of December twenty twenty-six');
has('month line: a whole rand amount drops its cents', m, 'six thousand one hundred and ninety-eight rand');
has('month line: forty-two payments', m, 'forty-two payments');
has('month line: seven pending', m, 'seven of these are still pending');
hasNot('month line: no digits left', m, /[0-9]/);

const WEEK = "The last 7 days (29 Nov 2026 to 5 Dec 2026). Out: R33,588.16 across 39 payments.";
const w = spokenForm(WEEK);
has('week line: the twenty-ninth', w, 'the twenty-ninth of November twenty twenty-six');
has('week line: thirty-nine', w, 'thirty-nine payments');
hasNot('week line: no digits left', w, /[0-9]/);

// --- what must NOT be touched ---
is('an account number is left alone', spokenForm('account 9992'), 'account 9992');
is('a four digit identifier is left alone', spokenForm('device 2510102181'), 'device 2510102181');
is('a dashed account stays as written', spokenForm('business 03-252-728-4'), 'business 03-252-728-4');
is('a code with letters stays', spokenForm('code pcm_24000'), 'code pcm_24000');
is('a percentage is spoken', spokenForm('13.86%'), 'thirteen point eight six percent');
is('a bare decimal outside money stays', spokenForm('ratio 1.5'), 'ratio 1.5');
is('plain prose is untouched', spokenForm('Good morning, Boss.'), 'Good morning, Boss.');
is('an empty line is untouched', spokenForm(''), '');
is('nothing is invented', spokenForm('Nothing is being done yet.'), 'Nothing is being done yet.');

// --- the small pieces, run directly ---
is('inWords 0', M.inWords(0), 'zero');
is('inWords 12', M.inWords(12), 'twelve');
is('inWords 21', M.inWords(21), 'twenty-one');
is('inWords 100', M.inWords(100), 'one hundred');
is('inWords 746', M.inWords(746), 'seven hundred and forty-six');
is('inWords 73000', M.inWords(73000), 'seventy-three thousand');
is('yearWords 2026', M.yearWords('2026'), 'twenty twenty-six');
is('yearWords 2000', M.yearWords('2000'), 'twenty hundred');
is('ordinal 1', M.ordinalWord(1), 'first');
is('ordinal 29', M.ordinalWord(29), 'twenty-ninth');

// --- the ceiling: a line whose spoken form is too long keeps its digits ---
is('the ceiling is declared', /const TTS_MAX_SPOKEN = 580;/.test(src), true);
is('the fallback is in the voice path', /if \(spoken\.length > TTS_MAX_SPOKEN\)/.test(src), true);
is('the voice is sent the spoken form', /body: JSON\.stringify\(\{ text: say, voice: TTS_VOICE/.test(src), true);
is('the screen still gets the original', /appendLive\('engine', line\)/.test(src), true);

console.log(`\n${A - fail}/${A} green`);
process.exit(fail ? 1 : 0);
