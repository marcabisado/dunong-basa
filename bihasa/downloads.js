/* Saving the recorded audio on the phone, one month at a time. The app works fully without it.
   index.html puts BIHASA.downloads.card() on a page. The rest happens here: the card fills itself in and handles its own buttons.
   Clips are kept in their own cache, 'dunong-audio', which app updates leave alone. A download that stops halfway goes on
   from where it stopped. Clips that a newer recording replaced are removed at the next download. */
BIHASA.downloads=(()=>{
  const A=BIHASA.audio,NAMES=['In the Beginning','God’s Promise','From Prison to Palace','Out of Egypt','Into the Land','Faithful Hearts','Kings and Prophets','Courage in Hard Places','God Keeps His Promise','Follow Me','Stories Jesus Told','Jesus Saves'];
  const MB=b=>(b/1e6).toFixed(b<1e6?1:0)+' MB',url=f=>new URL(A.DIR+f,location.origin).href;
  const key=p=>p.set?p.month+p.set:p.month; // 1, 2... or '1fil' for the Filipino stories of month 1
  const pack=m=>A.packs().find(p=>key(p)===m),months=()=>A.packs().filter(p=>p.month>0).sort((a,b)=>(a.set?1:0)-(b.set?1:0)||a.month-b.month);
  const letters=()=>[...new Set(['en','fil'].flatMap(l=>Object.values(BIHASA.clips[l]).map(c=>c.f)))]; // letter sounds and pantig
  const wanted=m=>m==='letters'?letters():[...new Set([...(pack(0)?A.files(pack(0)):[]),...A.files(pack(m))])];
  let busy=null,ask=null,note='',shown=0;
  const all=()=>new Set([...A.packs().flatMap(A.files),...letters()]);
  const saved=async()=>new Set((await(await caches.open(A.CACHE)).keys()).map(r=>r.url));

  const card=()=>'caches' in window&&(months().length||letters().length)?`<details class="card" id="dlcard" ${busy?"open":""} style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">🔊 Save the audio for offline <span class="fil">I-save ang audio sa phone</span></summary><div id="dlbody"></div></details>`:'';
  async function draw(){
    const mine=++shown,have=await saved().catch(()=>new Set());
    const el=document.getElementById('dlbody');if(!el||mine!==shown)return;
    const row=(m,title,size)=>{const w=wanted(m),n=w.filter(f=>have.has(url(f))).length,on=busy&&busy.m===m,full=n===w.length;
      return `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding:10px 0;margin:0"><span style="flex:1"><b>${title}</b><br><span class="muted" ${on?'id="dlnow"':''}>${on?`Saving ${Math.floor(n/w.length*100)}%`:full?'✓ Saved on this phone':n?`${Math.floor(n/w.length*100)}% saved${size?` of ${size}`:''}`:size}</span></span>
      ${on?'<button data-dl="stop">Stop</button>':full?`<button class="ghost" data-dl="del" data-m="${m}">${ask===String(m)?'Tap again to delete':'Delete'}</button>`:`<button data-dl="get" data-m="${m}" ${busy?'disabled':''}>${n?'Continue':'Save'}</button>`}</div>`};
    el.innerHTML=`<p class="muted">Clear recorded voices for the stories. Use Wi-Fi if you can. Without them, the phone’s own voice reads when you are offline. <span class="fil">Gumagana pa rin ang app kahit hindi ito i-save.</span></p>
      ${letters().length?row('letters','Letters and pantig',''):''}${months().map(p=>row(key(p),`Month ${p.month}: ${p.set?'Filipino stories':NAMES[p.month-1]}`,MB(p.bytes+(pack(0)?pack(0).bytes:0)))).join('')}
      ${note?`<div class="note" role="status">${note}</div>`:''}`}

  async function get(m){
    const mine=busy={m};note='';ask=null;draw();
    try{const c=await caches.open(A.CACHE),keep=new Set([...all()].map(url));
      for(const r of await c.keys())if(!keep.has(r.url))await c.delete(r);
      const have=await saved(),todo=wanted(m).filter(f=>!have.has(url(f)));let bad=0,n=0;
      const total=wanted(m).length;
      const count=()=>{const el=document.getElementById('dlnow');if(el)el.textContent=`Saving ${Math.floor((total-todo.length)/total*100)}%`}; // only the number: a redraw would swallow a tap on Stop
      const work=async()=>{while(todo.length&&busy===mine&&bad<4){const f=todo.shift();
        try{await A.save(f);bad=0}catch(e){bad++;todo.push(f);await new Promise(r=>setTimeout(r,800*bad))}
        if(++n%8===0)count()}};
      await Promise.all([work(),work(),work(),work()]);
      if(busy===mine){const now=await saved(),left=wanted(m).filter(f=>!now.has(url(f))).length;
        if(left)note=navigator.onLine&&!todo.length?'This phone may be full. Free some space, then tap Continue.':'The internet stopped. What was saved is kept. Tap Continue when it is back.'}
    }catch(e){if(busy===mine)note='This phone could not save the audio.'}
    if(busy===mine)busy=null;draw()}
  async function del(m){
    const others=new Set((await Promise.all([...months().map(key),...(letters().length?['letters']:[])].filter(k=>String(k)!==String(m)).map(async k=>{const have=await saved();return wanted(k).every(f=>have.has(url(f)))?wanted(k):[]}))).flat());
    const c=await caches.open(A.CACHE);for(const f of wanted(m))if(!others.has(f))await c.delete(url(f)); // keep what another saved month also uses
    ask=null;draw()}
  document.addEventListener('toggle',e=>{if(e.target.id==='dlcard'&&e.target.open)draw()},true);
  document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-dl]');if(!b)return;
    const a=b.dataset.dl,m=+b.dataset.m||b.dataset.m;
    if(a==='get'&&!busy)get(m);else if(a==='stop'){busy=null;draw()}
    else if(a==='del'){if(ask===String(m))del(m);else{ask=String(m);draw()}}});
  return{card}})();
