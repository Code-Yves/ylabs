# /// script
# requires-python = ">=3.11,<3.12"
# dependencies = ["torch==2.5.1","torchaudio==2.5.1","demucs==4.0.1","numpy==1.26.4","scipy==1.13.1","librosa==0.10.2.post1","numba==0.60.0","setuptools<81","einops>=0.6"]
# ///
"""RiffKit Mac processor. Run with uv run --python 3.11 RiffKit.py."""
import json, threading, traceback, webbrowser, subprocess, sys
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import numpy as np
from scipy.signal import find_peaks
from scipy.ndimage import median_filter
ORIGIN='https://ylabs.ca'
PORT=49176
RATE=44100
lock=threading.Lock()
model=None
status='Ready'

def chart(guitar):
    # Estimate simultaneous fundamentals from persistent harmonic peaks.
    sr=11025
    from scipy.signal import resample_poly
    y=resample_poly(guitar,1,4)
    win=np.hanning(1536)
    pitches=np.arange(38,87)
    freq=440*2**((pitches-69)/12)
    bins=np.rint(freq[:,None]*np.arange(1,6)*4096/sr).astype(int).clip(1,2047)
    scores=[]
    for i in range(0,len(y),220):
        x=y[max(0,i-768):i+768]
        x=np.pad(x,(max(0,768-i),max(0,i+768-len(y))))
        spec=np.abs(np.fft.rfft(x*win,4096))
        peaks=find_peaks(spec)[0]
        power=np.zeros_like(spec)
        power[peaks]=spec[peaks]
        vals=np.maximum.reduce([power[bins+j] for j in (-1,0,1)])
        score=vals[:,0]+np.minimum(vals[:,0],vals[:,1:]@np.array([.65,.45,.3,.2]))
        scores.append(score)
    a=median_filter(np.array(scores),size=(3,1))
    floor=max(.02,np.percentile(a.max(axis=1),90)*.06)
    drop=bool(np.sum((a[:,:2].max(axis=1)>floor)&(a.argmax(axis=1)<2))>12)
    tuning=[38 if drop else 40,45,50,55,59,64]
    events=[]
    last=None
    pos=3
    for i,row in enumerate(a):
        notes=[]; keys=[]
        for idx in np.argsort(-row):
            if row[idx]<max(floor,.38*row.max()) or len(notes)>=4:break
            k=int(pitches[idx])
            if any(abs(k-j)<3 or k-j in (12,19,24) for j in keys):continue
            opts=[(s,k-v) for s,v in enumerate(tuning) if 0<=k-v<=22 and all(n['s']!=s and (not n['f'] or k==v or abs(n['f']-k+v)<=4) for n in notes)]
            if not opts:continue
            s,f=min(opts,key=lambda p:abs(p[1]-pos)+p[1]*.22)
            notes.append(dict(s=s,f=f));keys.append(k)
        key=tuple(sorted(keys))
        if key and key==last:events[-1]['seconds']+=220/sr
        elif key:
            events.append(dict(start=i*220/sr,seconds=220/sr,notes=sorted(notes,key=lambda n:n['s'])))
            pos=notes[0]['f'] or pos
        last=key
    return dict(drop=drop,guide=[e for e in events if e['seconds']>=.055])

def analyse(raw):
    global status,model
    import torch,librosa
    torch.set_num_threads(4)
    from demucs.pretrained import get_model
    from demucs.apply import apply_model
    if model is None:model=get_model('htdemucs_6s').cpu().eval()
    x=torch.from_numpy(np.frombuffer(raw,'<f4').reshape(-1,2).T.copy())
    ref=x.mean(0);mean=ref.mean();std=ref.std()
    if not torch.isfinite(std) or std<1e-6:raise ValueError('No audio')
    status='Separating instruments'
    with torch.inference_mode():
        audio=apply_model(model,((x-mean)/std)[None],device='cpu',shifts=3,overlap=.5,progress=True)[0]
        audio=audio*std+mean
    stems=dict(zip(model.sources,audio.numpy()))
    status='Finding beats and section changes'
    drums=stems['drums'].mean(0)[::2]
    tempo,beats=librosa.beat.beat_track(y=drums,sr=22050,units='time')
    meta=dict(tempo=float(np.ravel(tempo)[0]) if len(beats)>3 else 0,beats=beats.tolist(),cuts=[])
    guitar=stems['guitar'].mean(0)
    if len(guitar)>RATE*20:
        features=librosa.feature.mfcc(y=ref.numpy()[::2],sr=22050,hop_length=11025,n_mfcc=12,n_fft=16384)
        cuts=librosa.segment.agglomerative(features,k=max(2,features.shape[1]//40))
        for j in cuts[1:]:
            t=float(j)/2
            if len(beats):t=float(beats[np.argmin(abs(beats-t))])
            if t-(meta['cuts'] or [0])[-1]>=6:meta['cuts'].append(t)
    status='Mapping estimated rhythm notes'
    meta.update(chart(guitar))
    return meta,stems

class Handler(BaseHTTPRequestHandler):
    def allowed(self):
        return self.headers.get('Host')==f'127.0.0.1:{PORT}' and self.headers.get('Origin')==ORIGIN
    def reply(self,code=200,body=b'',size=0):
        self.send_response(code)
        self.send_header('Access-Control-Allow-Origin',ORIGIN)
        self.send_header('Access-Control-Allow-Private-Network','true')
        self.send_header('Access-Control-Allow-Headers','X-RiffKit, Content-Type')
        self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS')
        self.send_header('Cache-Control','no-store')
        if size is not None:self.send_header('Content-Length',str(len(body)+size))
        self.end_headers()
        if body:self.wfile.write(body)
    def do_OPTIONS(self):
        if not self.allowed():return self.send_error(403)
        self.reply(204)
    def do_GET(self):
        if not self.allowed() or self.path!='/status':return self.send_error(403)
        self.reply(body=status.encode())
    def do_POST(self):
        global status
        if not self.allowed() or self.path!='/prepare' or self.headers.get('X-RiffKit')!='43':return self.send_error(403)
        n=int(self.headers.get('Content-Length','0'))
        if n<8 or n%8 or n>RATE*8*1800:return self.reply(413)
        if not lock.acquire(False):return self.reply(409)
        streaming=False
        try:
            status='Loading Mac analysis model'
            raw=self.rfile.read(n)
            if len(raw)!=n:return
            # Keep a long analysis request alive. Leading spaces are valid JSON.
            from concurrent.futures import ThreadPoolExecutor,wait
            self.reply(200,size=None)
            streaming=True
            with ThreadPoolExecutor(max_workers=1) as pool:
                future=pool.submit(analyse,raw)
                while not wait([future],timeout=10).done:
                    self.wfile.write(b' ')
                meta,stems=future.result()
            status='Sending mix to Stage'
            head=json.dumps(meta,allow_nan=False).encode()+b'\n'
            self.wfile.write(head)
            for name in ('vocals','guitar','drums','bass','piano','other'):
                self.wfile.write((np.clip(stems[name].T,-1,1)*32767).astype('<i2').tobytes())
        except (ConnectionError,BrokenPipeError):pass
        except Exception:
            traceback.print_exc()
            if not streaming:self.reply(500)
        finally:
            status='Ready';lock.release()

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',PORT),Handler) as server:
        print('RiffKit is ready. Leave Terminal open during analysis. Control-C quits.')
        url=(ORIGIN+'/riffkit/stage.html?v=43&mac=1#songs')
        if sys.platform=="darwin":subprocess.run(["open","-a","Google Chrome",url])
        else:webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
