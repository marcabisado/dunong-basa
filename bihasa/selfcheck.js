/* The self-learner's timed reading: who is checking, the reading itself, then marking the missed words.
   Alone, the reader goes line by line: say it again, hear the model, tap what was different. With a listener, the listener taps.
   Marks go into the same r.err the page has always scored, so scores and saved records keep their form.
     const SC=BIHASA.selfCheck(page)   page: {run,render,esc,sentences,canSpeak,align,toast}
     SC.screen(story,{model})          the whole timer screen. model:false for placement passages, which are never read aloud by the app
     SC.act(action,button,story)       call first for every learner action; true means it was handled here
     SC.getHTML()                      the offer to set up automatic listening, or ''
     SC.stop()                         stop listening */
BIHASA.selfCheck=page=>{
  const {render,esc,sentences,toast}=page,ear=BIHASA.listen,fil=t=>`<span class="fil">${t}</span>`;
  const css=document.createElement('style');
  css.textContent='.sc-line{font-size:clamp(26px,6.4vw,34px);line-height:1.8;margin:12px 0}.sc-line .w{padding:4px 5px}'+
    '.sc-nav{display:flex;gap:10px;margin:14px 0}.sc-nav button{flex:1;min-height:52px}.sc-who{display:flex;width:100%}.sc-who button{flex:1;min-height:52px}';
  document.head.append(css);
  let hearing=null; // the reading being listened to

  function newRun(){return{state:'ready',t0:0,el:0,err:new Set(),sug:new Set(),buddy:false,auto:false,heard:'',k:0,all:false,played:false}}
  const word=(s,r,mark)=>i=>`<span class="w${r.err.has(i)?' e':r.sug.has(i)?' s':''}" data-x="${i}" data-m="${mark?'err':'none'}">${esc(s.w[i])}</span>`;
  const range=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
  const story=(s,r,mark)=>`<div class="story xs">${range(0,s.w.length-1).map(word(s,r,mark)).join(' ')}</div>`;
  const clock=(secs,btn)=>`<div class="timer"><span class="clock" id="xclk">${Math.floor(secs)}</span><span class="muted" style="flex:1">seconds</span>${btn}</div>`;
  const dotted=r=>r.sug.size?`<p class="muted">Dotted orange = the app may not have heard it. Tap it only if it was missed. ${fil('I-tap lang kung hindi talaga nabasa.')}</p>`:'';
  function getHTML(){
    if(ear.state==='getting')return '<p class="muted">Getting automatic listening ready… You can start reading without it.</p>';
    if(ear.state==='cannot')return '<p class="muted">This device cannot listen by itself yet. Mark the words by tapping.</p>';
    return ear.state==='get'?`<p class="muted">This computer may be able to help listen, with the voice staying on it. The first time may need a download, so use Wi-Fi. <button class="ghost" data-a="x-sc-get" style="margin-top:6px">Set up automatic listening</button></p>`:''}

  function ready(s,r){return `${clock(0,'<button class="pri" data-a="x-tgo">Start</button>')}
    <p style="margin:12px 0 6px"><b>Who will check the words?</b> ${fil('Sino ang magche-check ng words?')}</p>
    <div class="seg sc-who"><button class="${r.buddy?'':'on'}" aria-pressed="${!r.buddy}" data-a="x-sc-who" data-v="me">Just me</button><button class="${r.buddy?'on':''}" aria-pressed="${r.buddy}" data-a="x-sc-who" data-v="buddy">Someone will listen</button></div>
    <div class="note">${r.buddy?`<b>For the listener:</b> sit where you can both see. Tap a word if the reader misses it, skips it or needs you to say it. ${fil('I-tap ang word na mali, nilaktawan, o kailangang sabihin mo.')}`
      :`<b>Is someone near you?</b> Ask them to listen. They will hear mistakes that are easy to miss by yourself. ${fil('May kasama ka ba? Magpatulong na makinig.')}`}</div>
    ${ear.can()?`<label class="row muted" style="gap:8px"><input type="checkbox" id="xauto" ${r.auto?'checked':''} style="width:24px;min-height:24px"> <span style="flex:1">Let this device help listen (beta). Your voice stays on it.</span></label>`:getHTML()}
    <div class="note">Press <b>Start</b>, then read the whole story out loud. Press <b>Done</b> at the last word. ${fil('Basahin nang malakas mula umpisa hanggang dulo.')}</div>
    ${story(s,r,false)}`}
  function reading(s,r){return `${clock((performance.now()-r.t0)/1000,'<button class="pri" data-a="x-tstop">Done</button>')}
    <p class="muted">${r.buddy?'Listener: tap each missed word. Tap again to undo.':'Reading… press Done when you finish the last word.'}${hearing===r?' Listening…':''}</p>${story(s,r,r.buddy)}`}
  function line(s,r,model){const se=sentences(s.w),[a,b]=se[r.k],last=r.k===se.length-1,hear=model&&page.canSpeak();
    return `${clock(r.el,`<span class="muted">Line ${r.k+1} of ${se.length}</span>`)}
    <div class="note">${hear?`<b>Say this line again, then hear it.</b> Tap any word you missed or read differently. ${fil('Basahin ulit, tapos pakinggan. I-tap ang word na hindi mo nabasa o iba ang basa mo.')}`
      :`<b>Look at this line again, slowly.</b> Tap any word you missed or could not read. ${fil('Tingnan ulit nang dahan-dahan. I-tap ang word na hindi mo nabasa.')}`}</div>
    <div class="sc-line">${range(a,b).map(word(s,r,true)).join(' ')}</div>${dotted(r)}
    ${hear?`<button class="${r.played?'':'pri '}wide" data-a="x-sc-hear">🔊 Hear this line</button>`:''}
    <div class="sc-nav">${r.k?'<button data-a="x-sc-line" data-v="-1">← Line before</button>':''}<button class="${hear&&!r.played?'':'pri'}" data-a="x-sc-line" data-v="1">${last?'See all my marks':'Next line →'}</button></div>
    <button class="link" data-a="x-sc-all">Mark on the whole story instead</button>`}
  function whole(s,r){return `${clock(r.el,'<button class="pri" data-a="x-tnext">Next</button>')}
    <div class="note">${r.buddy?`<b>Listener: check the marks together.</b> Tap a word to mark it, tap again to undo. ${fil('Tingnan ang mga marka nang magkasama.')}`
      :`<b>Check your marks.</b> Tap any other words you could not read. Tap again to undo. ${fil('I-tap ang words na hindi mo nabasa.')}`}</div>
    ${dotted(r)}${story(s,r,true)}<p class="muted">${s.w.length} words · ${r.err.size} not read</p>
    ${r.buddy?'':'<button class="link" data-a="x-sc-lines">Check line by line</button>'}`}
  function screen(s,o){const r=page.run();
    return r.state==='ready'?ready(s,r):r.state==='on'?reading(s,r):r.buddy||r.all?whole(s,r):line(s,r,!(o&&o.model===false))}

  function stop(){const was=hearing;hearing=null;return was?ear.stop():Promise.resolve()}
  function listen(r){try{ear.start(t=>{r.heard+=' '+t},()=>{if(hearing===r)hearing=null;toast('Cannot use the microphone. Mark the words by tapping.')});hearing=r}catch(e){}}
  async function suggest(r,s){await stop();if(page.run()!==r||r.state!=='done')return;
    const hit=page.align(s.w,r.heard);
    if(hit.size<s.w.length/2)return; // it did not hear well enough to be a fair guide
    s.w.forEach((w,i)=>{if(!hit.has(i))r.sug.add(i)});render()}

  function act(a,b,s){const r=page.run(),v=b.dataset.v;
    if(a==='x-sc-get'){ear.get();return true}
    if(['x-exit','x-me','x-home'].includes(a)){stop();return false}
    if(!r||!s)return false;
    if(a==='x-tgo'){r.k=0;r.all=false;r.played=false;r.heard='';r.sug.clear();r.err.clear();if(r.auto&&ear.can())listen(r);return false}
    if(a==='x-tstop'){if(hearing===r)suggest(r,s);return false}
    if(a==='x-tnext'){BIHASA.audio.stop();return false}
    if(a==='x-sc-who')r.buddy=v==='buddy';
    else if(a==='x-sc-hear'){const [p,q]=sentences(s.w)[r.k];r.played=true;render();BIHASA.audio.say(s.w.slice(p,q+1).join(' '),{rate:0.8});return true}
    else if(a==='x-sc-line'){BIHASA.audio.stop();r.played=false;const k=r.k+(+v);if(k>=sentences(s.w).length)r.all=true;else r.k=Math.max(0,k)}
    else if(a==='x-sc-all'){BIHASA.audio.stop();r.all=true}
    else if(a==='x-sc-lines'){r.k=0;r.played=false;r.all=false}
    else return false;
    render();return true}
  document.addEventListener('change',e=>{if(e.target.id==='xauto'&&page.run())page.run().auto=e.target.checked});
  ear.onchange=()=>{if(document.querySelector('[data-a="x-tgo"],[data-a="go"]'))render()}; // only the two "before reading" screens show it
  addEventListener('pagehide',stop);
  return{newRun,screen,act,getHTML,stop}};
