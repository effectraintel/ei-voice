/* test-whitelist-500.mjs · 5 Dec 2026
   Boss: "Only what is on www.edwinvanzyl.com - so we are starting a white list.. nothing get's through to the web
   except for things we white list... that includes any searches to the world"
   These assertions execute the REAL licenceAllows against the REAL licence.json, so what is tested is the fence the
   door runs, not a copy of it. */
import fs from 'fs';
let pass=0, fail=0;
const ok=(c,m,d)=>{ if(c){pass++;console.log('  ok   '+m);} else {fail++;console.log('  FAIL '+m+(d!==undefined?'  -> '+String(d).slice(0,220):''));} };
const h=fs.readFileSync('live.html','utf8');
const rec=JSON.parse(fs.readFileSync('licence.json','utf8'));
const from=h.indexOf("let LICENCE_RECORD = null;"), to=h.indexOf("const LICENCE_CLAUSE");
/* The block declares `let LICENCE_RECORD`, so the value is assigned AFTER it, never passed in under the same name -
   passing it in shadows the declaration and every test fails against null, which is what the first run did. */
const api=new Function('__rec','return (()=>{'+h.slice(from,to)+' LICENCE_RECORD = __rec; return { licenceAllows, licenceWords, licenceVocabulary, licenceDestinationAllows, licenceHostOf };})()')(rec);
const deny=(q)=>{ const saved=api; return false; };

console.log('\n1. the record is the site, and it says where it came from');
{
  ok(rec.source==='https://edwinvanzyl.com', 'the source is his site');
  ok(typeof rec.fetched_at==='string' && rec.fetched_at.length>=10, 'it carries when it was read');
  ok(typeof rec.text==='string' && rec.text.length>1500, 'it carries the site text the pack hands the mouth', rec.text.length);
  ok(rec.words.length>100, 'and the word set the fence tests against', rec.words.length);
  ok(rec.source_sha256 && rec.source_sha256.length===64, 'and a hash of the text it was taken from');
  for (const e of ['Edwin van Zyl','Static Atrium','Effectra Intelligence','Effectra Music','Effectra Solutions','Conor Solutions','Selftrack','Ballito']) {
    ok(rec.entities.includes(e), 'the site names ' + e);
  }
}

console.log('\n2. a search about what the site declares passes');
for (const q of ['Edwin van Zyl','Edwin van Zyl music','Static Atrium releases','Effectra Intelligence provenance',
                 'Ballito','Layer Zero Builder','Conor Solutions Adapt IT','edwinvanzyl.com','Spotify',
                 'technology entrepreneur','music creator','theology Hebrew Greek Akkadian']) {
  ok(api.licenceAllows(q), 'allowed: ' + q);
}

console.log('\n3. a search about anything the site does not carry is thrown away');
for (const q of ['the weather in Ballito','Darby O Gill and the Little People','who won the 2010 world cup',
                 'Edwin van Zyl net worth','Edwin van Zyl wife','Edwin van Zyl home address',
                 'artificial intelligence news','Bitcoin price today','Aletta van Zyl']) {
  ok(!api.licenceAllows(q), 'refused: ' + q);
}

console.log('\n4. his own name may not carry a foreign subject through');
{
  ok(!api.licenceAllows('Edwin van Zyl and the 1959 leprechaun film'),
     'a whitelisted name plus an unlisted subject is refused');
  ok(!api.licenceAllows('Edwin van Zyl weather'), 'and so is his name plus one unlisted word');
  ok(api.licenceAllows('Edwin van Zyl music'), 'while his name plus a listed word passes');
}

console.log('\n5. it fails closed');
{
  const none=new Function('__rec','return (()=>{'+h.slice(from,to)+' LICENCE_RECORD = __rec; return licenceAllows;})()')(null);
  ok(!none('Edwin van Zyl'), 'no record at all refuses even his own name');
  const empty=new Function('__rec','return (()=>{'+h.slice(from,to)+' LICENCE_RECORD = __rec; return licenceAllows;})()')({words:[]});
  ok(!empty('Edwin van Zyl'), 'an empty word set refuses too');
  ok(!api.licenceAllows(''), 'an empty query asks nothing and is refused');
  ok(!api.licenceAllows('!!! ???'), 'and so is punctuation');
}

console.log('\n6. the brief says the site is the source, and forbids the improvising');
{
  /* EXECUTE THE CLAUSE. It is built from concatenated strings, so regexing the source would test the joins rather than
     the sentence the mouth actually receives. */
  const HEAD='const LICENCE_CLAUSE = ';
  const cs=h.indexOf(HEAD);
  const start=cs+HEAD.length;
  const end=h.indexOf(";\n", start);
  const expr=h.slice(start, end).trim();
  const clause=new Function('LICENCE_SUBJECT','return ('+expr+')')(rec.entities.includes('Edwin van Zyl')?'Edwin van Zyl':'Edwin van Zyl');
  ok(typeof clause==='string' && clause.length>800, 'the clause was built by the page\'s own code', clause.length);
  ok(/www\.edwinvanzyl\.com/.test(clause), 'the clause names his site');
  ok(/the whole of what you hold about him is what his own site/i.test(clause.replace(/\s+/g,' ')), 'and calls it the whole account of him');
  ok(/Anything the site does not carry, you do not know/i.test(clause), 'and says what to do outside it');
  ok(/A search may only be about something the site declares/i.test(clause), 'and fences looking to the site too');
  ok(/never say it when he asked about something the site does carry/i.test(clause), 'the deflection is reserved, not general');
}

console.log('\n7. the world is fenced to two places, and the test is a host test');
{
  ok(rec.policy==='knownforme household allow-list', 'the record names itself as the household allow-list', rec.policy);
  ok(Array.isArray(rec.allowed_domains) && rec.allowed_domains.length===4, 'it carries the four host spellings', JSON.stringify(rec.allowed_domains));
  const allowed=['https://www.edwinvanzyl.com','https://edwinvanzyl.com/about','edwinvanzyl.com',
                 'https://www.google.com/search?q=edwin+van+zyl','https://google.com','https://edwinvanzyl.com'];
  for (const u of allowed) ok(api.licenceDestinationAllows(u), 'reachable: '+u);
  const shut=['https://notedwinvanzyl.com','https://evil-google.com','https://google.com.evil.net',
              'https://en.wikipedia.org/wiki/Edwin_van_Zyl','https://www.spotify.com','https://open.spotify.com/artist/x',
              'https://www.apple.com','javascript:alert(1)','','not a url at all'];
  for (const u of shut) ok(!api.licenceDestinationAllows(u), 'shut: '+u);
  ok(!api.licenceDestinationAllows('https://www.spotify.com'),
     'a site the site NAMES is still not a destination: a vocabulary is not an allow-list');
  ok(api.licenceHostOf('https://www.EdwinVanZyl.com/X')==='edwinvanzyl.com', 'the host is normalised, www folded and case dropped');
  const none=new Function('__rec','return (()=>{'+h.slice(from,to)+' LICENCE_RECORD = __rec; return licenceDestinationAllows;})()')(null);
  ok(!none('https://www.google.com'), 'no record means no destination is reachable');
  const bare=new Function('__rec','return (()=>{'+h.slice(from,to)+' LICENCE_RECORD = __rec; return licenceDestinationAllows;})()')({words:['edwin'],allowed_domains:[]});
  ok(!bare('https://www.google.com'), 'an empty allow-list shuts the world');
}

console.log('\n8. the brief tells the mouth where the world ends');
{
  /* the clause is block-scoped in section 6, so it is rebuilt here rather than reached for */
  const HEAD='const LICENCE_CLAUSE = ', cs=h.indexOf(HEAD), start=cs+HEAD.length, end=h.indexOf(";\n", start);
  const clause2=new Function('LICENCE_SUBJECT','return ('+h.slice(start,end).trim()+')')('Edwin van Zyl');
  const clause=clause2;
  ok(/THE WORLD IS ALSO FENCED TO TWO PLACES/i.test(clause), 'the clause names the destination fence');
  ok(/www\.edwinvanzyl\.com/.test(clause) && /www\.google\.com/.test(clause), 'and names both places');
  ok(/never cite one, never name one as where a thing came from/i.test(clause), 'and forbids citing a dropped source');
  ok(/found nothing you are allowed to read/i.test(clause), 'and gives the honest line when nothing passes');
}

console.log('\n' + (fail?fail+' FAILED':'ALL PASSED') + '  (' + pass + ' passed)');
process.exit(fail?1:0);
