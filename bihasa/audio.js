/* All speech in Bihasa goes through here: the recorded clip if there is one (audio/*.js), or else the phone's own voice.
     say(text,{lang,rate,pitch,voice,alt,onend,onboundary})
                         lang: 'en-US' (default) or 'fil-PH'. rate, pitch, voice: for the phone's voice only.
                         alt: what the phone's voice says instead of text, for a clip whose text is only a name (letter sounds).
                         onboundary gets {name:'word',charIndex} as each word starts.
     list(texts,o)       say one after another
     stop()              silence everything
     has(text,lang)      can this be spoken in this language: a clip, or a phone voice for it
     recorded(text,lang) is there a clip for it
     paceBar(n,level,lang)  the Slow | Natural buttons, for a story that has recordings; '' for one that has none
     files, save, CACHE  for downloads.js: the clips of a month, and keeping one on the phone
   Any part of a recorded story (a sentence, a phrase) is played out of the story's own recording, so new ways of reading need no new clips. */
BIHASA.audio=(()=>{
  const DIR='/bihasa/audio/',CACHE='dunong-audio',WAIT=5000; // CACHE is kept when the app updates: see sw.js
  const SILENCE='data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
  const isFil=l=>/^(fil|tl)/i.test(l||''),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  let player=null,turn=0,timer=0,now=null,last={};

  /* ---------- which clip ---------- */
  const packs=()=>BIHASA.clips.packs||[];
  const sum=t=>{let h=5381;for(let i=0;i<t.length;i++)h=(Math.imul(h,33)+t.charCodeAt(i))>>>0;return h};
  const bare=t=>t.toLowerCase().replace(/[^a-z-]/g,'');
  let index=null;
  function build(){ // made once, at the first word spoken
    index={en:new Map(),fil:new Map(),loose:{en:new Map(),fil:new Map()},twin:new Map(),stories:[]};
    const loose=(l,t,f)=>{if(!/\s/.test(t)&&!index.loose[l].has(bare(t)))index.loose[l].set(bare(t),f)};
    packs().forEach(p=>{
      ['en','fil'].forEach(l=>Object.entries(p[l]).forEach(([t,id])=>{const f=`${l}/${id}.mp3`,g=index[l].get(t);if(g&&g!==f)index.twin.set(f,g).set(g,f);index[l].set(t,f);loose(l,t,f)}));
      (p.mix||[]).forEach(t=>loose('en',t,`fil/${p.fil[t]}.mp3`)); // Filipino words inside the English stories
      p.stories.forEach(r=>{const s=(p.set==='fil'?BIHASA.storiesFil||[]:BIHASA.stories).find(z=>z.n===r.n&&z.lv===r.lv),x=s&&s.x.split(/\s+/).join(' ');
        if(x&&sum(x)===r.sum)index.stories.push({lang:p.set||'en',n:r.n,lv:r.lv,text:' '+x+' ',speeds:r.speeds})})});
    return index}
  // -> {f, w: word starts, from, to: seconds} or null
  function clip(text,lang,o){
    const l=isFil(lang)?'fil':'en',I=index||build();
    if(own(BIHASA.clips[l],text))return BIHASA.clips[l][text];
    if(I[l].has(text))return{f:I[l].get(text)};
    if(!/[\s.!?,;:]/.test(text)){const f=I[l].get(text.toLowerCase())||I.loose[l].get(bare(text));return bare(text)&&f?{f}:null}
    if(o&&(o.voice||(o.pitch&&o.pitch!==1)))return null; // a skit character keeps a voice of its own
    const find=' '+text.split(/\s+/).join(' ')+' ',s=last[l]&&last[l].text.includes(find)?last[l]:I.stories.find(z=>z.lang===l&&z.text.includes(find));
    if(!s)return null;last[l]=s;
    const [id,w]=s.speeds[pace()]||Object.values(s.speeds)[0],at=s.text.indexOf(find),a=s.text.slice(0,at).split(' ').length-1,b=a+find.split(' ').length-2;
    return{f:`${l}/${id}.mp3`,w:w.slice(a,b),from:a?Math.max(0,w[a]-0.03):0,to:b<w.length?w[b]-0.03:null}}

  /* ---------- the speed of recorded stories ---------- */
  let speed='slow';try{if(localStorage.getItem('dunong-pace')==='natural')speed='natural'}catch(e){}
  const pace=()=>speed;
  const paceBar=(n,lv,lang)=>(index||build()).stories.some(s=>s.lang===(isFil(lang)?'fil':'en')&&s.n===n&&s.lv===lv)?`<div class="seg" role="group" aria-label="Speed of the reading">${[['slow','Slow'],['natural','Natural']].map(([k,t])=>`<button data-pace="${k}" class="${k===speed?'on':''}" aria-pressed="${k===speed}">${t}</button>`).join('')}</div>`:'';
  document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-pace]');if(!b)return;
    speed=b.dataset.pace;try{localStorage.setItem('dunong-pace',speed)}catch(x){} // used from the next sentence on
    document.querySelectorAll('[data-pace]').forEach(z=>{const on=z.dataset.pace===speed;z.classList.toggle('on',on);z.setAttribute('aria-pressed',on)})});

  /* ---------- the sound itself: from the phone if it is saved, or else from the internet, and then saved ---------- */
  const loading=new Map();
  function get(f){
    if(loading.has(f))return loading.get(f);
    const job=(async()=>{const url=DIR+f;let c=null,r=null;
      try{c=await caches.open(CACHE);r=await c.match(url)}catch(e){c=null}
      if(!r){r=await fetch(url);if(!r.ok)throw new Error(f+': '+r.status);if(c)await c.put(url,r.clone()).catch(()=>{})} // a full phone still plays it
      return new Blob([await r.arrayBuffer()],{type:'audio/mpeg'})})();
    loading.set(f,job);job.catch(()=>{}).then(()=>loading.delete(f));return job}

  // Two months can have the same word at different speeds: use the one that is on the phone.
  async function onPhone(f){const g=index.twin.get(f);
    if(g)try{const c=await caches.open(CACHE);if(!await c.match(DIR+f)&&await c.match(DIR+g))return g}catch(e){}
    return f}

  /* ---------- speaking ---------- */
  function stop(){turn++;clearTimeout(timer);if(player)player.pause();try{speechSynthesis.cancel()}catch(e){}}
  function voice(text,o){try{const u=new SpeechSynthesisUtterance(o.alt||text);u.lang=o.lang||'en-US';u.rate=o.rate||0.8;
    if(o.pitch)u.pitch=o.pitch;const vs=speechSynthesis.getVoices(),v=o.voice||vs.find(x=>x.lang.replace('_','-').toLowerCase().startsWith(o.lang?o.lang.slice(0,2).toLowerCase():'en'));if(v)u.voice=v;
    if(o.onend)u.onend=o.onend;if(o.onboundary)u.onboundary=o.onboundary;speechSynthesis.speak(u)}catch(e){if(o.onend)o.onend()}}
  function play(c,text,o){
    const mine=turn;let over=false;
    const live=()=>mine===turn&&!over;
    const fail=()=>{if(!live())return;over=true;clearTimeout(timer);player.pause();voice(text,o)}; // not downloaded, too slow to arrive, or refused by the phone
    const end=()=>{if(!live())return;over=true;clearTimeout(timer);player.pause();if(o.onend)o.onend()};
    if(!player){player=new Audio();player.src=SILENCE;player.play().catch(()=>{})} // iPhones let a player speak later only if it started during a tap
    player.onended=player.onerror=null;
    timer=setTimeout(fail,WAIT);
    const load=now&&now.f===c.f?Promise.resolve():onPhone(c.f).then(get).then(blob=>{if(!live())return;
      if(now)URL.revokeObjectURL(now.url);now={f:c.f,url:URL.createObjectURL(blob)};
      return new Promise((ok,no)=>{player.onloadedmetadata=ok;player.onerror=no;player.src=now.url})});
    load.then(()=>{if(!live())return;
      player.onerror=fail;player.onended=end;player.currentTime=c.from||0;
      return player.play().then(()=>{if(!live())return;clearTimeout(timer);watch(c,text,o,live,end)})})
      .catch(()=>{if(mine===turn)now=null;fail()})}
  function watch(c,text,o,live,end){ // moves the word highlight, and stops at the end of a sentence or phrase
    const at=[];let p=0,k=-1;text.split(/\s+/).forEach(x=>{at.push(p);p+=x.length+1});
    const step=()=>{if(!live())return;const t=player.currentTime;
      if(c.to&&t>=c.to)return end();
      if(c.w&&o.onboundary){let j=k;while(j+1<c.w.length&&c.w[j+1]<=t)j++;if(j!==k){k=j;o.onboundary({name:'word',charIndex:at[j]})}}
      timer=setTimeout(step,c.to?Math.min(40,Math.max(5,(c.to-t)*1000)):40)};step()}
  function say(text,o){o=o||{};stop();const c=clip(text,o.lang,o);if(c)play(c,text,o);else voice(text,o)}
  function list(texts,o){const [t,...rest]=texts;say(t,Object.assign({},o,rest.length?{onend:()=>{const mine=turn;timer=setTimeout(()=>{if(mine===turn)list(rest,o)},350)}}:{}))}
  const recorded=(text,lang)=>!!clip(text,lang);
  function has(text,lang){if(recorded(text,lang))return true;
    try{const re=isFil(lang)?/^(fil|tl)/i:/^en/i;return speechSynthesis.getVoices().some(v=>re.test(v.lang))}catch(e){return false}}

  /* ---------- for downloads.js ---------- */
  const files=p=>[...new Set([...Object.values(p.en).map(id=>`en/${id}.mp3`),...Object.values(p.fil).map(id=>`fil/${id}.mp3`),...p.stories.flatMap(s=>Object.values(s.speeds).map(([id])=>`${p.set||'en'}/${id}.mp3`))])];
  return{say,list,stop,has,recorded,paceBar,packs,files,save:f=>get(f).then(()=>true),CACHE,DIR}})();
