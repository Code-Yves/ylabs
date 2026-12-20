import {AttackDetector} from './attacks.js?v=22'

// The loudest part of a strum may be the third string. Confirm spectral
// events against the first contact the live detector can hear. Cache one
// pass per immutable audio buffer, independent of tempo and score.
const edges=new WeakMap()
function contacts(raw,rate){
  const cached=edges.get(raw)
  if(cached?.rate===rate)return cached.times
  const detector=new AttackDetector(rate),times=[]
  for(let i=0;i<raw.length;i+=128){
    const t=detector.scan(raw.subarray(i,i+128),i)
    if(t!==null)times.push(t)
  }
  edges.set(raw,{rate,times})
  return times
}
// Times are measured on the captured audio clock. The reference is fixed
// for an entire take, so a late note never pulls the measuring grid with it.
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
export const tolerance=step=>Math.min(.025,.21*step)
// Keep the overall result even when a pause clears the last 16 attacks.
export class TimingAverage{
  constructor(){this.reset()}
  reset(){this.count=0;this.hits=0}
  add(error,step){
    if(!Number.isFinite(error)||!(step>0))return
    this.count++
    if(Math.abs(error)<=tolerance(step))this.hits++
  }
  get score(){return this.count?Math.round(100*this.hits/this.count):null}
}
export function stats(errors,step){
  const window=tolerance(step)
  const count=errors.length
  let abs=0,hits=0,sum=0
  for(const e of errors){abs+=Math.abs(e);sum+=e;if(Math.abs(e)<=window)hits++}
  return {count,hits,window,step,score:count?Math.round(100*hits/count):null,
    mean:sum/(count||1),deviation:abs/(count||1),last:errors.at(-1)||0}
}
export function beatError(time,step,origin=0){
  const t=time-origin
  return t-step*Math.round(t/step)
}
function gridPhase(picks,step,start){
  if(Number.isFinite(start))return start
  if(!picks.length)return 0
  // Circular mean of the first phrase to avoid bias from a rushed first note.
  const first=picks[0][0]
  let a=0,b=0
  for(const [t,w] of picks){
    if(t-first>step*48)break
    const phi=(t-first)*2*Math.PI/step
    a+=Math.cos(phi)*w;b+=Math.sin(phi)*w
  }
  return Math.max(0,first+clamp(Math.atan2(b,a)*step/(2*Math.PI),-.032,.032))
}
function locate(raw,rate,time){
  // Spectral peaks point slightly inside the pick. If there is a clear
  // rise from a quiet gap, locate its edge to the nearest millisecond.
  const k=Math.round(time*rate),win=Math.round(rate*.001)
  const a=Math.max(0,k-19*win),end=Math.min(raw.length,k+12*win)
  let peak=0
  for(let i=a;i<end;i++)peak=Math.max(peak,Math.abs(raw[i]))
  // Spectral analysis can also mark the end of a palm mute. A real
  // attack has vibration after the edge, even on a fast staccato run.
  if(peak>0){
    let tail=0
    const from=k+Math.min(10*win,Math.floor((raw.length-k)*.85))
    for(let i=from;i<Math.min(raw.length,k+21*win);i++)tail=Math.max(tail,Math.abs(raw[i]))
    if(tail<peak*.035)return null
  }
  let last=-1,max=0,index=k
  for(let i=a;i<end;i+=win){
    let energy=0
    for(let j=i;j<i+win&&j<end;j++)energy+=raw[j]**2
    const rms=Math.sqrt(energy/win)
    if(rms>.06*peak&&(last>=0||a===0)){
      const ratio=rms/(.02*peak+Math.max(0,last)+1e-9)
      if(ratio>max){max=ratio;index=i}
    }
    last=last<0?rms:.63*last+.37*rms
  }
  return max>2.2?index/rate:Math.max(0,time-.006)
}
export function timeMap(raw,rate,analysis,settings={}){
  const song=!!analysis.layout
  const tempo=song?analysis.bpm:settings.bpm||analysis.bpm
  const division=Number(settings.grid)||4,step=60/tempo/division
  const points=song?analysis.layout.flatMap(p=>p.peaks.map(([t,w])=>[p.start+t,w])):analysis.peaks
  const picks=[],live=song?[]:contacts(raw,rate)
  let cursor=0,matches=0
  for(const [t,w] of points){
    let edge=locate(raw,rate,t)
    if(edge==null||w<.29)continue
    while(cursor<live.length&&live[cursor]<t-.045)cursor++
    if(cursor<live.length&&live[cursor]<=t+.012){
      while(live[cursor+1]<=t+.012&&Math.abs(live[cursor+1]-t)<Math.abs(live[cursor]-t))cursor++
      edge=live[cursor++]
      matches++
    }
    if(edge>=raw.length/rate)continue
    const prev=picks.at(-1)
    // A 32nd at 180 BPM is 41.67 ms. A fixed 42 ms separation used
    // to discard alternating notes. Keep a margin for human variation.
    if(prev&&edge-prev[0]<Math.min(.035,step*.77)){if(w>prev[1])picks[picks.length-1]=[edge,w];continue}
    picks.push([edge,w])
  }
  const origin=gridPhase(picks,step,song?0:analysis.gridStart)
  const data=picks.map(([time,weight])=>{
    const grid=Math.round((time-origin)/step)
    return {time,weight,grid,error:time-origin-grid*step,shift:0}
  })
  // Protect upstrokes, flams and notes close to either edge. Leave the
  // weaker of two attacks on one subdivision alone instead of merging them.
  const len=raw.length/rate,amount=clamp(settings.tighten??0,0,100)/100
  for(let i=0;i<data.length;i++){
    const x=data[i],p=data[i-1],n=data[i+1]
    if(p&&p.grid===x.grid&&p.weight>=x.weight||n&&n.grid===x.grid&&n.weight>x.weight)continue
    const change=clamp(-x.error*amount,-.06,.06)
    const bound=clamp(change,-Math.max(0,x.time-.001),Math.max(0,len-x.time-.012))
    // Avoid re-cutting natural microtiming inside the detector tolerance.
    x.shift=Math.abs(x.error)<.003?0:Math.round(rate*bound)
  }
  // A run can move together. Only the difference between two shifts uses
  // up crossfade room. Keep 13 ms of attack, 6 ms of pre-roll and at
  // least 8 ms for the splice. Work in samples so rounding stays safe.
  const room=(a,b)=>Math.max(0,Math.floor((Math.abs(b.time-a.time)-.027)*rate))
  for(let i=1;i<data.length;i++){
    const a=data[i-1],b=data[i],limit=room(a,b),dist=Math.abs(b.shift-a.shift)
    if(a.shift*b.shift<0&&dist>limit){
      a.shift=Math.trunc(a.shift*limit/dist)
      b.shift=Math.trunc(b.shift*limit/dist)
    }
  }
  function constrain(a,b){
    const sign=Math.sign(b.shift)
    b.shift=sign*Math.min(Math.abs(b.shift),room(a,b)+Math.max(0,sign*a.shift))
  }
  for(let i=1;i<data.length;i++)constrain(data[i-1],data[i])
  for(let i=data.length-1;i>0;i--)constrain(data[i],data[i-1])
  for(const x of data)x.shift/=rate
  const before=stats(data.map(x=>x.error),step)
  // With overlapping attacks the spectral and live checks can disagree.
  // Flag the result when more than one in six events lacks corroboration.
  before.uncertain=!song&&matches*6<Math.max(live.length,picks.length)*5
  return {data,step,origin,tempo,division,amount,before,after:stats(data.map(x=>x.error+x.shift),step)}
}
// Slip-edit sustained portions between attacks. Pick transients and the
// original pitch stay intact. Crossfade at the lowest mismatch between
// overlapping waveforms instead of speeding up or resampling the guitar.
export function align(source,rate,plan){
  const {data}=plan
  if(!data.some(e=>e.shift!==0))return source
  const out=new Float32Array(source.length)
  const ms=rate/1000,frame=t=>Math.round(t*rate)
  let cursor=0,shift=frame(data[0].shift)
  const copy=end=>{
    for(;cursor<end;cursor++)out[cursor]=source[cursor-shift]||0
  }
  for(let i=1;i<data.length;i++){
    const next=frame(data[i].shift)
    if(next===shift)continue
    const a=Math.max(cursor,Math.ceil(data[i-1].time*rate+ms*13)+Math.max(next,shift))
    const b=Math.min(source.length,Math.floor(data[i].time*rate-ms*6)+Math.min(next,shift))
    // A muted tail can end in silence. Lengthen or shorten that pause
    // directly so a delayed attack never repeats the sound of the mute.
    const gap=next-shift,cut=Math.max(0,-gap),floor=Math.round(ms)
    let quiet=0,endMute=0
    const edge=frame(data[i].time)-Math.ceil(ms*5)
    const lower=Math.max(cursor-shift,frame(data[i-1].time)+Math.ceil(ms*13),edge-Math.round(ms*130))
    for(let k=edge;k>=lower;k--){
      quiet=Math.abs(source[k])<.000035?quiet+1:0
      if(quiet>=cut+2*floor){endMute=k+quiet;break}
    }
    if(quiet>=cut+2*floor){
      copy(endMute-floor-cut+shift)
      cursor+=Math.max(0,gap)
      shift=next
      continue
    }
    const width=Math.min(Math.round(10*ms),Math.floor((b-a)*.77))
    if(width<3)continue
    let best=Infinity,splice=b-width
    // Bias toward the note tail. Prefer quiet overlaps and phase agreement.
    const jump=Math.max(1,Math.floor(ms*.75))
    for(let at=b-width;at>=Math.max(a,b-ms*120-width);at-=jump){
      let score=0
      for(let k=at;k<at+width;k+=5){
        const x=source[k-shift],y=source[k-next]
        score+=(x-y)**2+.029*(x*x+y*y)
      }
      if(score<best){best=score;splice=at}
      if(best===0)break
    }
    copy(splice)
    for(let k=0;k<width;k++,cursor++){
      const f=.5-.5*Math.cos(Math.PI*k/(width-1))
      out[cursor]=source[cursor-shift]*(1-f)+source[cursor-next]*f
    }
    shift=next
  }
  copy(out.length)
  const fade=Math.min(Math.round(4*ms),out.length)
  for(let j=0;j<fade;j++){out[j]*=Math.min(1,4*j/fade);out[out.length-1-j]*=j/fade}
  return out
}
export function timedAnalysis(a,plan){
  if(!plan?.amount||!plan.data.length)return a
  const shifted=plan.data.map(x=>[x.time+x.shift,x.weight])
  if(a.layout)return {...a,layout:a.layout.map(p=>({...p,peaks:shifted.filter(([t])=>t>=p.start&&t<p.start+p.len).map(([t,w])=>[t-p.start,w])}))}
  // Keep the count-in's bar phase even if silence was trimmed or the
  // first played note was an upbeat. Fixing timing must not move the snare.
  if(Number.isFinite(a.gridStart))return {...a,peaks:shifted,bpm:plan.tempo,swing:.5}
  const step=60/plan.tempo
  let start=plan.origin
  while(start<-.018)start+=step
  while(start>step)start-=step
  return {...a,peaks:shifted,bpm:plan.tempo,gridStart:Math.max(start,0),
    swing:.5,beats:Array.from({length:Math.ceil(a.len/step)+3},(_,i)=>Math.max(0,start)+step*i)}
}
