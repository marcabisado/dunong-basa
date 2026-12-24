/* Filipino versions of the stories (stories-fil/): the English | Filipino switch and the Filipino reading itself.
   Kept apart from the English readings: results go in their own list, data.fil, and never touch levels, mastery, stars, goals,
   words per minute or church records. The clock is not used. A second reading is compared only with the reader's own first one.
     data.fil: [{id,date,who:'x:<learner id>' or 'c:<child id>',lesson,level,read,errors,q}]

   index.html calls BIHASA.filipino(app) once and uses what it returns:
     views              screens for render(): fil (tutor), xfil (self-learner)
     act(a,b,v)         handles data-a="fl-..." buttons; true when it did
     sw(n,lv)           the English | Filipino switch on an English story; '' when that story has no Filipino version
     shelf(numbers)     the learner page's card with the Filipino stories among these lessons
     teach(n,lv)        the Filipino text on the tutor's lesson page
     restore(backup)    add the Filipino readings from a backup file
     forget(...who)     delete these readers' Filipino readings (the caller saves) */
BIHASA.filipino=app=>{
  const {esc,go,render}=app,FIL='fil-PH',sentences=BIHASA.phrasing.sentences,ST=BIHASA.storiesFil||[];
  ST.forEach(s=>{s.w=s.x.split(/\s+/)});
  const V=()=>app.view(),isX=()=>V().view[0]==='x',list=()=>Array.isArray(app.data().fil)?app.data().fil:[];
  const find=(n,lv)=>ST.find(s=>s.n===n&&s.lv===lv);
  const who=()=>{const o=isX()?app.learner():app.child();return o?(isX()?'x:':'c:')+o.id:null};
  const past=(w,n,lv)=>list().filter(r=>r.who===w&&r.lesson===n&&r.level===lv);
  const both=(en,fil)=>`${esc(en)}<span class="fil">${esc(fil)}</span>`;
  const line=(s,[a,b])=>s.w.slice(a,b+1).join(' ');
  const hear=s=>app.canSpeak()&&BIHASA.audio.has(line(s,sentences(s.w)[0]),FIL); // no Filipino voice or recording: no listening buttons

  /* ---------- one reading, kept while its screen is open ---------- */
  let R=null;
  function state(s){const w=who(),key=[V().view,w,s.n,s.lv].join();
    if(!R||R.key!==key)R={key,who:w,s,step:'words',err:new Set(),play:null,
      quiz:s.mc.map(c=>({o:app.shuffle(c.map((t,i)=>[t,i===0])),a:null})),right:s.q.map(()=>null),res:null};
    return R}
  const steps=s=>['words',...(hear(s)?['listen']:[]),'practice','read','quiz','talk'];
  function hush(){if(R)R.play=null;app.stop()}

  const words=(s,act,o)=>`<div class="story xs">${s.w.map((w,i)=>`<span class="w${o&&o.err&&o.err.has(i)?' e':''}${o&&o.hl&&i>=o.hl[0]&&i<=o.hl[1]?' hl':''}"${act?` data-a="${act}" data-v="${i}"`:''}>${esc(w)}</span>`).join(' ')}</div>`;
  const next=(dis,t)=>`<button class="pri wide" data-a="fl-next" ${dis?'disabled':''}>${t||'Next'}</button>`;
  function head(s,title,en,fil){const st=steps(s),k=st.indexOf(R.step);
    return `<div class="row" style="justify-content:space-between"><button class="ghost" data-a="fl-out">← Stop for now</button><span class="muted">Lesson ${s.n} · Filipino</span></div>
    ${V().fsw&&k===0?seg('fil'):''}
    <div class="dots" aria-label="Step ${k+1} of ${st.length}">${st.map((_,i)=>`<i class="${i<k?'d':i===k?'c':''}"></i>`).join('')}</div>
    <p class="muted" style="margin:0"><b>${esc(s.t)}</b> · ${esc(s.r)}</p>
    <h2 style="font-size:30px;margin:4px 0 2px">${title}</h2><p class="muted" style="margin:0 0 12px">${both(en,fil)}</p>`}

  function screen(){
    const s=find(V().n,V().flv);if(!s||!who())return '<p>This story is not in Filipino yet.</p>';
    const r=state(s),h=hear(s);if(r.step==='listen'&&!h)r.step='practice';
    if(r.step==='words')return `${head(s,'Words to know',h?'Tap each word to hear it.':'Read each word and what it means.',h?'I-tap ang bawat salita para marinig.':'Basahin ang bawat salita at ang kahulugan nito.')}
      <div class="vocab big3">${s.v.map(([w,m])=>h?`<button data-a="fl-say" data-v="${esc(w)}" data-m="${esc(m)}"><b>${esc(w)}</b><small>${esc(m)}</small></button>`:`<div class="card"><b>${esc(w)}</b><br><small>${esc(m)}</small></div>`).join('')}</div>${next()}`;
    if(r.step==='listen')return `${head(s,'Listen','Listen to the story. Follow each line with your finger.','Makinig at sundan ng daliri ang bawat linya.')}
      ${app.pic(s.n)}<div class="row"><button class="pri" data-a="fl-play">${r.play?'⏸ Stop':'▶ Play the story'}</button>${BIHASA.audio.paceBar(s.n,s.lv,FIL)}</div>${words(s,null,{hl:r.play})}${next()}`;
    if(r.step==='practice')return `${head(s,'Practice',h?'Read the story out loud. Tap a word you don’t know to hear it.':'Read the story out loud. Take your time.',h?'Basahin nang malakas. I-tap ang salitang hindi mo alam.':'Basahin nang malakas. Hindi kailangang magmadali.')}
      ${words(s,h?'fl-word':null)}${next()}`;
    if(r.step==='read')return `${head(s,'Read the story',isX()?'Read the whole story out loud. Then tap any word you could not read.':'Let the reader read the whole story. Tap each word that is missed or skipped.',isX()?'Basahin ang buong kuwento. Pagkatapos, i-tap ang salitang hindi mo nabasa.':'I-tap ang bawat salitang mali o nilaktawan.')}
      ${words(s,'fl-miss',{err:r.err})}<p class="muted">${s.w.length} words · ${r.err.size} not read. Tap again to undo. There is no timer.</p>${next(false,'I finished reading')}`;
    if(r.step==='quiz')return isX()?`${head(s,'Questions','Tap the best answer. Try not to look back at the story.','I-tap ang pinakamagandang sagot.')}
      ${s.q.map(([q],i)=>{const z=r.quiz[i];return `<div class="mcq"><p>${i+1}. ${esc(q)} ${h?`<button class="ghost spk" data-a="fl-say" data-v="${esc(q)}" data-c="${esc(JSON.stringify(z.o.map(o=>o[0])))}" aria-label="Hear the question">🔊</button>`:''}</p>
        <div class="choices col">${z.o.map(([t,ok],j)=>`<button class="${z.a==null?'':ok?'y':z.a===j?'n':''}" data-a="fl-ans" data-n="${i}" data-v="${j}" ${z.a!=null?'disabled':''}>${esc(t)}</button>`).join('')}</div>
        ${z.a!=null&&!z.o[z.a][1]?`<p class="muted">The best answer is: <b>${esc(z.o.find(o=>o[1])[0])}</b></p>`:''}</div>`}).join('')}${next(r.quiz.some(z=>z.a==null))}`
      :`${head(s,'Questions','Ask without letting the reader look back at the story.','Itanong nang hindi tumitingin sa kuwento.')}
      ${s.q.map(([q,ans],i)=>`<div class="q"><p>${i+1}. ${esc(q)}<span class="ans">Answer: ${esc(ans)}</span></p>
        <button class="${r.right[i]===1?'on y':''}" data-a="fl-mark" data-n="${i}" data-v="1">✓ Right</button><button class="${r.right[i]===0?'on n':''}" data-a="fl-mark" data-n="${i}" data-v="0">✗ Not yet</button></div>`).join('')}${next(r.right.includes(null))}`;
    if(r.step==='talk')return `${head(s,'Talk about it','Think about this, or talk about it with someone.','Pag-isipan ito, o pag-usapan ninyo.')}
      <div class="card" style="font-size:22px">${esc(s.k)}${h?` <button class="ghost spk" data-a="fl-say" data-v="${esc(s.k)}" aria-label="Hear the question">🔊</button>`:''}</div>${next(false,'Finish')}`;
    return done(s,r)}

  function done(s,r){const o=r.res,first=past(r.who,s.n,s.lv)[0],again=first&&first.id!==o.id,ok=x=>x.read-x.errors,d=again?ok(o)-ok(first):0;
    return `<h2 style="font-size:34px;text-align:center">Galing! Nabasa mo ang ${esc(s.t)}!</h2>
    <div class="big"><div><b>${ok(o)} of ${o.read}</b>words read</div><div><b>${o.q}/3</b>questions</div></div>
    ${again?`<div class="note">${d>0?`You read <b>${d} more word${d===1?'':'s'}</b> right than your first time with this story in Filipino. <span class="fil">Mas magaling ka na!</span>`:d===0&&!o.errors?'You read every word right again. <span class="fil">Ang husay!</span>':'Every reading makes you stronger. <span class="fil">Kaya mo ’yan!</span>'}</div>`:''}
    <p class="muted">Saved as a Filipino reading. It does not change the English level or goals.</p>
    <button class="pri wide" data-a="fl-out">${V().fsw?'Back to the English story':'Back to my page'}</button>`}

  /* ---------- actions ---------- */
  function finishQuiz(r){const s=r.s,q=isX()?r.quiz.filter(z=>z.o[z.a][1]).length:r.right.filter(x=>x===1).length,d=app.data();
    r.res={id:app.uid(),date:app.today(),who:r.who,lesson:s.n,level:s.lv,read:s.w.length,errors:r.err.size,q};
    if(!Array.isArray(d.fil))d.fil=[];d.fil.push(r.res);app.save()}
  function play(r){const se=sentences(r.s.w);let k=0;const mine=r.token={};
    const go1=()=>{if(R!==r||r.token!==mine||!r.play)return;
      if(!document.querySelector('[data-a="fl-play"]')){r.play=null;return} // the reader has left this screen
      if(k>=se.length){r.play=null;render();return}
      const [a]=r.play=se[k],text=line(r.s,se[k++]);render();
      app.say(text,{lang:FIL,rate:0.8,onend:go1,onboundary:e=>{if(e.name&&e.name!=='word')return;const at=a+text.slice(0,e.charIndex).split(' ').length-1;
        document.querySelectorAll('.story.xs .w').forEach((el,i)=>el.classList.toggle('cur',i===at))}})};
    r.play=se[0];go1()}
  const wordOf=w=>w.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$/g,'');
  function act(a,b,v){
    if(!a.startsWith('fl-')){if(R&&R.play)hush();return false}
    if(a==='fl-open'){hush();R=null;go(isX()?'xfil':'fil',{n:+b.dataset.n,flv:b.dataset.lv,fsw:!!b.dataset.sw});return true}
    const r=R;if(!r)return true;
    if(a==='fl-out'){hush();R=null;app.back()}
    else if(a==='fl-say'){const all=[v,...(b.dataset.c?JSON.parse(b.dataset.c):b.dataset.m?[b.dataset.m]:[])]; // a question and its choices, a word and its meaning
      if(all.length>1&&all.every(t=>BIHASA.audio.recorded(t,FIL)))BIHASA.audio.list(all,{lang:FIL});else app.say(v,{lang:FIL,rate:0.7})}
    else if(a==='fl-word')app.say(wordOf(r.s.w[+v]),{lang:FIL,rate:0.7});
    else if(a==='fl-play'){if(r.play){hush();render()}else play(r)}
    else if(a==='fl-miss'){const i=+v;if(!r.err.delete(i))r.err.add(i);render()}
    else if(a==='fl-ans'){r.quiz[+b.dataset.n].a=+v;render()}
    else if(a==='fl-mark'){r.right[+b.dataset.n]=+v;render()}
    else if(a==='fl-next'){hush();const st=steps(r.s);if(r.step==='quiz'&&!r.res)finishQuiz(r);
      r.step=st[st.indexOf(r.step)+1]||'done';render();scrollTo(0,0)}
    return true}

  /* ---------- the ways in ---------- */
  const seg=(on,n,lv,read)=>`<div class="seg" role="group" aria-label="Language of the story" style="margin:10px 0"><button class="${on==='en'?'on':''}" aria-pressed="${on==='en'}" ${on==='en'?'':'data-a="fl-out"'}>English</button><button class="${on==='fil'?'on':''}" aria-pressed="${on==='fil'}" ${on==='fil'?'':`data-a="fl-open" data-n="${n}" data-lv="${lv}" data-sw="1"`}>Filipino${read?' ✓':''}</button></div>`;
  const sw=(n,lv)=>find(n,lv)&&who()?seg('en',n,lv,past(who(),n,lv).length):'';
  function shelf(ns){const x=app.learner(),lv=x&&x.level,have=ns.map(n=>find(n,lv)).filter(Boolean);if(!have.length)return '';
    return `<div class="card" style="margin-top:14px"><b>Stories in Filipino</b><p class="muted" style="margin:4px 0 10px">${both('The same Bible stories, with no timer.','Basahin ang kuwento sa Filipino.')}</p>
    <div class="row">${have.map(s=>`<button data-a="fl-open" data-n="${s.n}" data-lv="${s.lv}">${esc(s.t)}${past('x:'+x.id,s.n,lv).length?' ✓':''}</button>`).join('')}</div></div>`}
  function teach(n,lv){const s=find(n,lv);return s?`<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700">Filipino: ${esc(s.t)}</summary><p style="font-size:19px;margin:8px 0">${esc(s.x)}</p>
    <p class="muted" style="margin:0">${s.w.length} words · Words to know: ${s.v.map(v=>`${esc(v[0])} (${esc(v[1])})`).join(', ')}</p>
    <ol class="muted" style="margin:8px 0 0;padding-left:22px">${s.q.map(q=>`<li>${esc(q[0])} <i>(${esc(q[1])})</i></li>`).join('')}</ol><p class="muted" style="margin:6px 0 0"><b>Pag-usapan:</b> ${esc(s.k)}</p></details>`:''}
  function restore(d){if(!Array.isArray(d.fil))return;const mine=app.data(),ids=new Set(list().map(r=>r.id));
    mine.fil=[...list(),...d.fil.filter(r=>r&&r.id&&r.who&&!ids.has(r.id))].sort((a,b)=>String(a.date).localeCompare(String(b.date)))}
  function forget(...w){if(list().length)app.data().fil=list().filter(r=>!w.includes(r.who))}
  return{views:{fil:screen,xfil:screen},act,sw,shelf,teach,restore,forget}};
