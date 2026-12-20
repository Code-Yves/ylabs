import {AttackDetector} from './attacks.js?v=22'
// Spectral onset analysis and tempo tracking. All times in seconds.
export const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
const sq=x=>x*x, median=(a,p=.5)=>[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*p)]||0
const N=512, hop=64, rate=11025, hz=rate/hop, PI=Math.PI
const windowFn=Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*PI*i/N))
const rev=windowFn.map((_,i)=>parseInt(i.toString(2).padStart(9,'0').split('').reverse().join(''),2))
const cos=windowFn.map((_,i)=>Math.cos(2*PI*i/N)),sin=windowFn.map((_,i)=>-Math.sin(2*PI*i/N))
function spectrum(re,im) {
  for(let size=2;size<=N;size*=2){
    const half=size/2,step=N/size
    for(let i=0;i<N;i+=size)for(let j=i,k=0;j<i+half;j++,k+=step){
      const z=j+half, x=re[z]*cos[k]-im[z]*sin[k], y=im[z]*cos[k]+re[z]*sin[k]
      re[z]=re[j]-x;im[z]=im[j]-y;re[j]+=x;im[j]+=y
    }
  }
}
function onsets(x,fs) {
  const y=new Float32Array(Math.floor(x.length*rate/fs))
  for(let i=0,j=0;i<y.length;i++){
    const k=Math.round((i+1)*fs/rate),n=k-j
    let s=0
    while(j<k)s+=x[j++]
    y[i]=s/Math.max(1,n)
  }
  const re=new Float32Array(N),im=re.slice(),p1=re.slice(),p2=re.slice(),flux=[],rms=[]
  for(let base=0;base<y.length;base+=hop) {
    let e=0
    for(let i=0;i<N;i++){
      const v=y[base+i-N/2]||0
      re[rev[i]]=windowFn[i]*v
      if(i>=N/2 && i<N/2+hop)e+=v*v
    }
    im.fill(0);spectrum(re,im)
    let d=0
    for(let i=3;i<212;i++){
      // Compressed spectral flux gives soft picking a vote alongside loud chords.
      const v=Math.sqrt(Math.sqrt(sq(re[i])+sq(im[i])))
      d+=Math.max(0,v-p2[i])*(i<40?1.4:1)
      p2[i]=p1[i];p1[i]=v
    }
    flux.push(d);rms.push(Math.sqrt(e/hop))
  }
  const a=median(rms,.975),noise=median(rms,.09)
  const gate=Math.max(.00017,Math.min(a*.14,Math.max(noise*2.4,a*.019)))
  const raw=[],fref=median(flux,.984)||1
  for(let i=0;i<flux.length;i++){
    const s=flux[i]
    if(s<fref*.12 || s<(flux[i-1]||0)||s<=(flux[i+1]||0))continue
    let j=Math.max(0,i-18),k=Math.min(i+19,flux.length),sum=0
    for(let q=j;q<k;q++)sum+=flux[q]
    const e=Math.max(...rms.slice(i,i+7))
    // Reject pick releases and palm-mute cutoffs: their high-frequency
    // transient is strong, but the string energy after it disappears.
    if(e<gate||s<sum/(k-j)*1.34)continue
    if(i+8<rms.length && Math.max(...rms.slice(i+4,i+9))<.22*Math.max(...rms.slice(Math.max(0,i-5),i+1)))continue
    const weight=Math.sqrt(Math.max(.01,(s-.87*sum/(k-j))/fref))*Math.pow(Math.min(1.3,e/(a+.000001)),.24)
    const t=Math.max(0,i/hz+.005)
    if(raw.length && t-raw.at(-1)[0]<.063){
      if(raw.at(-1)[1]>weight)continue
      raw.pop()
    }
    raw.push([t,weight])
  }
  const ref=median(raw.map(p=>p[1]),.87)||1
  const peaks=raw.map(([t,s])=>[t,Math.min(1.1,s/ref)]).filter(p=>p[1]>.27)
  const loudness=[]
  for(let i=0;i<rms.length;i+=12)loudness.push(Math.min(1,Math.max(...rms.slice(i,i+12))/(a||1)))
  return {peaks:restoreRuns(x,fs,peaks,gate),rms,loudness,gate,a}
}
// Spectral windows can merge fast pick runs. Re-check dense bursts against
// the same short attack detector as live monitoring. Isolated string noises
// and releases outside a run cannot create extra notes.
function restoreRuns(x,fs,peaks,gate){
  const detector=new AttackDetector(fs),times=[],out=[]
  for(let i=0;i<x.length;i+=128){
    const t=detector.scan(x.subarray(i,i+128),i)
    if(t===null)continue
    let high=0
    for(let j=Math.max(0,Math.round(t*fs));j<Math.min(x.length,(t+.022)*fs);j+=4)high=Math.max(high,Math.abs(x[j]))
    if(high>gate*1.5)times.push(t)
  }
  let k=0
  for(let i=0;i<times.length;){
    let end=i+1
    while(end<times.length&&times[end]-times[end-1]<.098)end++
    if(end-i>=3){
      while(k<peaks.length&&peaks[k][0]<times[i]-.032)out.push(peaks[k++])
      for(let p=i;p<end;p++){
        const t=times[p]
        let weight=.62
        while(k<peaks.length&&peaks[k][0]<t+.025){
          if(peaks[k][0]>t-.024)weight=Math.max(.39,peaks[k][1])
          k++
        }
        out.push([t,weight])
      }
    }
    i=end
  }
  return out.length?out.concat(peaks.slice(k)):peaks
}
// Weighted onset interval comb. Evaluate several lags so a missing beat or a
// run of eighth notes doesn't force the clock to change.
function findTempo(peaks) {
  if(peaks.length<3)return {bpm:100,weak:true}
  const hist=new Float64Array(4300)
  let w=0
  for(let i=0;i<peaks.length;i++){
    const [t,s]=peaks[i]
    w+=s*s
    for(let j=i+1;j<peaks.length;j++){
      const dt=Math.round(1000*(peaks[j][0]-t))
      if(dt>=hist.length)break
      hist[dt]+=s*peaks[j][1]
    }
  }
  function lag(length) {
    const spread=Math.min(39,15+.011*length)
    let sum=0
    for(let i=Math.max(0,Math.floor(length-spread*3)),m=Math.min(hist.length,length+spread*3);i<m;i++) {
      if(hist[i])sum+=hist[i]*Math.exp(-.5*sq((i-length)/spread))
    }
    return sum
  }
  // Measure whether notes fall on a common subdivision within each
  // short phrase. This rejects compound aliases caused by fast chugging.
  function fit(tempo) {
    let sx=0,sy=0,ex=0,ey=0,energy=0,sec=0,strength=0,total=0
    function finish(){
      if(energy>0){
        strength+=.7*Math.hypot(sx,sy)+.3*Math.hypot(ex,ey)
        total+=energy
      }
      sx=sy=ex=ey=energy=0
    }
    for(const [time,size] of peaks){
      if(time>=sec+4){finish();sec=time}
      const phase=(time-sec)*tempo*PI/15,c=Math.cos(phase),s=Math.sin(phase)
      const a=size*size
      sx+=(c*c-s*s)*a;sy+=2*s*c*a
      ex+=c*a;ey+=s*a;energy+=a
    }
    finish()
    return strength/(total+.001)
  }
  let best=-1,bpm=100
  const top=peaks.filter(([t],i)=>i&&t-peaks[i-1][0]<.083).length>peaks.length*.25?280:216
  for(let t=60;t<=top;t+=.25){
    const b=60000/t
    const l=lag(b),l2=lag(b*2),l3=lag(b*3),l4=lag(b*4),half=lag(b*.5)
    let score=(l+.8*l2+.35*l3+.64*l4+.4*half+.18*lag(b*1.5)+.08*lag(b*.25))
    // Prefer the faster reading when it explains a simple sequence
    // of quarter notes. Frequent sixteenths raise the prior for eighths.
    score*=.825+.175*Math.exp(-.5*sq(Math.log2(t/115)/.55))
    score*=1+.22*Math.max(0,1-(half+lag(b*.25)*.42)/(l+.001))
    if(score<=best)continue
    score*=.76+.24*fit(t)
    if(score>best){best=score;bpm=t}
  }
  return {bpm,weak:peaks.length<5||best/w<.55}
}
function pulse(peaks,bpm,end) {
  const b=60/bpm,first=peaks[0]?.[0]||0
  const early=peaks.filter(p=>p[0]<first+b*12)
  let best=-1,phase=first
  for(let i=-42;i<=42;i++){
    const start=first+i*b/96
    let score=0
    for(const [t,s] of early){
      const d=(t-start)/b,dist=Math.abs(d-Math.round(d))
      score+=s*s*(Math.exp(-.5*sq(dist/.078))+.28*Math.exp(-.5*sq((dist-.5)/.064)))
    }
    score+=(.7+.085*early.length)*Math.exp(-.5*sq(i/6))
    if(score>best){best=score;phase=start}
  }
  if(phase<-.03)phase+=b
  phase=Math.max(0,phase)
  // Adaptive clock corrects local drift, with less pull from offbeats.
  let cursor=phase,period=b
  const beats=[],swings=[]
  while(cursor<end+2*b){
    let count=0,error=0
    for(const [t,s] of peaks){
      if(t<cursor-period*.18)continue
      if(t>cursor+period*2.15)break
      const f=(t-cursor)/period,n=Math.round(f*2)/2,d=f-n
      if(n<0||Math.abs(d)>.165)continue
      const wt=s*(n%1===0?1:.3)*Math.exp(-.5*sq(d/.107))/(1+Math.abs(n)*.66)
      count+=wt;error+=wt*d*period
    }
    const delta=clamp(error/(count+.13),-.095*b,.095*b)
    const now=Math.max(0,cursor+delta*.77)
    beats.push(now)
    period=clamp(period*.88+b*.12+.14*delta,.87*b,1.13*b)
    cursor=now+period
  }
  for(let i=0;i<beats.length-1;i++){
    for(const [t,s] of peaks)if(s>.43&&t>beats[i]+.37*b&&t<beats[i]+.735*b)swings.push((t-beats[i])/(beats[i+1]-beats[i]))
  }
  return {beats,swing:swings.length>=3?clamp(median(swings),.5,.67):.5}
}
export function analyze(x,fs) {
  if(x.length<fs*.55)throw Error('Play a longer riff. Aim for at least four steady bars.')
  const {peaks,rms,loudness,gate,a}=onsets(x,fs)
  const first=rms.findIndex(r=>r>=gate)
  if(first<0||a<.00015)throw Error('No clear signal. Check your input and strum until the meter moves.')
  let last=rms.length-1
  while(last>first&&rms[last]<gate*.68)last--
  const start=first>hz*.19?Math.max(0,Math.floor((first/hz-.038)*fs)):0
  const end=(rms.length-last>hz*.62)?Math.min(x.length,Math.round((last/hz+.31)*fs)):x.length
  const len=(end-start)/fs
  if(len<.48)throw Error('That take is very short. Try a few more bars.')
  const hits=peaks.filter(p=>p[0]>=start/fs-.02&&p[0]<end/fs).map(([t,v])=>[Math.max(0,t-start/fs),v])
  if(!hits.length||hits[0][0]>(first/hz-start/fs)+.125)hits.unshift([Math.max(0,first/hz-start/fs),.8])
  const {bpm,weak}=findTempo(hits)
  const {beats,swing}=pulse(hits,bpm,len)
  let pk=0
  for(let j=start;j<end;j++)pk=Math.max(pk,Math.abs(x[j]))
  const gain=Math.min(50,.88/pk,.236/(a+.000001))
  return {peaks:hits,start,end,len,gain,beats,swing,loudness,levelHz:hz/12,lead:start/fs,bpm,weak:weak||len<2.5}
}

// A downsampled spectrum at each sixteenth gives Song mode pitch information
// independent of how loud each take is. Use a longer window for low tunings.
export function pitchSampler(track,fs) {
  const re=new Float32Array(N),im=new Float32Array(N)
  const stride=Math.max(1,Math.round(fs/4300))
  const data=new Float32Array(Math.floor(track.length/stride))
  for(let i=0,j=0;i<data.length;i++){
    let sum=0
    for(let k=0;k<stride;k++)sum+=track[j++]
    data[i]=sum/stride
  }
  return t=>{
    const center=Math.round(t*fs/stride)
    for(let i=0;i<N;i++)re[rev[i]]=windowFn[i]*(data[center+i-N/2]||0)
    im.fill(0);spectrum(re,im)
    const mag=new Float32Array(114)
    let energy=1e-12
    for(let i=6;i<120;i++){
      const p=Math.pow(re[i]*re[i]+im[i]*im[i],.36)
      mag[i-6]=p;energy+=p*p
    }
    energy=Math.sqrt(energy)
    for(let k=0;k<mag.length;k++)mag[k]/=energy
    return mag
  }
}
export {onsets}
