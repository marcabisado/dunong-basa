import json,subprocess,numpy as np,torch,whisper
from transformers import Wav2Vec2ForCTC,Wav2Vec2FeatureExtractor
from huggingface_hub import hf_hub_download
name='facebook/wav2vec2-lv-60-espeak-cv-ft'
inv={v:k for k,v in json.load(open(hf_hub_download(name,'vocab.json'))).items()}
fe=Wav2Vec2FeatureExtractor.from_pretrained(name); M=Wav2Vec2ForCTC.from_pretrained(name).eval(); W=whisper.load_model('small')
J=json.load(open('tools/audio/asr/jobs.json'))
for j in J:
    x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',j['f'],'-ar','16000','-ac','1','-f','s16le','-'],capture_output=True).stdout,np.int16).astype(np.float32)/32768
    x=x[int(j['a']*16000):int(j['z']*16000) if j['z'] else None]; t0=j['start']-j['a']; t1=(j['end']-j['a']) if j['end'] else len(x)/16000
    with torch.inference_mode(): a=M(fe(np.pad(x,8000),sampling_rate=16000,return_tensors='pt').input_values).logits.argmax(-1)[0].tolist()
    out=[];p=None
    for i,k in enumerate(a):
        t=i*.02-.5
        if k!=p and k!=0: out.append((inv[k],t0-.06<=t<t1))
        p=k
    j['word_heard']=' '.join(s for s,w in out if w); j['all']=' '.join(s for s,_ in out)
    j['whisper']=W.transcribe(np.pad(x,8000),language='en',temperature=0,fp16=False)['text'].strip()
json.dump(J,open('tools/audio/asr/heard.json','w'),ensure_ascii=False,indent=0)
# samples
# v1 25068
