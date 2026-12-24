/* Where a good reader pauses, worked out from the story text itself, so new stories need no extra markup.
   No screen or sound here: expression.js draws and speaks these, and an audio script can load this file in Node.
     sentences(words)        [[first,last], ...]   word positions of each sentence
     phrases(words,level)    [[first,last], ...]   word positions of each phrase; phrases never cross a sentence
     ending(sentence)        'up' | 'down' | 'strong' | 'stop'   what the voice does at the end
     dialogue(sentence)      [{t,q}] narrator and quoted parts, or null when nobody is speaking */
(root=>{
  const LONGEST={lupa:4,binhi:4,usbong:5,bunga:6};
  const set=s=>new Set(s.split(' '));
  const END=/[.!?…]["”’']*$/, PAUSE=/[,;:—–]["”’']*$/, OPENQ=/^["“]/;
  // a new phrase often starts with one of these
  const LINK=set('and but so or because when while if until after before where who which than then as');
  const PREP=set('in on at to from with into for by over under through across like about against behind near without inside among around toward ahead away out up down of');
  // never leave one of these hanging at the end of a phrase
  const HOLD=set('a an the my your his her its our their this these those no every each some any all one two three four five six seven very too so more most and or but to of in on at from with into for by as if when who which because like than that never just even only own such '+
    'is are was were be been am will would can could may must shall should do does did not had has have i you he she we they who’s don’t');
  const START=set('a an the my your his her its our their this these those no every each some any all he she we they i is are was were had has have will would could can must did does');
  const OBJECT=set('me you him them us it');
  const AUX=set('is are was were am will would can could may shall should do does did has have had don’t doesn’t didn’t isn’t aren’t wasn’t can’t won’t couldn’t wouldn’t shouldn’t');
  const WH=set('who whom whose what when where why which how');
  // corrections by eye: pairs that stay together, and pairs with a pause between them. Add to these when a phrase reads badly.
  const KEEP=new Set(['good and','pain and','worries and','ran away','bowed down','check on','watch over','eating from','baby in','skinny cows','thin cows',
    'sending you','how my','near the','great he','leading his','out to','meant for','clothes for','mark on','hears about','about this','over you']);
  const PART=new Set(['harvest thirty','do near']);
  const bare=w=>String(w).toLowerCase().replace(/[^a-z’']/g,'').replace(/'/g,'’').replace(/^’+|’+$/g,'');
  const capital=w=>/^["“]?[A-Z]/.test(w);

  function sentences(w){const out=[];let st=0;w.forEach((t,i)=>{if(END.test(t)||i===w.length-1){out.push([st,i]);st=i+1}});return out}

  // how bad it is to pause between word i and word i+1 (0 = natural)
  function gap(w,i){
    const a=bare(w[i]),b=bare(w[i+1]),two=a+' '+b;
    if(PART.has(two))return -6;
    if(KEEP.has(two))return 8;
    if(PAUSE.test(w[i]))return -3;
    if(OPENQ.test(w[i+1]))return -2;
    if(b==='and'||b==='or')return capital(w[i])&&w[i+2]&&capital(w[i+2])?6:0.5;   // keep "Adam and Eve" together
    let c=LINK.has(b)?0:b==='that'?1.5:b==='of'?4:b==='out'||b==='up'||b==='down'?3:PREP.has(b)?1:OBJECT.has(b)?5:START.has(b)?2.5:5;
    if(HOLD.has(a)||/’s$/.test(a))c+=5;
    if(capital(w[i])&&capital(w[i+1])&&i>0)c+=3;                                       // King Xerxes, Red Sea
    return c}

  function phrases(w,level){
    const max=LONGEST[level]||5,out=[];
    sentences(w).forEach(([s,e])=>{
      const n=e-s+1,best=Array(n+1).fill(Infinity),from=Array(n+1).fill(0);best[0]=0;
      for(let j=1;j<=n;j++)for(let i=Math.max(0,j-max-3);i<j;i++){
        const len=j-i;
        let c=best[i]+1.6+(j<n?gap(w,s+j-1):0);
        if(len>max)c+=len-max<3?(len-max)*1.3:(len-max)*3;
        if(len===1&&n>1)c+=PAUSE.test(w[s+j-1])||j===n&&PAUSE.test(w[s+j-2])?1.5:5;
        if(len===2&&n>3)c+=0.8;
        for(let k=i;k<j-1;k++)if(PAUSE.test(w[s+k]))c+=2.5;                          // reading past a comma
        if(c<best[j]){best[j]=c;from[j]=i}}
      const cut=[];for(let j=n;j>0;j=from[j])cut.push([s+from[j],s+j-1]);
      out.push(...cut.reverse())});
    return out}

  // "Did he...?" goes up at the end. "Who...?" and "Why...?" usually come down.
  function ending(t){
    if(/!["”’']*$/.test(t))return 'strong';
    if(!/\?["”’']*$/.test(t))return 'stop';
    const said=/\?["”]$/.test(t)&&t.match(/["“]([^"“”]+)["”]$/),last=(said?said[1]:t).split(/[.!?:]\s+/).pop();
    const w=last.replace(/^.*[,:] ["“](?=[^"“”]*$)/,'').split(/\s+/).map(bare),wh=w.findIndex(x=>WH.has(x)),aux=w.findIndex(x=>AUX.has(x));
    return wh>=0&&(aux<0||wh<aux)?'down':'up'}

  const SAYS=/\b(said|says|say|told|asked|warned|lied|cried|shouted|called|answered|replied|prayed|promised|spoke|begged|whispered)\b/;
  function dialogue(t){
    let s=t.replace(/[“”]/g,'"');
    if((s.match(/"/g)||[]).length%2){if(!/^[^"]+[,:] "[^"]+$/.test(s))return null;s+='"'}   // the speech goes on in the next sentence
    const parts=s.split('"').map((x,i)=>({t:x.trim(),q:i%2===1})).filter(p=>p.t);
    return parts.some(p=>p.q)&&parts.some(p=>!p.q&&SAYS.test(p.t))?parts:null}

  const api={sentences,phrases,ending,dialogue};
  if(root.BIHASA)root.BIHASA.phrasing=api;
  if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
