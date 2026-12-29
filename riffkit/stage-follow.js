// All timing is in seconds of the original local take, independent of playback speed.
// The worker receives a guitar stem or decoded mix. It never fetches or sends audio.
const strings=[40,45,50,55,59,64], low=38, high=86, rate=44100, sr=rate/8
const cap=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
const quantile=(data,x)=>data.length?data.slice().sort((a,b)=>a-b)[Math.floor((data.length-1)*x)]:0
const hz=m=>440*2**((m-69)/12)
const noop=()=>{}
const frames=n=>new Float32Array(n)

export function checkTab(tab){
 const bad=()=>{throw Error('Invalid guide. Select a RiffKit rhythm JSON file.')}
 const list=(a,n)=>Array.isArray(a)&&a.length>0&&a.length<=n
 const integer=(v,l,h)=>Number.isInteger(v)&&l<=v&&v<=h
 if(!Number.isFinite(tab?.bpm)||tab.bpm<36||tab.bpm>280||!list(tab.patterns,64)||!list(tab.sections,64))bad()
 let total=0,notes=0
 for(const p of tab.patterns){
  if(!list(p,32))bad()
  let last=-1
  for(const row of p){
   if(!list(row,3))bad()
   const [beat,chord]=row
   if(!Number.isFinite(beat)||beat<0||beat>=4||beat<=last||!list(chord,6))bad()
   last=beat
   const used=new Set()
   for(const pair of chord){
    if(!list(pair,2)||!integer(pair[0],0,5)||!integer(pair[1],0,24)||used.has(pair[0]))bad()
    used.add(pair[0])
   }
   notes++
  }
 }
 for(const s of tab.sections){
  if(!list(s,3)||typeof s[0]!=='string'||!list(s[1],64)||!integer(s[2],1,64))bad()
  for(const p of s[1])if(!integer(p,0,tab.patterns.length-1))bad()
  total+=s[1].length
 }
 if(total>256||notes>320)bad()
 return tab
}

// Windowed stereo power, rather than a mono sum which cancels phase-opposed guitars.
function analyser(){
 const N=1024,win=800,re=frames(N),im=frames(N),power=frames(N/2)
 const rev=new Uint16Array(N),cos=frames(N/2),sin=frames(N/2),w=frames(win)
 for(let i=1;i<N;i++)rev[i]=(rev[i>>1]>>1)|((i&1)<<9)
 for(let i=0;i<N/2;i++){cos[i]=Math.cos(2*Math.PI*i/N);sin[i]=-Math.sin(2*Math.PI*i/N)}
 for(let i=0;i<win;i++)w[i]=.5-.5*Math.cos(2*Math.PI*i/win)
 function accumulate(x,start){
  re.fill(0);im.fill(0)
  for(let j=Math.max(0,-start);j<Math.min(win,x.length-start);j++)re[rev[j]]=x[start+j]*w[j]
  for(let size=2;size<=N;size*=2){
   const half=size>>1,step=N/size
   for(let base=0;base<N;base+=size){
    for(let i=base,k=0;i<base+half;i++,k+=step){
     const j=i+half,a=cos[k]*re[j]-sin[k]*im[j],b=cos[k]*im[j]+sin[k]*re[j]
     re[j]=re[i]-a;im[j]=im[i]-b;re[i]+=a;im[i]+=b
    }
   }
  }
  for(let i=10;i<power.length;i++)power[i]+=re[i]*re[i]+im[i]*im[i]
 }
 return (channels,center)=>{
  power.fill(0)
  for(const x of channels)accumulate(x,center-win/2)
  return power
 }
}

// A low guitar pitch can sit between FFT bins. Refine individual spectral peaks,
// then test a series of harmonics instead of naming every strong peak as a fret.
function features(channels,report){
 const n=Math.ceil(channels[0].length*100/sr),spectrum=analyser(),energy=frames(n),attack=frames(n)
 const sal=Array.from({length:high+1},()=>frames(n)),dominant=new Uint8Array(n)
 const amp=frames(512),prev=frames(512),peaks=frames(512),peakAt=frames(512),flux=frames(n)
 const bins=Array.from({length:high+1},(_,m)=>hz(m)*1024/sr)
 const weights=[0,1,.64,.51,.37,.31,.25,.22,.18]
 for(let i=0;i<n;i++){
  const center=Math.round(i*sr/100),p=spectrum(channels,center)
  let power=0,change=0,mag=0
  for(let j=11;j<510;j++){
   power+=p[j];amp[j]=Math.sqrt(p[j])
   const v=Math.sqrt(amp[j])
   change+=Math.max(0,v-prev[j]);mag+=v;prev[j]=v
  }
  flux[i]=change/(mag+1e-5);peaks.fill(0)
  let max=0
  for(let j=12;j<508;j++){
   const v=amp[j]
   if(v<=amp[j-1]||v<amp[j+1])continue
   const d=.5*(amp[j-1]-amp[j+1])/(amp[j-1]+amp[j+1]-2*v)
   peakAt[j]=j+d
   peaks[j]=Math.sqrt((v-.25*(amp[j-1]-amp[j+1])*d)*Math.max(0,v-.5*(amp[j-3]+amp[j+3])))
   max=Math.max(max,peaks[j])
  }
  let best=0
  for(let m=low;m<=high;m++){
   let root=0,over=0
   for(let h=1;h<weights.length;h++){
    const b=bins[m]*h
    if(b>=506)break
    const width=Math.max(.55,b*.029),r=Math.ceil(width)
    let v=0
    for(let j=Math.round(b)-r;j<=Math.round(b)+r;j++)if(peaks[j]){
     const e=(peakAt[j]-b)/width
     v=Math.max(v,peaks[j]*Math.max(0,1-e*e))
    }
    if(h===1)root=v
    else over+=v*weights[h]
   }
   const a=root+.85*Math.min(over,1.7*root+.12*max)
   sal[m][i]=a
   if(a>best){best=a;dominant[i]=m}
  }
  const tonal=cap(best/(.36*Math.sqrt(power)+1e-6))
  for(let m=low;m<=high;m++)sal[m][i]=tonal*sal[m][i]/(best+1e-7)
  // Shorter windows locate pick attacks without smearing adjacent 16ths.
  let power10=0
  for(const x of channels)for(let j=Math.max(1,center-27);j<Math.min(center+28,x.length);j++){
   const d=x[j]-x[j-1];power10+=x[j]*x[j]+12*d*d
  }
  energy[i]=Math.sqrt(power10/55)
  if(i%500===0)report(Math.round(5+59*i/n))
 }
 const ref=Math.max(.0001,quantile(energy,.9)),gain=frames(n)
 const val=(x,i)=>x[cap(i,0,n-1)]
 for(let i=0;i<n;i++){
  const before=((energy[i-3]||0)+(energy[i-2]||0)+(energy[i-1]||0))/3
  const after=(energy[i]+val(energy,i+1))/2
  const rise=cap((after-before)/(after+ref*.035))
  const diff=cap((flux[i+2]||0)*5)*cap(3*(after/(before+ref*.008)-.9)+.16)
  const active=cap((after/ref-.012)*14)*cap((val(energy,i+4)+val(energy,i+6))/(.6*before+.035*ref))
  gain[i]=cap((energy[i]/ref-.012)*12)
  attack[i]=active*cap(.85*rise+.55*diff)
 }
 return {n,sal,dominant,attack,gain,ref}
}

export function downsample(left,right){
 const a=frames(Math.floor(left.length/8)),b=frames(a.length)
 // Two cascaded box filters before decimation.
 for(let i=0;i<a.length;i++){
  let l=0,r=0
  for(let j=-7;j<=7;j++){
   const k=i*8+j
   if(k<0||k>=left.length)continue
   const w=(8-Math.abs(j))/64
   l+=left[k]*w;r+=right[k]*w
  }
  a[i]=l;b[i]=r
 }
 return [a,b]
}

function beatEvidence(beats,n,step){
 const pulse=frames(n),period=frames(n).fill(step)
 const times=beats.filter(t=>Number.isFinite(t)&&t>=0&&t<n/100).sort((x,y)=>x-y)
 for(let i=0;i<times.length;i++){
  const t=times[i],j=Math.round(100*t)
  const first=Math.max(i-3,0),last=Math.min(i+3,times.length-1)
  const local=(times[last]-times[first])/(last-first)
  if(!Number.isFinite(local)||Math.abs(local-step)>step*.11)continue
  for(let k=Math.max(0,j-8);k<=j+8&&k<n;k++)pulse[k]=Math.max(pulse[k],1-Math.abs(j-k)/9)
  period.fill(local,Math.max(0,j-Math.round(step*50)),Math.min(n,j+Math.round(step*50)))
 }
 return {pulse,period}
}

function measureShape(f,keys){
 const {sal,n,gain,attack}=f
 const pitch=frames(n),hit=frames(n),strength=frames(n)
 for(let i=0;i<n;i++){
  let total=0
  // A power chord may have a faint fifth or duplicate octave.
  for(let k=0;k<keys.length;k++){
   const m=keys[k]
   const v=Math.max(sal[m]?.[i]||0,.44*(sal[m+12]?.[i]||0))
   total+=v*(k===0?1:.48)
  }
  pitch[i]=total/(1+.48*(keys.length-1))
 }
 for(let i=0;i<n;i++){
  const p=(pitch[i+3]*.25+pitch[i+6]*.5+pitch[i+9]*.25)||pitch[i]
  const active=Math.max(gain[i+2]||0,gain[i+5]||0,gain[i+8]||0)
  const change=cap(p-(pitch[i-4]||0))
  const a=Math.max(attack[i],.82*(attack[i+1]||0),.82*(attack[i-1]||0))
  hit[i]=active*(p+.42*a+.23*change)-.31*(1-active)
  strength[i]=p*active
 }
 return {hit,strength}
}

function makeTemplates(tab,f){
 const shapes=new Map()
 return tab.patterns.map(p=>p.map(([beat,notes,mark],j)=>{
  const keys=notes.map(([s,v])=>strings[s]+v).sort((a,b)=>a-b)
  const id=keys.join(',')
  if(!shapes.has(id)){
   if(shapes.size>=64||f.n*(shapes.size+1)>6500000)throw Error('Too many chord shapes for one pass.')
   const shape=measureShape(f,keys)
   const nearby=frames(f.n)
   // Marginalize over small timing errors in ASCII tabs for the coarse search.
   for(let i=0;i<f.n;i++){
    let v=-1
    for(let j=Math.max(0,i-9);j<=i+9&&j<f.n;j++)v=Math.max(v,shape.hit[j]-.028*Math.abs(j-i))
    nearby[i]=v
   }
   shapes.set(id,{...shape,nearby})
  }
  return {beat,muted:mark==='PM',notes:notes.map(([s,f])=>({s,f})),gap:(p[j+1]?.[0]??4)-beat,...shapes.get(id)}
 }))
}

// A state is one supplied pattern within its section. Search real start times,
// not bar numbers from file zero. A transition can span an uncharted passage.
// Only complete groups may loop, and any extra time can remain unmatched.
function follow(tab,f,beats,report){
 const {n,attack}=f,step=60/tab.bpm
 const {pulse,period}=beatEvidence(beats,n,step)
 const templates=makeTemplates(tab,f)
 const states=[]
 for(const [section,[label,group,max]] of tab.sections.entries()){
  const first=states.length
  for(const pattern of group)states.push({label,section,pattern,first,last:first+group.length-1,max})
 }
 // An excerpt may start or end within any supplied bar. Give its first
 // bar a virtual lead-in, scoring only strums inside the actual waveform.
 const clip=tab.excerpt===true,stride=3,lead=clip?Math.ceil(900*step/stride)*stride:0
 const T=Math.ceil((n+lead)/stride),M=states.length
 if(T*M>5000000)throw Error('Guide too long to align in one pass.')
 const neg=-1e8
 const dp=Array.from({length:M},()=>frames(T+1).fill(neg))
 const parent=Array.from({length:M},()=>new Int32Array(T+1))
 const repeats=Array.from({length:M},()=>new Uint8Array(T+1))
 const endAt=Array.from({length:M},()=>new Int32Array(T+1))
 const bestPast=frames(M).fill(neg),pastIndex=new Int32Array(M)
 const lengths=[1,.956,1.044,2]
 const barCost=templates.map(()=>frames(lengths.length))
 const barLen=new Int32Array(lengths.length)
 let best=neg,final=0,finalEnd=0
 for(let t=0;t<T;t++){
  const i=t*stride-lead,bar=400*period[Math.max(0,i)]
  for(let r=0;r<lengths.length;r++){
   const len=bar*lengths[r]
   barLen[r]=Math.round(len/stride)
   for(let p=0;p<templates.length;p++){
    let sum=0,visible=0
    const shape=templates[p]
    for(const a of shape){
     const j=i+Math.round(len*a.beat/4)
     if(clip&&(j<0||j>=n))continue
     visible++
     sum+=(a.nearby[j]??-.3)-.56
    }
    if(!visible){barCost[p][r]=neg;continue}
    const support=i<0?0:.24*pulse[i]+.23*attack[i]
    barCost[p][r]=(sum/shape.length*5+support)*(r===3?1.55:1)-(r===0?0:r===3?.85:.25)
   }
  }
  for(let m=0;m<M;m++){
   const state=states[m]
   let value=neg,from=0,rep=1
   if(!m||clip)value=-.012*(clip?Math.max(0,i)/stride:t)
   if(m){
    const prev=m-1
    if(dp[prev][t]>value){
     value=dp[prev][t];from=prev*(T+1)+t+1
     if(m!==state.first)rep=repeats[prev][t]
    }
    const gap=bestPast[prev]-(m===state.first?.56:1.25)
    if(gap>value){
     value=gap;from=prev*(T+1)+pastIndex[prev]+1
     if(m!==state.first)rep=repeats[prev][pastIndex[prev]]
    }
   }
   if(m===state.first&&state.max>1){
    const k=state.last
    for(const back of [t,pastIndex[k]]){
     const count=repeats[k][back]
     if(count>=state.max)continue
     const v=(back===t?dp[k][t]:bestPast[k]-.86)-.025*count
     if(v>value){value=v;from=k*(T+1)+back+1;rep=count+1}
    }
   }
   if(value<neg/2)continue
   for(let r=0;r<lengths.length;r++){
    const end=t+barLen[r]
    if((end>T&&!clip&&m!==M-1)||barCost[state.pattern][r]===neg)continue
    const dest=Math.min(end,T)
    const score=value+barCost[state.pattern][r]
    if(score<=dp[m][dest])continue
    dp[m][dest]=score;parent[m][dest]=from;endAt[m][dest]=t;repeats[m][dest]=rep
    if((clip||m===M-1)&&score-.012*(T-dest)>best){
     finalEnd=end*stride-lead
     best=score-.012*(T-dest);final=m*(T+1)+dest+1
    }
   }
  }
  for(let m=0;m<M;m++){
   bestPast[m]-=.012
   if(dp[m][t]>bestPast[m]){bestPast[m]=dp[m][t];pastIndex[m]=t}
  }
  if(t%600===0)report(67+Math.floor(23*t/T))
 }
 if(clip&&(!final||best<=0))return {events:[],sections:[],pulses:[],total:0,drop:false}
 if(!final)throw Error('This tab is longer than the recording.')
 const path=[]
 while(final){
  const m=Math.floor((final-1)/(T+1)),t=(final-1)%(T+1)
  const a=endAt[m][t]
  path.push({...states[m],start:a*stride-lead,end:clip?(path.length?t*stride-lead:finalEnd):Math.min(n,t*stride)})
  final=parent[m][t]
 }
 path.reverse()
 // Refine each strum against its expected pitches and the individual attack,
 // retaining the original string and fret. Do not score unsupported notes.
 const events=[],sections=[],pulses=[]
 let total=0,previous=-1
 for(const [index,row] of path.entries()){
  const {section,pattern,start,end}=row,span=end-start
  const shape=clip?templates[pattern].filter(a=>{
   const at=start+span*a.beat/4
   return at>=0&&at<n
  }):templates[pattern]
  if(!shape.length)continue
  const ticks=span>step*600?8:4
  for(let j=0;j<ticks;j++){
   const at=start+j*span/ticks
   if(at>=0&&at<n)pulses.push(at/100)
  }
  if(section!==previous){sections.push({name:row.label,start:Math.max(0,start)/100});previous=section}
  const candidates=shape.map((a,k)=>{
   const center=start+span*a.beat/4
   const limit=Math.min(24,span*.095)
   const lo=Math.max(0,Math.round(center-limit)),hi=Math.min(n-1,Math.round(center+limit))
   const cost=frames(hi-lo+1).fill(neg),prev=new Int32Array(cost.length)
   return {center,lo,hi,cost,prev}
  })
  for(const [k,a] of shape.entries()){
   const c=candidates[k],b=candidates[k-1]
   for(let j=c.lo;j<=c.hi;j++){
    const distance=Math.abs(j-c.center)
    const on=a.hit[j]+attack[j]*.34-.014*distance-.00062*distance*distance
    if(!b){c.cost[j-c.lo]=on;continue}
    for(let h=b.lo;h<=Math.min(j-6,b.hi);h++){
     const score=b.cost[h-b.lo]+on-.008*Math.abs((j-h)-(c.center-b.center))
     if(score>c.cost[j-c.lo]){c.cost[j-c.lo]=score;c.prev[j-c.lo]=h}
    }
   }
  }
  const last=candidates.at(-1)
  let j=last.lo+last.cost.indexOf(Math.max(...last.cost))
  for(let k=shape.length-1;k>=0;k--){
   const c=candidates[k];c.when=j;j=c.prev[j-c.lo]
  }
  for(const [k,a] of shape.entries()){
   total++
   const c=candidates[k],i=c.when
   const next=candidates[k+1]?.when??end
   const evidence=a.strength[i]
   if(!(i>=0&&i<n&&evidence>.23&&a.hit[i]>.37))continue
   const from=events.at(-1)
   if(from&&from.start*100>i-6){
    if(from.weight>=a.hit[i])continue
    events.pop()
   }
   events.push({start:i/100,seconds:Math.max(.045,(next-i)/100),notes:a.notes,weight:a.hit[i],section:sections.length-1,
     ...(a.muted?{muted:true}:{}),
     weak:evidence<.42||a.hit[i]<.58})
  }
 }
 // Remove overlapping tails near boundaries and leave silence empty.
 for(const [i,e] of events.entries()){
  e.seconds=Math.min(e.seconds,(events[i+1]?.start??n/100)-e.start)
  delete e.weight
 }
 // Reject an unrelated or silent guide instead of drawing a seemingly
 // authoritative arrangement across it.
 const required=clip?Math.max(3,.24*total):.12*total
 if(events.filter(e=>!e.weak).length<required)return {events:[],sections:[],pulses:[],total,drop:false}
 return {events,sections,pulses,total,drop:false}
}

// No tab: use post-pick spectral evidence on the isolated stem. Repeated attacks
// remain separate even when the previous note and next note have the same pitch.
function energyDrop(f,i){
 return f.gain[i+4]+f.gain[i+7]<.85
}
function estimate(f,requested){
 const {n,attack,sal,gain,dominant}=f
 const hits=[]
 let last=-100,lower=0
 for(let i=1;i<n-8;i++){
  if(dominant[i]<40&&dominant[i]>=38&&gain[i]>.75&&sal[dominant[i]][i]>.8)lower++
  const peak=attack[i]>=.29&&attack[i]>=attack[i-1]&&attack[i]>attack[i+1]
  const changed=dominant[i]&&dominant[i]!==dominant[i-1]&&gain[i]>.6&&dominant[i]===dominant[i+4]&&dominant[i]===dominant[i+7]&&sal[dominant[i]][i+4]>.8
  if(!peak&&!changed)continue
  if(energyDrop(f,i)||(!peak&&sal[dominant[i]][i-4]>.5))continue
  if(i-last<9){
   if(peak&&attack[i]>attack[last]){last=i;hits[hits.length-1]=i}
  }else{hits.push(i);last=i}
 }
 const drop=requested==='drop'||(requested!=='standard'&&lower>Math.max(60,n*.015))
 const tuning=drop?[38,...strings.slice(1)]:strings
 let pos=3
 const events=[]
 for(const [k,t] of hits.entries()){
  const end=Math.min(hits[k+1]??n,t+18)
  let best=0,key=0
  const value=m=>{
   if(!sal[m])return 0
   let total=0
   for(let j=t+3;j<end;j++)total+=sal[m][j]*gain[j]
   return total/Math.max(1,end-t-3)
  }
  for(let m=tuning[0];m<=high;m++){
   const v=value(m)*(m<56?1.07:1)
   if(v>best){best=v;key=m}
  }
  if(best<.52)continue
  const chord=key<55&&value(key+7)>.51&&value(key+7)>value(key+6)*1.35&&value(key+7)>value(key+8)*1.35
  let cost=Infinity,notes
  for(let s=0;s<6;s++){
   const fret=key-tuning[s]
   if(fret<0||fret>22)continue
   const next=key+7-tuning[s+1],pair=chord&&next>=0&&next<=22&&next-fret<=3
   const c=(fret?Math.abs(fret-pos):pair?3.4:1.3)+.25*fret+(chord&&!pair?6:0)
   if(c>=cost)continue
   cost=c;notes=[{s,f:fret}]
   if(pair)notes.push({s:s+1,f:next})
  }
  if(!notes)continue
  if(notes[0].f)pos=notes[0].f
  let stop=t+6
  while(stop<(hits[k+1]??n)&&gain[stop]>.16&&sal[key][stop]>.2)stop++
  events.push({start:t/100,seconds:(stop-t)/100,notes,weak:best<.7,section:0})
 }
 return {events,total:hits.length,drop,sections:[],pulses:[]}
}

export function match({channels,chart,beats=[],tuning='auto'},report=noop){
 if(chart)checkTab(chart)
 if(!channels[0]?.length)throw Error('No audio to analyse.')
 const f=features(channels,report)
 report(66)
 const result=chart?follow(chart,f,beats,report):estimate(f,tuning)
 if(!chart&&result.events.length&&beats.length>=5){
  result.pulses=beats.filter((t,i)=>Number.isFinite(t)&&t>=0&&t<f.n/100&&(!i||t>beats[i-1]))
 }
 report(100)
 return result
}

if(typeof self!=='undefined'&&typeof document==='undefined'){
 self.onmessage=async({data})=>{
  try{
   const {blob,chart,beats,tuning}=data
   let channels=data.channels
   if(blob){
    const x=new Int16Array(await blob.arrayBuffer())
    const left=frames(Math.floor(x.length/16)),right=frames(left.length)
    for(let i=0;i<left.length;i++){
     let a=0,b=0
     for(let d=-7;d<=7;d++){
      const k=16*i+d*2
      if(k<0||k+1>=x.length)continue
      const w=(8-Math.abs(d))/2097152
      a+=x[k]*w;b+=x[k+1]*w
     }
     left[i]=a;right[i]=b
    }
    channels=[left,right]
   }
   const result=match({channels,chart,beats,tuning},progress=>self.postMessage({progress}))
   self.postMessage({result})
  }catch(e){self.postMessage({error:e.message})}
 }
}
