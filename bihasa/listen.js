/* Automatic listening, only where the device itself can turn speech into text. The voice never leaves the device:
   browsers that would send it to an outside service (Android Chrome and Safari, as of Dec 2026) are treated as not able to listen.
     can()                ready to listen now
     state                'no' | 'get' (may be possible: not asked yet) | 'getting' | 'yes' | 'cannot' (asked, and it is not possible)
     get()                ask the browser, and download the English language pack if needed (call it from a tap)
     start(onText,onDeny) onText gets each piece of recognized text; onDeny runs if the microphone is not available
     stop()               resolves after the last words have arrived
     onchange             set by the page: runs when state changes */
BIHASA.listen=(()=>{
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  /* Without the processLocally check, a browser that does not know it would ignore it and send the voice out.
     Only Google Chrome on a computer: other apps built on Chromium can have these functions but close the page when they are
     called (seen in headless Chromium 159; Electron had the same fault). For the same reason nothing is asked until a tap. */
  const brand=navigator.userAgentData,chrome=!!brand&&!brand.mobile&&brand.platform!=='Android'&&brand.brands.some(b=>b.brand==='Google Chrome');
  const local=chrome&&!!SR&&'processLocally' in SR.prototype&&typeof SR.available==='function'&&typeof SR.install==='function';
  const me={state:local?'get':'no',onchange:null,can:()=>me.state==='yes',get,start,stop};
  let rec=null,on=false;
  const set=s=>{me.state=s;if(me.onchange)me.onchange()};
  async function ready(opts){let s=await SR.available(opts);
    if((s==='downloadable'||s==='downloading')&&await SR.install(opts))s=await SR.available(opts);return s==='available'}
  async function get(){if(me.state!=='get')return;set('getting');const base={langs:['en-US'],processLocally:true};
    try{set(await ready(Object.assign({quality:'dictation'},base))||await ready(base)?'yes':'cannot')}catch(e){set('cannot')}}
  function start(onText,onDeny){
    const r=new SR();r.lang='en-US';r.continuous=true;r.interimResults=false;r.processLocally=true;
    r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)onText(e.results[i][0].transcript)};
    r.onend=()=>{if(on&&rec===r)try{r.start()}catch(e){on=false}};
    r.onerror=e=>{if(e.error==='no-speech'||e.error==='aborted')return;on=false;if(onDeny)onDeny(e.error)};
    r.start();rec=r;on=true}
  function stop(){const r=rec;on=false;rec=null;return new Promise(done=>{if(!r)return done();r.onend=done;try{r.stop()}catch(e){done()}setTimeout(done,1500)})}
  return me})();
