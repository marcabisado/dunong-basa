/* Expression and phrasing: echo reading by phrase, phrase marks in the story, practice for questions, exclamations and
   dialogue, and skits with a voice for each character and a "practice my part" mode.
   Practice only: nothing here is scored or saved with the readings. The one setting kept is 'dunong-marks' (phrase marks on or off).
   Practice lines come from the stories and skits the app already has; only SAME below is written here.

   index.html calls BIHASA.expression(app) once and uses what it returns:
     views              screens for render(): feel, fecho, fline, fpart, and the same with an x in front for self-learners
     act(a,b,v)         handles data-a="ex-..." buttons; true when it did
     mark(story,i)      the phrase mark after word i ('' when marks are off)
     bar(story)         the "Phrase marks" and "Echo by phrase" buttons
     link()             the card that opens the practice page; '' for readers who do not read stories yet
     skitBar(skit)      the "Practice my part" card on a skit's page */
BIHASA.expression=app=>{
  const {esc,go,render}=app,{sentences,phrases,ending,dialogue}=BIHASA.phrasing;
  const V=()=>app.view(), isX=()=>V().view[0]==='x', pre=()=>isX()?'x':'';
  const lvOf=k=>k==='lupa'?'binhi':k;
  const wordsIn=t=>t.split(/\s+/).length;
  const both=(en,fil)=>`${esc(en)}<span class="fil">${esc(fil)}</span>`;

  const css=document.createElement('style');css.textContent=`
.pm{font-style:normal;font-weight:700;color:var(--coral);padding:0 .12em}
.fpanel{position:sticky;top:0;z-index:2;background:var(--bg);border-bottom:2px solid var(--line);padding:10px 0;margin:8px 0}
.fnow{font-family:"Baloo 2",system-ui,sans-serif;font-weight:800;font-size:24px;line-height:1.2;min-height:30px;margin:0 0 8px}
.fnow.you{color:var(--coral)}
.fwait{height:8px;border-radius:5px;background:var(--line);overflow:hidden;margin:0 0 10px}.fwait i{display:block;height:100%;width:0;background:var(--coral)}
.fwait i.go{animation:fwait linear forwards}@keyframes fwait{to{width:100%}}
.story.xs .w.you{background:var(--band);color:var(--bandink)}
.fline{font-size:clamp(24px,6vw,34px);line-height:1.5}.fline .tell{color:var(--soft)}.fline .arrow{color:var(--coral);font-weight:700;margin-left:.2em}
.fline p{margin:0 0 6px}
button.rchip{min-height:36px;border:0}button.rchip.off{background:transparent!important;color:var(--ink);box-shadow:inset 0 0 0 2px var(--line)}
.script .ln.now{outline:3px solid var(--coral);outline-offset:4px;border-radius:10px}
.fbar{margin:10px 0}.fbar button[aria-pressed=true]{background:var(--hl);border-color:var(--pri)}
@media print{.fpanel,.fbar{display:none!important}}`;
  document.head.append(css);

  /* ---------- phrase marks ---------- */
  let marksOn=false;try{marksOn=localStorage.getItem('dunong-marks')==='on'}catch(e){}
  const cache=new Map();
  function cuts(s){if(!cache.has(s)){const end=new Set(sentences(s.w).map(z=>z[1]));
      cache.set(s,new Map(phrases(s.w,s.lv).map(([,b])=>[b,end.has(b)?'//':'/'])))}return cache.get(s)}
  const mark=(s,i)=>{const m=marksOn&&cuts(s).get(i);return m?`<i class="pm" aria-hidden="true">${m}</i>`:''};
  const bar=s=>`<div class="row fbar"><button data-a="ex-marks" aria-pressed="${marksOn}">/ Phrase marks: ${marksOn?'on':'off'}</button>
    ${app.canSpeak()?`<button data-a="ex-echo" data-n="${s.n}" data-v="${s.lv}">🔁 Echo by phrase</button>`:''}</div>
    ${marksOn?`<p class="muted" style="margin:0"><b class="pm">/</b> short pause · <b class="pm">//</b> full stop <span class="fil">Basahin nang tuloy-tuloy hanggang sa guhit, saka huminto sandali.</span></p>`:''}`;

  /* ---------- speaking and waiting, one thing at a time ---------- */
  let R=null,turn=0,timer=0;
  function halt(){turn++;clearTimeout(timer);app.stop()}
  const live=()=>{if(R&&R.view===V().view)return true;R=null;return false};   // the reader has left this screen
  function after(ms,then){const t=++turn;clearTimeout(timer);timer=setTimeout(()=>{if(t===turn&&live())then()},ms)}
  function talk(text,o,then){
    const t=++turn,done=()=>{if(t!==turn)return;turn++;clearTimeout(timer);if(live())then()};
    clearTimeout(timer);timer=setTimeout(done,4000+wordsIn(text)*1200);        // some phones never say that they finished
    app.say(text,Object.assign({},o,{onend:done}))}
  const state=(key,make)=>{const v=V().view;if(!R||R.view!==v||R.key!==key){halt();R=Object.assign({view:v,key},make())}return R};
  const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(el){if(!el)return;const r=el.getBoundingClientRect(),p=document.getElementById('fpanel'),top=p?p.getBoundingClientRect().bottom:0;
    if(r.top<top+8||r.bottom>innerHeight-24)window.scrollBy({top:r.top-top-Math.max(16,(innerHeight-top)*0.2),behavior:still()?'auto':'smooth'})}

  /* ---------- a voice for each character ---------- */
  // [m, f, c (child) or '' (the usual voice), pitch, speed]. Jesus and the narrators, who read God's words, keep the usual calm voice.
  const PART={
    sheep:{S:['m',.85],L:['c',1.6],F1:['f',1.2],F2:['m',1.05,.9]},
    lunch:{P:['m',.8],A:['m',1.15,.9],B:['c',1.5]},
    storm:{D1:['m',1.2,.95],D2:['m',.8],W:['m',.55,.7]},
    goliath:{D:['c',1.35],G:['m',.5,.7],S:['m',.8],E:['m',1.1,.95],JS:['m',.7,.7]},
    jonah:{J:['m',1.12],C:['m',.7],S1:['m',.9,.9],S2:['m',1.25,.9],K:['m',.8,.72]},
    samaritan:{L:['m',1.15,.9],T:['m',.88,.72],P:['m',.7],LV:['m',1.25],SM:['m',1.05,.85],I:['m',.8,.9]},
    daniel:{N2:['',1.15],D:['m',1.05],K:['m',.72],O1:['m',1.25,.9],O2:['m',.88,.9]},
    esther:{ES:['f',1.3],M:['m',.82],K:['m',.68],H:['m',1.12,.92],HA:['m',.95]},
    lostson:{F:['m',.75],Y:['m',1.28,.92],O:['m',.9,.9],SV:['m',1.1],FM:['m',.62]}};
  const OTHER=[1.2,.8,1.35,.7,1.1,.9,1.5,.6];                                    // a new skit that is not in PART yet
  const JOKE=/albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley/i;
  const WOMAN=/female|samantha|victoria|karen|moira|tessa|zira|susan|aria|jenny|hazel|catherine|allison|\bava\b|serena|heera|michelle|rosa|libby|natasha|sonia/i;
  const MAN=/\bmale|daniel|\balex\b|david|\bmark\b|james|george|\bguy\b|rishi|\btom\b|aaron|arthur|gordon|ravi|oliver|\bryan\b|william/i;
  const sex=v=>WOMAN.test(v.name)?'f':MAN.test(v.name)?'m':'';
  function castOf(s){
    let all=[];try{all=speechSynthesis.getVoices().filter(v=>/^en/i.test(v.lang))}catch(e){}
    const usual=all[0],free=all.filter(v=>v!==usual&&!JOKE.test(v.name)&&(v.localService||navigator.onLine)),out={};let k=0;
    s.roles.forEach(([r,name])=>{
      const p=(PART[s.id]||{})[r]||(PART[s.id]||/narrator|jesus/i.test(name)?['',1]:['m',OTHER[k++%OTHER.length]]);
      const o={rate:p[2]||.8,pitch:p[1]};out[r]=o;
      if(!p[0])return;
      const want=p[0]==='c'?'f':p[0],i=[free.findIndex(v=>sex(v)===want),free.findIndex(v=>!sex(v))].find(z=>z>=0);
      if(i!=null){o.voice=free.splice(i,1)[0];if(p[0]!=='c')o.pitch=1+(p[1]-1)*.6}});
    out.ALL={rate:.8,pitch:1};return out}
  const skitOf=id=>app.skits.find(s=>s.id===id);
  const colour=(s,k)=>k==='ALL'?'#555':app.colours[s.roles.findIndex(r=>r[0]===k)%app.colours.length];
  const roleName=(s,k)=>k==='ALL'?'Everyone':s.roles.find(r=>r[0]===k)[1];

  /* ---------- which stories this reader may practice: only after a first reading, so that reading stays cold ---------- */
  function reader(){
    if(isX()){const x=app.learner();if(!x)return null;const c=x.cur,ns=new Set([...x.done,...x.lupaDone]);
      if(c&&c.n&&lvOf(c.lv)===lvOf(x.level)&&(c.cold||c.retry||c.lupa))ns.add(c.n);
      return{name:x.name,level:x.level,ns}}
    const c=app.child();if(!c)return null;const ss=app.data().sessions.filter(s=>s.child===c.id);
    return{name:c.name,level:c.level,ns:new Set(ss.filter(s=>s.rt!=='Check'&&s.lesson).map(s=>s.lesson)),
      check:ss.filter(s=>s.rt==='Check'&&s.expr).pop()}}
  const storiesFor=r=>[...r.ns].map(n=>app.story(n,lvOf(r.level))).filter(Boolean).sort((a,b)=>b.n-a.n);

  /* ---------- the practice page ---------- */
  const READS=['binhi','usbong','bunga'];                                       // Lupa and letters come before stories
  const link=()=>{const r=reader();return !r||!READS.includes(r.level)?'':`<button class="card who" data-a="ex-open" style="margin-top:14px"><span style="font-size:34px" aria-hidden="true">🗣️</span><span><b>Read with feeling</b>
    <span class="muted">Echo reading, questions and exclamations, skits <span class="fil">Basahin nang may damdamin</span></span></span></button>`};
  const KIND={q:['❓ Questions','Mga tanong'],e:['❗ Exclamations','Malakas na damdamin'],d:['💬 Dialogue','Kapag may nagsasalita'],s:['🎚️ Same words, new voice','Iisang salita, ibang tono']};
  const kinds=n=>`<div class="levels">${Object.entries(KIND).map(([k,[en,fil]])=>`<button class="lv" data-a="ex-kind" data-v="${k}" data-n="${n||''}" style="min-height:72px"><span><b>${en}</b><span class="fil">${fil}</span></span></button>`).join('')}</div>`;
  function feel(){
    const r=reader();if(!r)return '';
    const list=storiesFor(r),s=list.find(z=>z.n===V().fn)||list[0],lv=lvOf(r.level),sk=app.skits.filter(z=>z.lv===lv);
    return `<h2 style="font-size:34px;margin:6px 0 4px">Read with feeling</h2>
    <p class="muted">${both('Good readers sound like they are talking. Practice here any time. Nothing on this page is scored.','Practice lang ito. Walang score.')}</p>
    ${r.check?`<div class="note">Last check, expression: <b>${esc(app.expr[r.check.expr-1])}</b> (${r.check.expr}/4). ${r.check.expr<=2?'Start with echo reading by phrase.':r.check.expr===3?'Work on questions, exclamations and dialogue next.':'Try a skit part.'}</div>`:''}
    <h3 style="font-size:23px;margin-top:18px">Echo reading</h3>
    ${!app.canSpeak()?'<p class="muted">This phone has no reading voice, so echo reading needs a person: read one phrase, then let the reader repeat it.</p>'
      :s?`${list.length>1?`<div class="row">${list.slice(0,8).map(z=>`<button class="chip" data-a="ex-story" data-n="${z.n}" aria-pressed="${z===s}" ${z===s?'style="background:var(--hl);border-color:var(--pri)"':''}>${esc(app.lessons[z.n-1].t)}</button>`).join('')}</div>`:''}
        <button class="pri wide" data-a="ex-echo" data-n="${s.n}" data-v="${s.lv}">🔁 Echo by phrase: ${esc(app.lessons[s.n-1].t)}</button>`
      :`<p class="muted">${both('Read a story in a lesson first. Then you can echo it here.','Magbasa muna ng isang kuwento sa lesson.')}</p>`}
    <h3 style="font-size:23px;margin-top:20px">Short practice</h3>${kinds(s&&s.n)}
    ${sk.length?`<h3 style="font-size:23px;margin-top:20px">Skits: practice my part</h3><div class="levels">${sk.map(z=>`<button class="lv" data-a="ex-part" data-v="${z.id}"><span><span class="muted">${z.roles.length} parts</span><b>${esc(z.t)}</b><span class="muted">${esc(z.r)}</span></span></button>`).join('')}</div>`:''}`}

  /* ---------- echo reading ---------- */
  const PAUSE={lupa:800,binhi:750,usbong:600,bunga:500};                        // time to repeat, per word
  const echoStory=()=>app.story(V().fn,V().flv);
  const units=s=>R.unit==='sentence'?sentences(s.w):phrases(s.w,s.lv);
  function fecho(){
    const s=echoStory();if(!s)return '';
    state('echo'+s.n+s.lv,()=>({unit:'phrase',tap:false,k:0,at:'ready'}));
    return `<h2 style="font-size:30px;margin:6px 0 2px">Echo: ${esc(app.lessons[s.n-1].t)}</h2>
    <p class="muted" style="margin:0 0 8px">${both('Listen to a phrase. When the app goes quiet, say it out loud the same way.','Pakinggan. Kapag tumahimik ang app, gayahin mo nang malakas.')}</p>
    <div class="row"><div class="seg">${[['phrase','Phrase'],['sentence','Sentence']].map(([k,n])=>`<button class="${R.unit===k?'on':''}" aria-pressed="${R.unit===k}" data-a="ex-unit" data-v="${k}">${n}</button>`).join('')}</div>
    <label class="row muted" style="gap:8px"><input type="checkbox" data-a="ex-tap" ${R.tap?'checked':''} style="width:24px;min-height:24px"> Wait for my tap <span class="fil">Hintayin ang tap ko</span></label></div>
    <div class="fpanel" id="fpanel">${echoPanel(s)}</div>
    <div class="story xs">${s.w.map((w,i)=>`<span class="w${echoClass(s,i)}" data-a="ex-at" data-i="${i}">${esc(w)}</span>${mark(s,i)}`).join(' ')}</div>
    <p class="muted">Tap a phrase to start there. <span class="fil">I-tap ang phrase kung saan mo gustong magsimula.</span></p>`}
  function echoClass(s,i){if(R.at==='ready'||R.at==='done')return '';const [a,b]=units(s)[R.k];return i<a||i>b?'':R.at==='you'?' you':' hl'}
  function echoPanel(s){const n=units(s).length,[a,b]=units(s)[R.k];
    if(R.at==='done')return `<p class="fnow">Galing! Now read it all by yourself, with the same feeling.</p><div class="row"><button class="pri" data-a="ex-play">Echo again</button>${R.unit==='phrase'?'<button data-a="ex-unit" data-v="sentence">Now whole sentences</button>':''}</div>`;
    return `<p class="fnow${R.at==='you'?' you':''}" role="status">${R.at==='listen'?'🔊 Listen':R.at==='you'?'🗣️ Your turn! <span class="fil" style="display:inline">Ikaw naman!</span>':R.at==='pause'?'Paused':'Ready?'} <span class="muted" style="font:400 15px Andika,sans-serif">${R.k+1} of ${n}</span></p>
    <div class="fwait"><i ${R.at==='you'&&!R.tap?`class="go" style="animation-duration:${wait(s,b-a+1)}ms"`:''}></i></div>
    <div class="row">${R.at==='ready'||R.at==='pause'?`<button class="pri" data-a="ex-play">▶ ${R.at==='pause'?'Continue':'Start'}</button>`
      :R.tap&&R.at==='you'?'<button class="pri" data-a="ex-next">I said it. Next</button><button data-a="ex-stop">⏸ Pause</button>':'<button class="pri" data-a="ex-stop">⏸ Pause</button>'}
    <button data-a="ex-again">🔁 Again</button></div>`}
  const wait=(s,n)=>1200+n*(PAUSE[s.lv]||600);
  function echoPaint(){const s=echoStory();document.getElementById('fpanel').innerHTML=echoPanel(s);let first=null;
    document.querySelectorAll('.story.xs .w').forEach((e,i)=>{e.className='w'+echoClass(s,i);if(!first&&e.className!=='w')first=e});if(R.at==='listen')show(first)}
  function echoSay(){const s=echoStory(),[a,b]=units(s)[R.k];R.at='listen';echoPaint();
    talk(s.w.slice(a,b+1).join(' '),{rate:.75},()=>{R.at='you';echoPaint();if(!R.tap)after(wait(s,b-a+1),echoNext)})}
  function echoNext(){if(R.k>=units(echoStory()).length-1){halt();R.at='done';echoPaint();return}R.k++;echoSay()}

  /* ---------- questions, exclamations, dialogue ---------- */
  const SAME=['You found it','He is alive','We are going home'];
  const TIP={
    up:['A yes-or-no question. Let your voice go up at the end.','Itaas ang boses sa dulo.'],
    down:['It has a question word (who, what, where, when, why, how). Say that word strongly. Your voice usually comes down at the end.','Idiin ang question word, tapos ibaba ang boses sa dulo.'],
    strong:['The ! shows strong feeling. What does the speaker feel: joy, fear, surprise? Let us hear it.','Ano ang nararamdaman ng nagsasalita? Iparinig mo.'],
    talk:['The words inside “ ” are what someone said. Say them the way that person would. Use your storytelling voice for the rest.','Palitan ang boses sa loob ng “ ”. Bumalik sa boses ng nagkukuwento pagkatapos.'],
    pair:['Two people are talking. Give each one a different voice.','Dalawa ang nag-uusap. Magkaibang boses ang gamitin.'],
    same:['Same words, but the mark changes your voice: down for . up for ? strong for !','Iisa ang salita, pero iba ang tono sa bawat bantas.']};
  const mix=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  const split=t=>{const w=t.split(/\s+/);return sentences(w).map(([a,b])=>w.slice(a,b+1).join(' '))};
  const plain=t=>t.replace(/^["“”]+|["“”]+$/g,'');
  const GOD=/\b(God|Lord|Jesus)\b/;                                               // His words keep the usual calm voice
  function fromStory(s,k){
    if(k==='d')return split(s.x).filter(t=>wordsIn(t)<=26).map(t=>{const p=dialogue(t);if(!p)return null;
      const teller=p.filter(z=>!z.q).map(z=>z.t).join(' '),same=GOD.test(teller)||/\b(he|she|they|it) (said|asked|told|answered)/i.test(teller);
      return{tip:'talk',parts:p.map(z=>({t:z.q?`“${z.t}”`:z.t,tell:!z.q,o:z.q?{rate:.8,pitch:same?1:1.25}:{rate:.8}}))}}).filter(Boolean);
    return [...split(s.x),...(k==='q'?s.q.map(z=>split(z[0]).pop()):[])].map(t=>{const d=dialogue(t);return plain(d&&d[d.length-1].q?d[d.length-1].t:t)})
      .filter(t=>wordsIn(t)<=16&&(k==='q'?['up','down']:['strong']).includes(ending(t))).map(t=>({tip:ending(t),parts:[{t,o:{rate:.8}}]}))}
  function fromSkit(s,k){const c=castOf(s),part=([r,t])=>({t,who:roleName(s,r),col:colour(s,r),o:c[r]});
    if(k==='d')return s.lines.slice(1).map((l,i)=>[s.lines[i],l]).filter(([a,b])=>a[0]!==b[0]&&![a,b].some(l=>l[0]==='ALL'||/^narrator/i.test(roleName(s,l[0]))||wordsIn(l[1])>18))
      .map(p=>({tip:'pair',parts:p.map(part)}));
    return s.lines.filter(l=>l[0]!=='ALL').flatMap(([r,t])=>split(t).filter(z=>wordsIn(z)>1&&wordsIn(z)<=16&&(k==='q'?['up','down']:['strong']).includes(ending(z)))
      .map(z=>({tip:ending(z),parts:[part([r,z])]})))}
  function items(k,n,lv){
    if(k==='s')return SAME.map(t=>({tip:'same',parts:['.','?','!'].map(m=>({t:t+m,o:{rate:.8,pitch:m==='!'?1.15:1}}))}));
    const s=n&&app.story(n,lv),near=app.skits.filter(z=>app.skitPics[z.id]===n),far=app.skits.filter(z=>z.lv===lv&&!near.includes(z)),seen=new Set();
    return [...(s?mix(fromStory(s,k)).slice(0,4):[]),...mix(near.flatMap(z=>fromSkit(z,k))),...mix(far.flatMap(z=>fromSkit(z,k)))]
      .filter(i=>{const t=i.parts.map(p=>p.t).join('|');return !seen.has(t)&&seen.add(t)}).slice(0,6)}
  function fline(){
    const r=reader();if(!r)return '';const k=V().fk,n=V().fn,lv=lvOf(r.level);
    state('line'+k+n+lv,()=>({list:items(k,n,lv),k:0}));
    const it=R.list[R.k],[en,fil]=KIND[k];
    if(!it)return `<h2 style="font-size:32px;margin:6px 0">Galing!</h2><p style="font-size:20px">You practiced ${R.list.length} ${R.list.length===1?'line':'lines'} out loud.</p>
      <button class="pri wide" data-a="ex-more">Practice more</button><h3 style="font-size:22px;margin-top:20px">Try another</h3>${kinds(n)}`;
    const arrow={up:'↗',down:'↘'};
    return `<h2 style="font-size:30px;margin:6px 0 2px">${en}</h2><p class="muted" style="margin:0 0 8px">${R.k+1} of ${R.list.length} · <i>${fil}</i></p>
    <div class="note">${both(...TIP[it.tip])}</div>
    <div class="card fline">${it.tip==='talk'?`<p>${it.parts.map(p=>`<span class="${p.tell?'tell':''}">${esc(p.t)}</span>`).join(' ')}</p>`
      :it.parts.map(p=>{const a=arrow[ending(p.t)];return `<p>${p.who?`<span class="rchip" style="background:${p.col}">${esc(p.who)}</span> `:''}${esc(p.t)}${a&&it.tip!=='pair'?`<span class="arrow" aria-hidden="true">${a}</span>`:''}</p>`}).join('')}</div>
    <div class="row" style="margin-top:12px">${app.canSpeak()?'<button data-a="ex-hear" style="flex:1 1 140px">🔊 Hear it</button>':''}<button class="pri" data-a="ex-said" style="flex:2 1 180px">I said it. ${R.k<R.list.length-1?'Next':'Finish'}</button></div>
    <p class="muted">Say it two or three times, until it sounds like talking. <span class="fil">Ulitin hanggang parang nakikipag-usap ka na.</span></p>`}
  function hearParts(ps,i){if(i<ps.length)talk(ps[i].t.replace(/[“”]/g,''),ps[i].o,()=>after(250,()=>hearParts(ps,i+1)))}

  /* ---------- skits ---------- */
  const skitBar=s=>app.canSpeak()?`<div class="card" style="margin-top:14px"><b>🎧 Practice my part</b>
    <p class="muted" style="margin:4px 0 10px">The app reads the other parts, each with its own voice, and goes quiet on your lines. <span class="fil">Tatahimik ang app kapag ikaw na ang magbabasa.</span></p>
    <button class="pri" data-a="ex-part" data-v="${s.id}">Open</button></div>`:'';
  function fpart(){
    const s=skitOf(V().fsk);if(!s)return '';
    state('part'+s.id,()=>({cast:castOf(s),mine:new Set(),i:0,at:'ready'}));
    return `<h2 style="font-size:30px;margin:6px 0 2px">${esc(s.t)}</h2><p class="muted" style="margin:0 0 8px">${esc(s.r)}</p>
    <p style="margin:0 0 6px"><b>Tap your part.</b> No part picked: the app reads the whole skit. <span class="fil">I-tap ang part mo. Puwedeng higit sa isa.</span></p>
    <div class="row">${s.roles.map(([k,n])=>`<button class="rchip${R.mine.has(k)?'':' off'}" style="background:${colour(s,k)}" aria-pressed="${R.mine.has(k)}" data-a="ex-role" data-v="${k}">${R.mine.has(k)?'✓ ':''}${esc(n)}</button>`).join('')}</div>
    ${app.canSpeak()?`<div class="fpanel" id="fpanel">${partPanel(s)}</div>`:'<p class="muted">This phone has no reading voice. Ask someone to read the other parts.</p>'}
    <div class="script">${s.lines.map(([k,t],i)=>`<p class="${lineClass(s,i)}"><button class="rchip" style="background:${colour(s,k)}" data-a="ex-from" data-i="${i}" aria-label="${esc(roleName(s,k))}: start from this line">${esc(roleName(s,k))}</button> ${esc(t)}</p>`).join('')}</div>
    <p class="muted">Tap a name to start from that line. <span class="fil">I-tap ang pangalan para doon magsimula.</span></p>`}
  const lineClass=(s,i)=>'ln'+(R.mine.has(s.lines[i][0])?' me':'')+(i===R.i&&!['ready','done'].includes(R.at)?' now':'');
  function partPanel(s){const l=s.lines[R.i],next=s.lines[R.i+1],mine=R.at==='you';
    if(R.at==='done')return '<p class="fnow">Bravo! 👏</p><div class="row"><button class="pri" data-a="ex-go">Start again</button></div>';
    return `<p class="fnow${mine||R.at==='all'?' you':''}" role="status">${mine?'🗣️ Your line! <span class="fil" style="display:inline">Ikaw na!</span>':R.at==='all'?'📣 Everyone together! <span class="fil" style="display:inline">Sabay-sabay!</span>'
      :R.at==='listen'?`🔊 ${esc(roleName(s,l[0]))}${next&&R.mine.has(next[0])?' <span class="muted" style="font:400 15px Andika,sans-serif">You are next. Ikaw ang susunod.</span>':''}`:R.at==='pause'?'Paused':'Ready?'}</p>
    <div class="row">${mine?'<button class="pri" data-a="ex-done1">I said it. Next</button><button data-a="ex-hint">🔊 Hear my line</button>'
      :R.at==='listen'||R.at==='all'?'':`<button class="pri" data-a="ex-go">▶ ${R.at==='pause'?'Continue':'Start'}</button>`}${['ready','pause'].includes(R.at)?'':'<button data-a="ex-stop">⏸ Pause</button>'}</div>`}
  function partPaint(){const s=skitOf(V().fsk);document.getElementById('fpanel').innerHTML=partPanel(s);
    document.querySelectorAll('.script .ln').forEach((e,i)=>{e.className=lineClass(s,i)});show(document.querySelector('.script .ln.now'))}
  function partStep(){const s=skitOf(V().fsk);
    if(R.i>=s.lines.length){halt();R.i=0;R.at='done';partPaint();return}
    const [k,t]=s.lines[R.i];
    if(R.mine.has(k)){halt();R.at='you';partPaint();return}                       // silent until the reader taps
    R.at=k==='ALL'?'all':'listen';partPaint();talk(t,R.cast[k],()=>after(350,()=>{R.i++;partStep()}))}

  /* ---------- buttons ---------- */
  function act(a,b,v){
    if(!a.startsWith('ex-'))return false;
    const n=+b.dataset.n||null,i=+b.dataset.i;
    if(a==='ex-marks'){marksOn=!marksOn;try{localStorage.setItem('dunong-marks',marksOn?'on':'off')}catch(e){}render()}
    else if(a==='ex-open'){halt();go(pre()+'feel',{fn:null})}
    else if(a==='ex-story'){V().fn=n;render()}
    else if(a==='ex-echo'){halt();R=null;go(pre()+'fecho',{fn:n,flv:v})}
    else if(a==='ex-kind'){halt();R=null;if(V().view.endsWith('fline')){Object.assign(V(),{fk:v,fn:n});render();scrollTo(0,0)}else go(pre()+'fline',{fk:v,fn:n})}
    else if(a==='ex-part'){halt();R=null;go(pre()+'fpart',{fsk:v})}
    else if(!live()){render()}                                                    // came back to a screen whose practice had ended
    /* echo */
    else if(a==='ex-unit'){halt();R.unit=v;R.k=0;R.at='ready';render()}
    else if(a==='ex-tap'){R.tap=b.checked;if(R.at==='you'){halt();echoPaint();if(!R.tap)after(1500,echoNext)}}
    else if(a==='ex-play'){if(R.at==='done')R.k=0;echoSay()}
    else if(a==='ex-again')echoSay();
    else if(a==='ex-next')echoNext();
    else if(a==='ex-at'){R.k=units(echoStory()).findIndex(([,e])=>i<=e);echoSay()}
    /* lines */
    else if(a==='ex-hear')hearParts(R.list[R.k].parts,0);
    else if(a==='ex-said'){halt();R.k++;render();scrollTo(0,0)}
    else if(a==='ex-more'){halt();R=null;render();scrollTo(0,0)}
    /* skits */
    else if(a==='ex-role'){halt();if(!R.mine.delete(v))R.mine.add(v);if(['listen','all','you'].includes(R.at))R.at='pause';render()}
    else if(a==='ex-go'){if(R.at==='ready'||R.at==='done')R.i=0;partStep()}
    else if(a==='ex-from'){R.i=i;partStep()}
    else if(a==='ex-done1'){halt();R.i++;partStep()}
    else if(a==='ex-hint'){const [k,t]=skitOf(V().fsk).lines[R.i];talk(t,R.cast[k],()=>{})}
    /* both */
    else if(a==='ex-stop'){halt();R.at='pause';R.mine?partPaint():echoPaint()}
    return true}

  const views={feel,fecho,fline,fpart};
  Object.keys(views).forEach(k=>{views['x'+k]=views[k]});
  return{views,act,mark,bar,link,skitBar}};
