/* Letra at Pantig: the screens before Lupa. The steps and words are in letters-data.js.
   index.html calls BIHASA.letters.start(app) once and gets back:
     view()      the screen for V.view==='letra'
     act(a,b)    handles every button whose data-a starts with "l-"
     card(P)     the box on a reader's page. P is {t:'c',o:child} or {t:'x',o:learner}
     on(P)       is this reader in Letra at Pantig now
     placed(x)   placement ended at Lupa: check letters and pantig first. False if this phone cannot say them.
   A reader in Letra at Pantig keeps level 'lupa' (older copies of the app and the central records know no other name for it).
   Their own progress is one extra field, letra: {on, from, done:[step ids], stars:{id:1-3}, hist:[{d,s,find,of,read,words}]}. */
BIHASA.letters.start=app=>{
const {esc,shuffle}=app,LT=BIHASA.letters,STEPS=LT.steps,CLIP={},FIL='fil-PH',ROUNDS=8;
LT.clips.forEach(([k,f,lang,alt])=>{CLIP[k]={lang:lang==='fil'?FIL:'en-US',alt};
  const v=(BIHASA.letterFiles||{})[f];if(v)BIHASA.clips[lang]['#'+k]={f:`letters/${f}.mp3?v=${v}`}});
const recorded=k=>('#'+k) in BIHASA.clips[CLIP[k].lang===FIL?'fil':'en'];
const canSay=k=>recorded(k)||BIHASA.audio.has(CLIP[k].alt,CLIP[k].lang);
/* the teacher's recording, or the phone's voice. The phone cannot say a single sound well, so it says the picture word instead. */
function say(k,onend){const c=CLIP[k];if(!c){if(onend)onend();return}app.say(recorded(k)?'#'+k:c.alt,{lang:c.lang,rate:0.7,alt:c.alt,onend})}
let chain=0;
function sayAll(ks){const mine=++chain;const next=i=>{if(mine===chain&&i<ks.length)say(ks[i],()=>setTimeout(()=>next(i+1),180))};next(0)}
const sayOne=k=>{chain++;say(k)};
const quiet=()=>{chain++;app.hush()};

document.head.insertAdjacentHTML('beforeend',`<style>
.lt-big{display:flex;flex-wrap:wrap;gap:14px;margin:14px 0}
.lt-big button{flex:1 1 150px;max-width:260px;display:grid;justify-items:center;gap:2px;padding:14px;border-color:var(--line);background:var(--card);border-radius:18px}
.lt-big b{font-size:clamp(60px,18vw,92px);line-height:1.1}.lt-big i{font-style:normal;font-size:40px;line-height:1.2}
.lt-blend{display:flex;align-items:center;justify-content:center;gap:10px;margin:18px 0;font-size:clamp(44px,14vw,72px)}
.lt-blend button{font-size:inherit;line-height:1.1;padding:10px 20px;border-color:var(--line);background:var(--card);border-radius:18px;font-weight:700}
.lt-blend button.on{border-color:var(--pri);background:var(--hl)}
.lt-word{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:18px 0;font-size:clamp(38px,12vw,64px)}
.lt-word button{font-size:inherit;line-height:1.2;font-weight:700;padding:6px 10px;border:0;border-bottom:5px solid var(--band);border-radius:8px}
.lt-word button.mute{border-bottom-style:dotted;opacity:.55}
.lt-steps{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr));margin:10px 0 18px}
.lt-steps button{text-align:left;border-color:var(--line);background:var(--card);padding:10px 14px}.lt-steps b{display:block;font-size:24px;line-height:1.3;overflow-wrap:anywhere}
.lt-steps button.now{border-color:var(--pri);outline:3px solid var(--band)}.lt-steps button.done{background:var(--ok)}
</style>`);

/* ---------- the reader and their progress ---------- */
const V=()=>app.V(),S=()=>V().lt;
const owner=()=>{const o=S().own;return(o.t==='c'?app.data().children:app.data().learners).find(z=>z.id===o.id)};
const rec=o=>o.letra=o.letra||{on:false,from:STEPS[0].id,done:[],stars:{},hist:[]};
const at=id=>Math.max(0,STEPS.findIndex(s=>s.id===id));
const nextIndex=l=>{for(let i=at(l.from);i<STEPS.length;i++)if(!l.done.includes(STEPS[i].id))return i;return -1};
const stepName=s=>s.new.length?[...new Set(s.new.map(k=>LT.pics[k][0]))].join(' '):s.pantig.length?s.pantig.slice(0,3).join(' '):s.words.slice(0,2).map(w=>word(w[0])).join(' ');
const joined=p=>p.replace('a_e','a').replace('o_e','o').replace('th2','th').replace(/^_$/,'e');
const word=w=>w.split('-').map(joined).join('');
const wordKey=(s,w)=>(s.lang==='fil'?'w:':'x:')+word(w);
const VOWEL=/^[aeiou]$/;
/* which clip says one part of a word */
function partKey(s,p){if(p==='_')return null;
  if(s.lang==='fil')return VOWEL.test(p)?'t:'+p:'p:'+p.toLowerCase();
  const l={ea:'ee',ck:'k',c:'k'}[p]||p.toLowerCase();return CLIP['e:'+l]?'e:'+l:'t:'+l}

/* ---------- listen and tap ---------- */
const shown=k=>LT.pics[k]?LT.pics[k][0]:k.slice(2);
/* e and i, or o and u, are often said alike in Filipino, so never offer both in one question */
const alike=(a,b)=>shown(a)===shown(b)||(/^[tp]:/.test(a)&&/^[tp]:/.test(b)&&a.replace(/i/g,'e').replace(/u/g,'o')===b.replace(/i/g,'e').replace(/u/g,'o'));
function choices(k,pool){const v=shown(k),near=x=>{const z=shown(x);return(z[0]===v[0]?2:0)+(z.slice(-1)===v.slice(-1)?1:0)+(z.length===v.length?1:0)};
  const ch=[k];shuffle(pool).sort((a,b)=>near(b)-near(a)).forEach(x=>{if(ch.length<3&&!ch.some(c=>alike(c,x)))ch.push(x)});return shuffle(ch)}
const soundKeys=s=>[...s.new,...s.pantig.map(p=>'p:'+p)];
const wordKeys=s=>s.words.map(w=>wordKey(s,w[0]));
function rounds(i){const s=STEPS[i],same=STEPS.slice(0,i).filter(z=>z.lang===s.lang),old=same.slice(-4);
  const fresh=[...soundKeys(s),...wordKeys(s)],review=shuffle(old.flatMap(z=>[...soundKeys(z),...wordKeys(z)])).slice(0,2);
  let list=[...shuffle(soundKeys(s)).slice(0,4),...shuffle(wordKeys(s))].slice(0,ROUNDS-review.length).concat(review);
  while(list.length<ROUNDS)list=list.concat(shuffle(fresh)).slice(0,ROUNDS);
  const kind=k=>/^[wx]/.test(k)?'w':/^p/.test(k)?'p':'s';
  /* sounds against sounds, pantig against pantig, words against words; the first steps borrow from the steps ahead */
  const all=STEPS.filter(z=>z.lang===s.lang),known=[...same,s];
  return shuffle(list).map(k=>{const from=zs=>zs.flatMap(z=>[...soundKeys(z),...wordKeys(z)]).filter(x=>x!==k&&kind(x)===kind(k));
    const distinct=p=>p.filter((x,j)=>!alike(x,k)&&!p.slice(0,j).some(y=>alike(x,y)));
    let pool=from(known);if(distinct(pool).length<2)pool=pool.concat(from(all).slice(0,12));return{t:k,ch:choices(k,pool),a:null}})}

/* ---------- placement: five pantig, then five words ---------- */
const CHECK=[['ma','sa','mo'],['ti','ta','si'],['ko','ka','lo'],['bu','ba','su'],['la','lo','na']].map(r=>r.map(p=>'p:'+p));
const CHECKW=[['bata','bato','baka'],['dahon','damit','dagat'],['bundok','bukas','bunga'],['manok','manika','mani'],['ilaw','araw','ilong']].map(r=>r.map(w=>'w:'+w));
const PASS=4,ENDINGS=STEPS.find(s=>s.pantig.length&&!s.new.length).id;
const checkable=()=>[...CHECK,...CHECKW].every(r=>canSay(r[0]));
const checkRounds=l=>l.map(r=>({t:r[0],ch:shuffle(r),a:null}));
function startCheck(own,place){app.go('letra',{lt:{own,page:'check',place,part:0,i:0,right:0,r:checkRounds(CHECK)}});cue()}
function placed(x){if(!checkable())return false;startCheck({t:'x',id:x.id},true);return true}
function checkPick(k){const L=S(),r=L.r[L.i];if(r.a!=null)return;r.a=k;if(k===r.t)L.right++;L.i++;
  if(L.i<L.r.length){app.render();cue();return}
  if(L.part===0&&L.right>=PASS){L.part=1;L.i=0;L.right=0;L.r=checkRounds(CHECKW);app.render();cue();return}
  const o=owner(),l=rec(o),lupa=L.part===1&&L.right>=PASS;
  l.on=!lupa;if(!lupa)l.from=L.part===1?ENDINGS:STEPS[0].id;
  if(L.own.t==='x'){o.level='lupa';o.cur=null}
  app.save();L.page='placed';L.lupa=lupa;app.render()}

/* ---------- one step ---------- */
const stagesOf=s=>[s.new.length?'sound':null,s.pantig.length&&s.new.length?'blend':s.pantig.length?'endings':null,'find','read'].filter(Boolean);
function open(i){const s=STEPS[i];Object.assign(S(),{page:'step',i,stages:stagesOf(s),st:0,heard:[],b:0,f:{r:rounds(i),i:0},w:0,read:[]});app.render();window.scrollTo(0,0);cue()}
const stage=()=>S().stages[S().st];
function cue(){const L=S();if(!L)return;let ks=null;
  if(L.page==='check')ks=[L.r[L.i].t];
  else if(L.page==='step'){const s=STEPS[L.i],g=stage();
    if(g==='sound')ks=s.new.slice(0,1);else if(g==='find')ks=L.f.r[L.f.i].a==null?[L.f.r[L.f.i].t]:null}
  if(ks)setTimeout(()=>{if(V().view==='letra'&&S()===L)sayAll(ks)},300)}
function advance(){const L=S();quiet();L.st++;if(L.st>=L.stages.length)finish();app.render();window.scrollTo(0,0);cue()}
function finish(){const L=S(),s=STEPS[L.i],o=owner(),l=rec(o),find=L.f.r.filter(r=>r.a===r.t).length,of=L.f.r.length,read=L.read.filter(Boolean).length,words=s.words.length;
  const ok=find>=Math.ceil(of*0.75)&&read>=Math.ceil(words/2),stars=1+(find>=Math.ceil(of*0.75)?1:0)+(read===words?1:0);
  l.on=true;if(ok&&!l.done.includes(s.id))l.done.push(s.id);l.stars[s.id]=Math.max(l.stars[s.id]||0,stars);
  l.hist=[...l.hist,{d:app.today(),s:s.id,find,of,read,words}].slice(-60);
  if(L.own.t==='x')app.xday(o);
  app.save();L.page='result';L.res={ok,find,of,read,words,stars};
  setTimeout(()=>{app.sfx(ok?'cheer':'star');if(ok)app.leaves()},300)}

/* ---------- screens ---------- */
const spk=(k,label)=>`<button class="ghost" data-a="l-say" data-v="${esc(k)}" style="font-size:20px">🔊 ${label}</button>`;
const lines=(en,fil)=>`<p class="muted" style="margin:0 0 12px">${esc(en)}<span class="fil">${esc(fil)}</span></p>`;
function head(title,en,fil){const L=S(),n=L.stages.length;
  return `<div class="row" style="justify-content:space-between"><button class="ghost" data-a="l-map">← Stop for now</button><span class="muted">Step ${L.i+1} of ${STEPS.length}</span></div>
  <div class="dots" aria-label="Part ${L.st+1} of ${n}">${L.stages.map((_,i)=>`<i class="${i<L.st?'d':i===L.st?'c':''}"></i>`).join('')}</div>
  <div class="row" style="gap:10px;margin:6px 0 2px"><h2 style="font-size:30px;flex:1">${title}</h2>${app.helpBtn(en,fil)}</div>${lines(en,fil)}`}
const tapCard=r=>`<div class="choices">${r.ch.map(k=>`<button class="${r.a==null?'':k===r.t?'y':k===r.a?'n':''}" data-a="l-pick" data-v="${esc(k)}" ${r.a!=null?'disabled':''} style="font-weight:700">${esc(shown(k))}</button>`).join('')}</div>`;

function map(){const L=S(),o=owner(),l=rec(o),n=nextIndex(l),tutor=L.own.t==='c';
  const box=(a,b)=>`<div class="lt-steps">${STEPS.slice(a,b).map((s,j)=>{const i=a+j,done=l.done.includes(s.id),can=tutor||done||i<=n||n<0;
    return `<button class="${done?'done':i===n?'now':''}" data-a="l-open" data-v="${i}" ${can?'':'disabled'}><span class="muted">Step ${i+1}${done?' ✓':''}</span><b>${esc(stepName(s))}</b></button>`}).join('')}</div>`;
  const e=STEPS.findIndex(s=>s.id===ENDINGS),g=STEPS.findIndex(s=>s.lang==='en');
  return `<button class="ghost" data-a="l-out">← ${esc(o.name)}</button>
  <h2 style="font-size:32px;margin:16px 0 4px">Letra at Pantig</h2>
  <p class="muted">${l.done.length} of ${STEPS.length} steps done</p>
  ${n<0?`<div class="note"><b>Galing! Tapos na ang lahat ng steps.</b> Handa ka na sa Lupa.</div>`:`<button class="pri next" data-a="l-open" data-v="${n}"><span>Step ${n+1}: ${esc(stepName(STEPS[n]))}</span><small>About 5 to 10 minutes</small><b aria-hidden="true">Next →</b></button>`}
  <div class="row" style="margin:12px 0"><button class="${n<0?'pri':'ghost'}" data-a="l-lupa">${S().ask==='lupa'?'Tap again to go to Lupa':'Go to Lupa (words)'}</button>${checkable()?'<button class="ghost" data-a="l-check">Letters check</button>':''}</div>
  <h3 style="font-size:22px;margin-top:18px">Letra at pantig</h3>${box(0,e)}
  <h3 style="font-size:22px">Pantig na may dulong tunog</h3>${box(e,g)}
  <h3 style="font-size:22px">English words</h3>${box(g,STEPS.length)}`}

function step(){const L=S(),s=STEPS[L.i],g=stage(),tutor=L.own.t==='c';
  if(g==='sound'){const all=s.new.every(k=>L.heard.includes(k));
    return `${head(s.new.length>1?'New sounds':'New sound','Tap the letter. Listen, then say the sound.','I-tap ang letra. Makinig, tapos sabihin ang tunog.')}
    <div class="lt-big">${s.new.map(k=>{const [l,w,e]=LT.pics[k];return `<button data-a="l-sound" data-v="${k}"><b>${esc(l)}</b><i aria-hidden="true">${e}</i><span>${esc(w)}</span></button>`}).join('')}</div>
    ${s.new.every(recorded)?'':`<div class="note">${tutor?'Say the sound itself first, not the name of the letter. The phone says the picture word.':'Pakinggan ang tunog ng letra sa salita.'}</div>`}
    <button class="pri wide" data-a="l-next" ${all?'':'disabled'}>Next</button>`}
  if(g==='blend'){const p=s.pantig[L.b],v=p.slice(-1),c=p.slice(0,-1),last=L.b>=s.pantig.length-1;
    return `${head('Put them together','Tap each letter, then tap the pantig. Say it too.','I-tap ang bawat letra, tapos ang pantig. Sabihin din ito.')}
    <p class="muted">Pantig ${L.b+1} of ${s.pantig.length}</p>
    <div class="lt-blend"><button data-a="l-say" data-v="t:${c}">${c}</button><span aria-hidden="true">+</span><button data-a="l-say" data-v="t:${v}">${v}</button></div>
    <div class="lt-blend"><button class="on" data-a="l-blend" data-v="${p}" aria-label="Hear ${p}">${p} <span style="font-size:.5em">🔊</span></button></div>
    <button class="pri wide" data-a="l-bnext" ${L.heard.includes(p)?'':'disabled'}>${last?'Next':'Next pantig'}</button>`}
  if(g==='endings'){const all=s.pantig.every(p=>L.heard.includes('p:'+p));
    return `${head('Pantig with an ending','Tap each pantig. Listen for the last sound, then say it.','I-tap ang bawat pantig. Pakinggan ang dulong tunog, tapos sabihin.')}
    <div class="lt-big">${s.pantig.map(p=>`<button data-a="l-sound" data-v="p:${p}"><b style="font-size:clamp(40px,12vw,60px)">${p}</b></button>`).join('')}</div>
    <button class="pri wide" data-a="l-next" ${all?'':'disabled'}>Next</button>`}
  if(g==='find'){const r=L.f.r[L.f.i];
    return `${head('Find it','Listen, then tap what you hear.','Makinig, tapos i-tap ang narinig mo.')}
    <p class="muted">${L.f.i+1} of ${L.f.r.length}</p>${spk(r.t,'Hear it again')}${tapCard(r)}
    ${r.a!=null?`<div class="note">${r.a===r.t?'<b>Tama!</b> That’s right.':`<b>Not yet.</b> It was <b>${esc(shown(r.t))}</b>. Listen again and say it.`}</div><button class="pri wide" data-a="l-fnext">Next</button>`:''}`}
  const [w,mean]=s.words[L.w],key=wordKey(s,w),parts=w.split('-'),whole=parts.length===1;
  return `${head('Read it',whole?'Read the word out loud. Then tap 🔊 to check.':'Read each part, then the whole word out loud. Tap 🔊 to check.',whole?'Basahin nang malakas. I-tap ang 🔊 para i-check.':'Basahin ang bawat bahagi, tapos ang buong salita. I-tap ang 🔊 para i-check.')}
  <p class="muted">Word ${L.w+1} of ${s.words.length}</p>
  <div class="lt-word">${whole?`<b>${esc(w)}</b>`:parts.map(p=>{const k=partKey(s,p);return `<button class="${k?'':'mute'}" ${k?`data-a="l-say" data-v="${k}"`:'data-a="l-silent"'}>${esc(joined(p))}</button>`}).join('')}</div>
  <div style="text-align:center">${spk(key,`Hear <b>${esc(word(w))}</b>`)}${mean?`<span class="fil">${esc(mean)}</span>`:''}</div>
  <div class="row" style="margin-top:18px;justify-content:center"><button class="pri" data-a="l-read" data-v="1">✓ ${tutor?'Read it':'Nabasa ko'}</button><button data-a="l-read" data-v="0">${tutor?'Not yet':'Hindi pa'}</button></div>
  ${tutor?'<p class="muted" style="margin-top:14px">Let the reader try before you tap 🔊. Say the word together after a miss.</p>':''}`}

function check(){const L=S(),r=L.r[L.i];
  return `<div class="row" style="justify-content:space-between"><button class="ghost" data-a="l-out">← Stop</button><span class="muted">Letters check</span></div>
  <div class="row" style="gap:10px;margin:10px 0 2px"><h2 style="font-size:30px;flex:1">${L.part?'Find the word':'Find the pantig'}</h2>${app.helpBtn('Listen, then tap what you hear.','Makinig, tapos i-tap ang narinig mo.')}</div>
  ${lines('Listen, then tap what you hear.','Makinig, tapos i-tap ang narinig mo.')}
  <p class="muted">${L.i+1} of ${L.r.length}</p>${spk(r.t,'Hear it again')}${tapCard(r)}`}
function done(){const L=S(),o=owner(),l=rec(o);
  return `<h2 style="font-size:34px;margin-top:10px">${L.lupa?'Ready for Lupa!':'Let’s start with letters!'}</h2>
  <p style="font-size:20px">${L.lupa?`${esc(o.name)} can read pantig and short Filipino words. Next: words from the Bible stories.<span class="fil">Handa na sa mga salita mula sa Bible stories.</span>`
    :l.from===ENDINGS?`${esc(o.name)} knows the simple pantig. We will start with pantig that have an ending sound.<span class="fil">Magsisimula tayo sa mga pantig na may dulong tunog.</span>`
    :`We will learn the sounds one at a time, then put them together.<span class="fil">Aaralin natin ang mga tunog, isa-isa, tapos pagsasamahin natin.</span>`}</p>
  <button class="pri wide" data-a="${L.lupa?'l-out':'l-map'}">Next</button>`}
function result(){const L=S(),R=L.res,s=STEPS[L.i],n=nextIndex(rec(owner()));
  return `<h2 style="font-size:34px;text-align:center">${R.ok?'Galing!':'Good work today!'}</h2>
  ${app.starsHTML(R.stars,['Finished the step','Knows the sounds','Read every word'])}
  <p style="font-size:20px;text-align:center">You found <b>${R.find}</b> of ${R.of} and read <b>${R.read}</b> of ${R.words} words.</p>
  <div class="note">${R.ok?(n<0?'All the steps are done. Next: Lupa!':'The next step is open.'):'We will do this step again next time. <span class="fil">Kaya mo ’yan!</span>'}</div>
  <div class="lt-word">${s.words.map(([w])=>`<button data-a="l-say" data-v="${wordKey(s,w)}" style="font-size:24px">${esc(word(w))}</button>`).join('')}</div>
  <button class="pri wide" data-a="l-map">Next</button>`}
const view=()=>!S()||!owner()?'':({map,step,check,placed:done,result}[S().page]||map)();

/* ---------- on the reader's own page ---------- */
const on=P=>P.o.level==='lupa'&&!!(P.o.letra&&P.o.letra.on);
function card(P){if(P.o.level!=='lupa')return '';const l=P.o.letra,d=`data-t="${P.t}" data-id="${P.o.id}"`;
  if(on(P)){const n=nextIndex(l);return `<button class="pri next" data-a="l-start" ${d}><span>Letra at Pantig${n<0?'':`: Step ${n+1}`}</span><small>${n<0?'All steps done':`${esc(stepName(STEPS[n]))} · ${l.done.length} of ${STEPS.length} steps done`}</small><b aria-hidden="true">Next →</b></button>`}
  return `<div class="card" style="margin:14px 0"><b>Hindi pa kabisado ang mga letra?</b><p class="muted" style="margin:4px 0 10px">Learn letter sounds and pantig first, then come back to Lupa words.</p><div class="row"><button data-a="l-start" ${d}>Letra at Pantig</button></div></div>`}

/* ---------- buttons ---------- */
function act(a,b){const v=b.dataset.v,L=S();
  if(a==='l-start'){quiet();const own={t:b.dataset.t,id:b.dataset.id};app.go('letra',{lt:{own,page:'map'}});return}
  if(!L||!owner())return;
  if(a!=='l-lupa')L.ask=null;
  if(a==='l-say')sayOne(v);
  else if(a==='l-silent')app.toast('Silent e: walang tunog');
  else if(a==='l-map'){quiet();L.page='map';app.render();window.scrollTo(0,0)}
  else if(a==='l-out'){quiet();app.go(L.own.t==='c'?'pick':'xme',{lt:null})}
  else if(a==='l-open')open(+v);
  else if(a==='l-check')startCheck(L.own,false);
  else if(a==='l-lupa'){if(L.ask!=='lupa'&&nextIndex(rec(owner()))>=0){L.ask='lupa';app.render();return}rec(owner()).on=false;app.save();act('l-out',b)}
  else if(a==='l-next')advance();
  else if(a==='l-sound'){sayOne(v);if(!L.heard.includes(v)){L.heard.push(v);app.render()}}
  else if(a==='l-blend'){const p=v,slow='d:'+p,c=p.slice(0,-1),vw=p.slice(-1);
    if(CLIP[slow]&&recorded(slow))sayOne(slow);else if(recorded('t:'+c)&&recorded('t:'+vw))sayAll(['t:'+c,'t:'+vw,'p:'+p]);else sayOne('p:'+p);
    if(!L.heard.includes(p)){L.heard.push(p);app.render()}}
  else if(a==='l-bnext'){quiet();if(L.b<STEPS[L.i].pantig.length-1){L.b++;app.render()}else advance()}
  else if(a==='l-pick'){if(L.page==='check'){checkPick(v);return}const r=L.f.r[L.f.i];if(r.a!=null)return;r.a=v;app.sfx(v===r.t?'right':'wrong');app.render()}
  else if(a==='l-fnext'){if(L.f.i<L.f.r.length-1){L.f.i++;app.render();cue()}else advance()}
  else if(a==='l-read'){quiet();L.read[L.w]=v==='1';if(L.w<STEPS[L.i].words.length-1){L.w++;app.render()}else advance()}}
return{view,act,card,on,placed}};
