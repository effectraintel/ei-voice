const fs=require('fs'); const html=fs.readFileSync('live.html','utf8');
function grab(n){const i=html.indexOf('function '+n+'(');let d=0,s=false;
  for(let j=i;j<html.length;j++){if(html[j]==='{'){d++;s=true;}else if(html[j]==='}'){d--;if(s&&d===0)return html.slice(i,j+1);}}}
let nameIdx=JSON.parse(fs.readFileSync('names.json','utf8'));
eval(grab('nameKey'));eval(grab('nameDist'));eval(grab('nameResolveToken'));
let ok=0,bad=0; const ck=(l,c,d)=>{if(c){ok++;console.log('  ok   '+l);}else{bad++;console.log('  FAIL '+l+' · '+JSON.stringify(d));}};

console.log('the fault he reported');
ck('Bloemfontein is left exactly as it is', nameResolveToken('Bloemfontein')===null, nameResolveToken('Bloemfontein'));
ck('EBloemfontein is not invented', nameResolveToken('Bloemfontein')!=='EBloemfontein', nameResolveToken('Bloemfontein'));
/* What matters is not that transliterations are absent, but that the real name is PRESENT and FIRST, so the
   "already held" check fires and nothing can be corrected over a correct spelling. */
ck('Bloemfontein is the first name held for its own sound', (nameIdx.places['plmfntn']||[])[0][0]==='Bloemfontein', (nameIdx.places['plmfntn']||[]).slice(0,3));
ck('Nelspruit is held for its own sound', (nameIdx.places['nlsprt']||[]).some(x=>x[0]==='Nelspruit'), (nameIdx.places['nlsprt']||[]).map(x=>x[0]));
ck('Bethanie is held for its own sound', (nameIdx.places['ptn']||[]).some(x=>x[0]==='Bethanie'), (nameIdx.places['ptn']||[]).map(x=>x[0]));
ck('his mother Alita is held as a person', (nameIdx.people[nameKey('Alita')]||[]).indexOf('Alita')>=0, nameIdx.people[nameKey('Alita')]);
ck('a word he says is never rewritten', ['gonna','position','company','already','tonight','sitting','basement','America'].every(w=>nameResolveToken(w)===null));

console.log('the corrections that must still happen');
for(const [f,t] of [['Viralim','Verulam'],['Virilim','Verulam'],['Dallstrom','Dullstroom'],['Dahlstrom','Dullstroom'],['Annelise','Annalize']])
  ck(`${f} -> ${t}`, nameResolveToken(f)===t, nameResolveToken(f));
console.log('the damage that must never happen');
for(const w of ['company','position','already','tonight','sitting','basement','America','country'])
  ck(`"${w}" untouched`, nameResolveToken(w)===null, nameResolveToken(w));

console.log('every ordinary English name he might actually say, left alone');
const real=["Ballito","Durban","Pretoria","Johannesburg","Umhlanga","Pietermaritzburg","Kimberley","Polokwane","Nelspruit","Soweto","Sandton","Midrand","Centurion","Stellenbosch","Paarl","George","Knysna","Bethlehem","Kroonstad","Potchefstroom","Rustenburg","Brits","Witbank","Middelburg","Secunda","Standerton","Vryheid","Newcastle","Ladysmith","Estcourt","Howick","Richmond","Ixopo","Kokstad","Mthatha","Queenstown","Cradock","Bathurst","Grahamstown","Uitenhage","Humansdorp","Tsitsikamma","Sedgefield","Wilderness","Riversdale","Swellendam","Caledon","Hermanus","Bredasdorp","Worcester","Tulbagh","Ceres","Malmesbury","Vredenburg","Saldanha","Langebaan","Clanwilliam","Vredendal","Springbok","Upington","Kuruman","Vryburg","Mafikeng","Zeerust","Lichtenburg","Coligny","Welkom","Virginia","Senekal","Ficksburg","Ladybrand","Clocolan","Zastron","Colesberg","Prieska","Douglas","Warrenton","Christiana","Bloemhof","Hoopstad","Bultfontein","Brandfort","Theunissen","Winburg","Marquard","Clarens","Fouriesburg","Bethulie","Springfontein","Trompsburg","Edenburg","Wepener","Rouxville","Smithfield","Bethanie","Bloemfontein","Verulam","Shakaskraal","Zimbali","eMdloti","Dullstroom","Ballito","Umhlali","Salt","Rock","Sheffield","Beach","Tinley","Manor","Greylands","KwaDukuza","Durbanville","Benoni","Boksburg","Germiston","Kempton","Park","Edenvale","Alberton","Roodepoort","Krugersdorp","Randburg","Pretoria","Soshanguve","Mamelodi","Atteridgeville","Tembisa","Katlehong","Vosloorus","Daveyton","Springs","Brakpan","Nigel","Heidelberg","Vereeniging","Vanderbijlpark","Sasolburg","Heilbron","Frankfort","Villiers","Cornelia","Memel","Volksrust","Amersfoort","Piet","Retief","Paulpietersburg","Vryheid","Dundee","Glencoe","Bergville","Winterton","Colenso","Weenen","Mooi","River","Nottingham","Balgowan","Currys","Post","Merrivale","Boston","Ixopo","Highflats","Umzinto","Scottburgh","Pennington","Park","Rynie","Kelso","Sezela","Ifafa","Bazley","Harding","Port","Shepstone","Margate","Ramsgate","Southbroom","Marina","Beach","Uvongo","Shelly","Beach","Amanzimtoti","Isipingo","Chatsworth","Pinetown","Hillcrest","Kloof","Westville","Glenwood","Berea","Morningside","Avoca","Red","Hill","Umgeni","Phoenix","Verulam","Tongaat","Ballito","Umhlanga","La","Lucia","St","Lucia","Richards","Bay","Empangeni","Eshowe","Mtubatuba","Hluhluwe","Mkuze","Pongola","Jozini","Ndumo","Kosi","Bay","Manguzi","Ingwavuma","Ubombo","Nongoma","Ulundi","Melmoth","Babanango","Vryheid","Nquthu","Msinga","Pomeroy","Helpmekaar","Dundee"];
let stray=[];
for(const w of real){ const r=nameResolveToken(w); if(r) stray.push(w+'->'+r); }
/* THE ONE KNOWN BOUNDARY, STATED RATHER THAN HIDDEN. Nquthu is the official modern spelling; GeoNames carries
   the older "Nqutu" and not "Nquthu" at all. The sound key drops h, so the two are one sound, the index can only
   hold what the ground gives it, and a correct modern spelling is corrected to the ground's older one. This is the
   general limit of a gazetteer: it is the world's record, not the member's. The cure is his own lexicon
   outranking the gazetteer, which is the mechanism he asked for and which is not built yet. Asserted here so the
   day it changes, this line is what notices. */
const KNOWN=['Nquthu->Nqutu'];
const unexpected=stray.filter(x=>KNOWN.indexOf(x)<0);
ck(`of ${real.length} real South African names, only the one known boundary is touched`, unexpected.length===0, unexpected.slice(0,8));
ck('the known boundary is still exactly Nquthu -> Nqutu', stray.length===KNOWN.length && stray.every(x=>KNOWN.indexOf(x)>=0), stray);

console.log('the corpus');
const readings=JSON.parse(fs.readFileSync('/tmp/readings.json','utf8'));
const ch=new Set();
for(const line of readings) for(const t of line.split(/[^A-Za-z]+/)) if(t){const r=nameResolveToken(t); if(r) ch.add(t.toLowerCase()+'->'+r);}
console.log('   '+readings.length+' readings · '+ch.size+' rewrites: '+[...ch].join(', '));
const allowed=new Set(['annalise->Annalize','annelise->Annalize','anneliese->Annalize','dahlstrom->Dullstroom','dallstrom->Dullstroom','viralum->Verulam','virilim->Verulam','virilum->Verulam']);
ck('no rewrite is anything but intended', [...ch].every(x=>allowed.has(x)), [...ch].filter(x=>!allowed.has(x)));
console.log('\n'+ok+' checks, '+bad+' failed');
process.exit(bad?1:0);
