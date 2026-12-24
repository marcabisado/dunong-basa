/* All speech in Bihasa goes through here: the recorded clip if there is one (audio/clips.js), or else the phone's own voice.
     say(text,{lang,rate,pitch,voice,onend,onboundary})  lang: 'en-US' (default) or 'fil-PH'. rate, pitch, voice: for the phone's voice only.
                                             onboundary gets {name:'word',charIndex} as each word starts.
     stop()                                  silence everything
     has(text,lang)                          can this be spoken in this language: a clip, or a phone voice for it */
BIHASA.audio=(()=>{
  const DIR='/bihasa/audio/';
  let player=null,turn=0;
  const clip=(text,lang)=>{const list=BIHASA.clips[/^(fil|tl)/i.test(lang)?'fil':'en'];return Object.prototype.hasOwnProperty.call(list,text)?list[text]:null};
  function stop(){turn++;if(player)player.pause();try{speechSynthesis.cancel()}catch(e){}}
  function voice(text,o){try{const u=new SpeechSynthesisUtterance(text);u.lang=o.lang||'en-US';u.rate=o.rate||0.8;
    if(o.pitch)u.pitch=o.pitch;const vs=speechSynthesis.getVoices(),v=o.voice||vs.find(x=>x.lang.replace('_','-').toLowerCase().startsWith(o.lang?o.lang.slice(0,2).toLowerCase():'en'));if(v)u.voice=v;
    if(o.onend)u.onend=o.onend;if(o.onboundary)u.onboundary=o.onboundary;speechSynthesis.speak(u)}catch(e){if(o.onend)o.onend()}}
  function recorded(c,text,o){
    const mine=turn;let failed=false;
    const fail=()=>{if(mine!==turn||failed)return;failed=true;voice(text,o)}; // not downloaded, or the phone refused to play it
    player=player||new Audio();player.onended=()=>{if(mine===turn&&o.onend)o.onend()};player.onerror=fail;
    player.src=DIR+c.f;player.play().then(()=>{if(c.w&&o.onboundary)follow(c.w,text,o,mine)}).catch(fail)}
  function follow(w,text,o,mine){
    const at=[];let p=0;text.split(' ').forEach(x=>{at.push(p);p+=x.length+1});let k=-1;
    const step=()=>{if(mine!==turn||player.ended)return;let j=k;while(j+1<w.length&&w[j+1]<=player.currentTime)j++;
      if(j!==k){k=j;o.onboundary({name:'word',charIndex:at[j]})}requestAnimationFrame(step)};step()}
  function say(text,o){o=o||{};stop();const c=clip(text,o.lang||'en-US');if(c)recorded(c,text,o);else voice(text,o)}
  function has(text,lang){if(clip(text,lang))return true;
    try{const re=/^(fil|tl)/i.test(lang)?/^(fil|tl)/i:/^en/i;return speechSynthesis.getVoices().some(v=>re.test(v.lang))}catch(e){return false}}
  return{say,stop,has}})();
