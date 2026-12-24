import json,subprocess,os,sys,numpy as np,torch,whisper
from phonemizer.backend import EspeakBackend
from phonemizer.separator import Separator
from transformers import Wav2Vec2ForCTC,Wav2Vec2FeatureExtractor
from huggingface_hub import hf_hub_download
name='facebook/wav2vec2-lv-60-espeak-cv-ft'
V=json.load(open(hf_hub_download(name,'vocab.json')));inv={v:k for k,v in V.items()}
fe=Wav2Vec2FeatureExtractor.from_pretrained(name); M=Wav2Vec2ForCTC.from_pretrained(name).eval(); W=whisper.load_model('small')
G=EspeakBackend('en-us');sep=Separator(phone=' ',word='',syllable='')
J=json.load(open('tools/audio/asr/jobs.json'))[int(os.environ['PART'])::int(os.environ['PARTS'])]
for j in J:
    x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',j['f'],'-ar','16000','-ac','1','-f','s16le','-'],capture_output=True).stdout,np.int16).astype(np.float32)/32768
    x=x[int(j['a']*16000):int(j['z']*16000) if j['z'] else None]; t0=j['start']-j['a']; t1=(j['end']-j['a']) if j['end'] else len(x)/16000
    with torch.inference_mode():
        lp=M(fe(np.pad(x,8000),sampling_rate=16000,return_tensors='pt').input_values).logits.log_softmax(-1)[0]
        a=lp.argmax(-1).tolist()
        if j.get('en'):
            ph=G.phonemize([j['en']],separator=sep,strip=True)[0].split();ids=[V[q] for q in ph if q in V]
            loss=torch.nn.functional.ctc_loss(lp[:,None],torch.tensor([ids]),[len(lp)],[len(ids)],blank=0,reduction='sum').item()
            j['want']=' '.join(ph);j['pp']=round((loss+lp.max(-1).values.sum().item())/len(ids),1)
    out=[];p=None
    for i,k in enumerate(a):
        t=i*.02-.5
        if k!=p and k!=0: out.append((inv[k],t0-.06<=t<t1))
        p=k
    j['word_heard']=' '.join(s for s,w in out if w); j['all']=' '.join(s for s,_ in out)
    j['whisper']=W.transcribe(np.pad(x,8000),language='en',temperature=0,fp16=False)['text'].strip()
json.dump(J,open(f"tools/audio/asr/heard-{os.environ['PART']}.json",'w'),ensure_ascii=False,indent=0)
