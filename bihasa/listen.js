/* Automatic listening, only where the device itself can turn speech into text. The voice never leaves the device:
   browsers that would send it to an outside service (Android Chrome and Safari, as of Dec 2026) are treated as not able to listen.
     can()                ready to listen now
     state                'no' | 'get' (needs a language download first) | 'getting' | 'yes'
     get()                download the English language pack (call it from a tap)
     start(onText,onDeny) onText gets each piece of recognized text; onDeny runs if the microphone is not available
     stop()               resolves after the last words have arrived
     onchange             set by the page: runs when state changes */
BIHASA.listen=(()=>{
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  /* Without this check, a browser that does not know processLocally would ignore it and send the voice out. */
  const local=!!SR&&'processLocally' in SR.prototype&&typeof SR.available==='function'&&typeof SR.install==='function';
  const opts=()=>({langs:['en-US'],processLocally:true,quality:'dictation'});
  const me={state:'no',onchange:null,can:()=>me.state==='yes',get,start,stop};
  let rec=null,on=false;
  const set=s=>{if(s!==me.state){me.state=s;if(me.onchange)me.onchange()}};
  async function look(){try{const s=await SR.available(opts());set({available:'yes',downloadable:'get',downloading:'getting'}[s]||'no')}catch(e){set('no')}}
  async function get(){if(!local||me.state!=='get')return;set('getting');
    try{if(await SR.install(opts()))await look();else set('get')}catch(e){set('get')}}
  function start(onText,onDeny){
    const r=new SR();r.lang='en-US';r.continuous=true;r.interimResults=false;r.processLocally=true;
    r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)onText(e.results[i][0].transcript)};
    r.onend=()=>{if(on&&rec===r)try{r.start()}catch(e){on=false}};
    r.onerror=e=>{if(e.error==='no-speech'||e.error==='aborted')return;on=false;if(onDeny)onDeny(e.error)};
    r.start();rec=r;on=true}
  function stop(){const r=rec;on=false;rec=null;return new Promise(done=>{if(!r)return done();r.onend=done;try{r.stop()}catch(e){done()}setTimeout(done,1500)})}
  if(local)look();
  return me})();
