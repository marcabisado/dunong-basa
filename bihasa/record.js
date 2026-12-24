/* Record and hear myself. Recordings are kept on this phone only (their own IndexedDB, 'bihasa-recordings'): never in bg-data,
   the backup file or the church records. Each reader keeps two per lesson and level: the first and the latest.
   For the screens (HTML text; empty when this phone cannot record):
     card(who,lesson,level,{ask})  record a story and hear it beside the model reading. ask: remind the tutor to ask a parent first.
     shelf(who)                    all of a reader's recordings, to play or delete
     forget(...who)                delete everything of these readers. who: 'x:'+learner.id or 'c:'+child.id
   For other features, such as one sentence at a time. Nothing is saved unless keep() is called:
     ok                            can this phone record?
     start({max,onstop})           ask for the microphone and begin. Rejects if it is not allowed. max: seconds.
                                   onstop gets the take however the recording ends, or null if nothing was heard for a second.
     stop()                        end it; resolves to the take {buf,type,secs} or null
     play(take,onend), hush()      play a take (call it from a tap); stop playback and the model reading
     keep({who,lesson,level},take) save it as that reader's latest (or first) recording
   The phone's automatic listening (SpeechRecognition) needs the microphone to itself: do not run both at once. */
BIHASA.recorder=(()=>{
  const ok=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia&&window.MediaRecorder&&window.indexedDB&&window.customElements);
  const MAX=300, LEVELS={lupa:'Lupa',binhi:'Binhi',usbong:'Usbong',bunga:'Bunga'};
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');

  /* ---------- saved recordings: 'info' lists them, 'sound' holds the audio, so a list never loads the audio ---------- */
  let opening=null;
  const open=()=>opening=opening||new Promise((res,rej)=>{const q=indexedDB.open('bihasa-recordings',1);
    q.onupgradeneeded=()=>{q.result.createObjectStore('info',{keyPath:'id',autoIncrement:true}).createIndex('who','who');q.result.createObjectStore('sound')};
    q.onsuccess=()=>{q.result.onversionchange=()=>{q.result.close();opening=null};q.result.onclose=()=>{opening=null};res(q.result)};
    q.onerror=()=>{opening=null;rej(q.error)}});
  /* run fn inside one transaction; what fn passes to done() is the result once everything is safely written */
  const tx=(mode,fn)=>open().then(db=>new Promise((res,rej)=>{const t=db.transaction(['info','sound'],mode);let out;
    t.oncomplete=()=>res(out);t.onabort=t.onerror=()=>rej(t.error);fn(t.objectStore('info'),t.objectStore('sound'),v=>{out=v})}));
  const list=who=>tx('readonly',(info,sound,done)=>{const q=info.index('who').getAll(who);q.onsuccess=()=>done(q.result)});
  const load=r=>r.buf?Promise.resolve(r):tx('readonly',(info,sound,done)=>{const q=sound.get(r.id);q.onsuccess=()=>done(Object.assign({buf:q.result},r))});
  const same=(r,s)=>r.who===s.who&&r.lesson===s.lesson&&r.level===s.level;
  const slot=s=>({who:s.who,lesson:+s.lesson,level:s.level});
  function keep(s,take){s=slot(s);
    return tx('readwrite',(info,sound)=>{
      const q=info.index('who').getAll(s.who);
      q.onsuccess=()=>{q.result.filter(r=>same(r,s)).slice(1).forEach(r=>{info.delete(r.id);sound.delete(r.id)}); // the first one stays
        const add=info.add(Object.assign(s,{secs:take.secs,type:take.type,size:take.buf.byteLength,at:Date.now()}));
        add.onsuccess=()=>sound.put(take.buf,add.result)}}).then(()=>refresh(s.who))}
  const remove=(who,ids)=>tx('readwrite',(info,sound)=>ids.forEach(id=>{info.delete(id);sound.delete(id)})).then(()=>refresh(who));
  const forget=(...whos)=>ok?Promise.all(whos.map(w=>{delete unsaved[w];return list(w).then(rs=>remove(w,rs.map(r=>r.id)))})).catch(()=>{}):Promise.resolve();

  /* ---------- microphone ---------- */
  let rec=null; // the recording now running: {mr,stream,t0,ended}
  let asking=false;
  async function start(o){
    o=o||{};if(rec||asking)throw new Error('busy');
    hush();asking=true;let stream;
    try{stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}})}finally{asking=false}
    const free=()=>stream.getTracks().forEach(t=>t.stop());
    try{
      const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
      const mr=new MediaRecorder(stream,Object.assign({audioBitsPerSecond:32000},type?{mimeType:type}:{})),parts=[];
      const me={mr,t0:performance.now()};
      me.ended=new Promise(res=>{
        mr.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
        mr.onstop=async()=>{ // also runs when a phone call or the system takes the microphone
          const secs=(performance.now()-me.t0)/1000;clearTimeout(me.limit);free();if(rec===me)rec=null;
          let take=null;try{const b=new Blob(parts,{type:mr.mimeType||type||''});if(b.size&&secs>=1)take={buf:await b.arrayBuffer(),type:b.type,secs}}catch(e){}
          res(take);if(o.onstop)o.onstop(take)}});
      mr.start();rec=me;me.limit=setTimeout(stop,(o.max||MAX)*1000);
    }catch(e){free();throw e}}
  function stop(){const r=rec;if(!r)return Promise.resolve(null);if(r.mr.state!=='inactive')r.mr.stop();return r.ended}
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();quiet();draw()}});

  /* ---------- playback ---------- */
  const SILENCE='data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
  let player=null,url=null,turn=0;
  /* iPhones play sound only from a tap. Starting the player inside the tap lets it play later, after loading or after the model. */
  function unlock(){player=player||new Audio();player.onended=player.onerror=null;player.src=SILENCE;const p=player.play();if(p)p.catch(()=>{})}
  function hush(){turn++;if(player){player.onended=player.onerror=null;player.pause()}if(url){URL.revokeObjectURL(url);url=null}BIHASA.audio.stop()}
  function sound(take,onend){
    const mine=turn,end=()=>{if(mine===turn){hush();if(onend)onend()}};
    url=URL.createObjectURL(new Blob([take.buf],{type:take.type}));player.onended=player.onerror=end;player.src=url;player.play().catch(end)}
  function play(take,onend){hush();unlock();sound(take,onend)}
  /* the model reading: line by line, the same lines as the Listen step, so the same recorded clips are used */
  const storyOf=s=>BIHASA.stories.find(z=>z.n===s.lesson&&z.lv===s.level);
  function model(story,onend){
    const w=story.x.split(/\s+/),lines=[];let a=0;
    w.forEach((t,i)=>{if(/[.!?]["”']?$/.test(t)||i===w.length-1){lines.push([a,i]);a=i+1}});
    const mine=turn;let k=0;
    const next=()=>{if(mine!==turn)return;if(k>=lines.length){mark(null);onend();return}
      const [from,to]=lines[k++];mark([from,to]);BIHASA.audio.say(w.slice(from,to+1).join(' '),{rate:0.8,onend:()=>setTimeout(next,150)})};
    next()}
  const mark=r=>document.querySelectorAll('.story.xs .w').forEach(e=>{const i=+e.dataset.x;e.classList.toggle('hl',!!r&&i>=r[0]&&i<=r[1])});

  /* ---------- the card and the shelf ----------
     The app redraws whole screens, so what is happening lives here and not in the elements. */
  const shown=new Set(), saved={}, unsaved={};
  let now=null;   // {do:'ask'|'rec'|'save'|'play', key, what}
  let note=null;  // {key, text, good}  good: only shown on the card, right after recording
  let sure=null;  // the delete button tapped once
  const keyOf=s=>[s.who,s.lesson,s.level].join('|');
  const draw=()=>shown.forEach(e=>e.draw());
  const refresh=who=>list(who).then(rs=>{saved[who]=rs},()=>{saved[who]=saved[who]||[]}).then(draw);
  const of=s=>{const rs=(saved[s.who]||[]).filter(r=>same(r,s)),u=unsaved[s.who];return u&&same(u,s)?[...rs.slice(0,1),u]:rs};
  function quiet(){if(now&&now.do==='play'){now=null;hush();mark(null)}}
  /* a tap anywhere else (a word to hear, another button) ends our playback first, so two voices never overlap */
  document.addEventListener('click',e=>{if(now&&now.do==='play'&&!e.target.closest('bihasa-recorder,bihasa-recordings')){quiet();draw()}},true);

  async function record(s){
    const key=keyOf(s);quiet();note=null;now={do:'ask',key};draw();
    try{await start({onstop:take=>finish(s,take)});
      if(!isShown(key)){stop();return}
      now={do:'rec',key};draw()}
    catch(e){now=null;const no=e.name==='NotAllowedError'||e.name==='SecurityError';
      note={key,text:no?'The microphone is not allowed yet. Tap the lock or settings icon beside the web address, allow the microphone, then try again. <span class="fil">Payagan muna ang microphone sa settings ng browser.</span>'
        :e.name==='NotFoundError'?'No microphone was found on this device.':'The microphone could not start. Close other apps that use it, then try again. <span class="fil">Baka ginagamit ito ng ibang app.</span>'};draw()}}
  async function finish(s,take){
    const key=keyOf(s);
    if(!take){now=null;note={key,text:'That was too short, so it was not saved. Tap Record and read the story out loud.'};draw();return}
    now={do:'save',key};draw();
    try{await keep(s,take);delete unsaved[s.who];note={key,good:true,text:'Saved on this phone. Now listen to yourself! <span class="fil">Pakinggan mo ang sarili mo.</span>'}}
    catch(e){unsaved[s.who]=Object.assign({at:Date.now(),id:'new'},s,take);
      note={key,text:'This phone has no space left, so this recording was not saved. You can still listen to it now.'}}
    now=null;draw()}
  function listen(s,what,r){
    const key=keyOf(s);if(now&&now.do==='play'&&now.key===key&&now.what===what){quiet();draw();return}
    quiet();hush();note=null;now={do:'play',key,what};const me=now,mine=turn;
    const end=()=>{if(now===me){now=null;draw()}};
    const own=()=>load(r).then(t=>{if(mine===turn)sound(t,end)}).catch(()=>{if(now===me){note={key,text:'This recording could not be opened.'};end()}});
    if(what!=='model')unlock();
    if(what==='model'||what==='both')model(storyOf(s),what==='both'?own:end);else own();draw()}
  const isShown=key=>[...shown].some(e=>e.keys().includes(key));
  /* the reader left the screen: keep what was read so far, and stop any sound */
  const left=()=>setTimeout(()=>{if(!now||isShown(now.key))return;if(now.do==='rec')stop();else if(now.do==='play')quiet()},0);

  const CSS=`bihasa-recorder,bihasa-recordings{display:block}.rk{margin:14px 0}.rk .row{margin-top:10px}.rk h3{font-size:22px}
.rk .go{font-size:19px;min-height:56px;flex:1 1 220px}.rk .go.on{background:var(--red);border-color:var(--red);color:#fff}
.rk .dot{display:inline-block;width:14px;height:14px;border-radius:50%;background:currentColor;margin-right:8px;vertical-align:-1px}
.rk .on .dot{border-radius:3px;animation:rkb 1.2s infinite}@keyframes rkb{50%{opacity:.35}}@media(prefers-reduced-motion:reduce){.rk .on .dot{animation:none}}
.rk .it{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}.rk .it .p{flex:1 1 200px;text-align:left;background:var(--bg)}
.rk .p small{color:var(--soft);display:block}.rk .p.on{border-color:var(--pri);outline:3px solid var(--band)}.rk .del.ask{border-color:var(--red);color:var(--red);font-weight:700}`;
  const styled=()=>{if(!document.getElementById('rkcss')){const c=document.createElement('style');c.id='rkcss';c.textContent=CSS;document.head.append(c)}};
  const day=at=>new Date(at).toLocaleDateString('en-PH',{month:'short',day:'numeric'});
  function row(s,r,what,name){
    const on=now&&now.do==='play'&&now.key===keyOf(s)&&now.what===what,busy=now&&now.do!=='play',d=sure===r.id;
    return `<div class="it"><button class="p${on?' on':''}" data-r="play" data-w="${what}" data-id="${r.id}" ${busy?'disabled':''}>${on?'⏸ Stop':'▶ '+name}<small>${mmss(r.secs)} · ${day(r.at)}${r.id==='new'?' · not saved':''}</small></button>
      <button class="ghost del${d?' ask':''}" data-r="del" data-id="${r.id}" ${busy?'disabled':''} aria-label="${d?'Tap again to delete':'Delete'} ${name.toLowerCase()}">${d?'Tap again to delete':'🗑 Delete'}</button></div>`}
  const rows=s=>of(s).map((r,i)=>row(s,r,i?'latest':'first',i?'My latest recording':'My first recording')).join('');

  class Part extends (window.HTMLElement||Object){
    connectedCallback(){styled();shown.add(this);this.who=this.getAttribute('who');
      if(!this.onclick)this.onclick=e=>{const b=e.target.closest('[data-r]');if(b)this.act(b.dataset.r,b)};
      if(saved[this.who])this.draw();else refresh(this.who)}
    disconnectedCallback(){shown.delete(this);left()}
    draw(){const f=this.contains(document.activeElement)?document.activeElement.dataset:null,html=this.html();
      if(html===this.last)return;this.innerHTML=this.last=html;
      if(f&&f.r){const b=[...this.querySelectorAll('[data-r]')].find(e=>e.dataset.r===f.r&&e.dataset.id===f.id&&e.dataset.w===f.w);if(b)b.focus()}}
    act(a,b){
      if(a==='del'||a==='all'){const id=a==='all'?'all':b.dataset.id==='new'?'new':+b.dataset.id;
        if(sure!==id){sure=id;draw();return}
        sure=null;quiet();note=null;
        if(id==='new'){delete unsaved[this.who];draw();return}
        if(id==='all')delete unsaved[this.who];
        remove(this.who,id==='all'?(saved[this.who]||[]).map(r=>r.id):[id]).catch(()=>{note={key:this.keys()[0],text:'It could not be deleted. Please try again.'};draw()});return}
      sure=null;
      if(a==='play'){const id=b.dataset.id,r=[...(saved[this.who]||[]),unsaved[this.who]].find(z=>z&&String(z.id)===id);if(r)listen(slot(r),b.dataset.w,r)}
      else this.more(a)}
  }
  class Recorder extends Part{
    get story(){return slot({who:this.who,lesson:this.getAttribute('lesson'),level:this.getAttribute('level')})}
    keys(){return[keyOf(this.story)]}
    more(a){const s=this.story;if(a==='rec'){if(now&&now.do==='rec')stop();else if(!now||now.do==='play')record(s)}
      else if(a==='model')listen(s,'model');else if(a==='both'){const rs=of(s);listen(s,'both',rs[rs.length-1])}}
    html(){
      const s=this.story,key=keyOf(s),rs=of(s),mine=now&&now.key===key?now:null,on=mine&&mine.do==='rec',busy=now&&now.do!=='play',speaks='speechSynthesis' in window&&storyOf(s);
      if(on&&!this.clock)this.clock=setInterval(()=>{const c=this.querySelector('.t');if(!rec||!shown.has(this)){clearInterval(this.clock);this.clock=null}else if(c)c.textContent=mmss((performance.now()-rec.t0)/1000)},250);
      const btn=(what,name)=>{const p=mine&&mine.do==='play'&&mine.what===what;return `<button class="p${p?' on':''}" data-r="${what}" ${busy?'disabled':''}>${p?'⏸ Stop':name}</button>`};
      return `<div class="card rk"><h3>Record and hear yourself</h3><span class="fil">I-record ang pagbasa mo, tapos pakinggan.</span>
      ${this.hasAttribute('ask')&&!rs.length?'<p class="muted" style="margin:8px 0 0"><b>For the tutor:</b> ask a parent or guardian before recording a child.</p>':''}
      <div class="row"><button class="pri go${on?' on':''}" data-r="rec" ${mine&&(mine.do==='ask'||mine.do==='save')?'disabled':''}><span class="dot"></span>${on?`Stop recording <span class="t">${mmss(rec?(performance.now()-rec.t0)/1000:0)}</span>`:mine&&mine.do==='ask'?'Waiting for the microphone…':mine&&mine.do==='save'?'Saving…':rs.length?'Record again':'Record my reading'}</button></div>
      <div role="status">${on?'<p class="muted" style="margin:8px 0 0">Read the story out loud, then tap Stop. <span class="fil">Basahin nang malakas, tapos i-tap ang Stop.</span></p>':note&&note.key===key?`<div class="note">${note.text}</div>`:''}</div>
      ${rows(s)}
      ${speaks&&!on?`<div class="it">${btn('model','🔊 Model reading')}${rs.length?btn('both','🔊 Model, then me'):''}</div>`:''}
      <p class="muted" style="margin:10px 0 0">${rs.length>1?'Recording again replaces your latest. Your first stays. ':''}Recordings stay on this phone. They are not sent to anyone.</p></div>`}
  }
  class Recordings extends Part{
    slots(){const m=new Map();[...(saved[this.who]||[]),...(unsaved[this.who]?[unsaved[this.who]]:[])].forEach(r=>m.set(keyOf(r),slot(r)));return[...m.values()].sort((a,b)=>a.lesson-b.lesson)}
    keys(){return this.slots().map(keyOf)}
    more(a){if(a==='open'){this.open=!this.open;this.draw()}}
    html(){
      const ss=this.slots();if(!ss.length)return '';const n=(saved[this.who]||[]).length,mb=(saved[this.who]||[]).reduce((m,r)=>m+r.size,0)/1048576,k=note&&!note.good&&this.keys().includes(note.key);
      return `<div class="card rk"><button class="link" data-r="open" aria-expanded="${!!this.open}"><b>🎙 Voice recordings (${n})</b> ${this.open?'▴':'▾'}</button>
      ${this.open?`${k?`<div class="note" role="status">${note.text}</div>`:''}${ss.map(s=>{const st=storyOf(s);return `<div style="margin-top:14px"><b>Lesson ${s.lesson}${st?': '+esc(st.t):''}</b> <span class="muted">${LEVELS[s.level]||''}</span>${rows(s)}</div>`}).join('')}
      <p class="muted" style="margin:14px 0 8px">These use ${mb<0.1?'less than 0.1':mb.toFixed(1)} MB on this phone. They are not sent to anyone and are not in the backup file.</p>
      <button class="ghost del${sure==='all'?' ask':''}" data-r="all">${sure==='all'?'Tap again to delete all recordings':'🗑 Delete all recordings'}</button>`:''}</div>`}
  }
  if(ok){customElements.define('bihasa-recorder',Recorder);customElements.define('bihasa-recordings',Recordings)}
  const card=(who,lesson,level,o)=>ok?`<bihasa-recorder who="${esc(who)}" lesson="${+lesson}" level="${esc(level)}"${o&&o.ask?' ask':''}></bihasa-recorder>`:'';
  const shelf=who=>ok?`<bihasa-recordings who="${esc(who)}"></bihasa-recordings>`:'';
  return{ok,card,shelf,forget,start,stop,play,hush,keep}})();
